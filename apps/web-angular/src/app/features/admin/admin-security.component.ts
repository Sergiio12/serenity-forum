import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { AuditActionCount, AuditEntry, InviteCode, TeamSecondFactorRow } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { StableImeSubmitDirective } from '../../shared/keyboard/stable-ime-submit.directive';
import { saveTextFile } from '../../shared/download';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { AUDIT_ALERT_ACTIONS, auditActionLabel, auditActionOptions } from './admin-audit';

/** Which of the two loads of the panel failed last time, so each block says so on its own. */
export interface SecurityFailures {
  invites: boolean;
  audit: boolean;
  team: boolean;
}

/**
 * «Acceso y seguridad» of the admin console: the single-use invite codes
 * and the security trail (rejected accesses, invites used, configuration
 * changes). The access mode itself stays with the parent, which owns the
 * site configuration. Loads when shown, since the parent only renders the
 * tab on demand (U-76).
 */
@Component({
  selector: 'app-admin-security',
  standalone: true,
  imports: [BusyDirective, StableImeSubmitDirective, RouterLink, AppIconComponent, RelativeTimePipe, PaginationComponent, LoadErrorComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-security.component.html',
  styleUrl: './admin-security.component.scss',
})
export class AdminSecurityComponent {
  private readonly i18n = inject(I18nService);
  readonly auth = inject(AuthStore);
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);
  /** After revoking a code the table repaints: the focus goes to the same row, a neighbour or the tab. */
  private readonly rowFocus = new RowFocus('.console-side [role="tab"][aria-selected="true"]', inject(DOCUMENT));

  readonly failed = signal<Readonly<SecurityFailures>>({ invites: false, audit: false, team: false });

  /** Second-factor coverage of everyone with permissions (B-83), most exposed first. */
  readonly team = signal<TeamSecondFactorRow[]>([]);
  readonly teamLoading = signal(false);
  readonly teamExposed = computed(() => this.team().filter((row) => !row.totpEnabled && row.passkeyCount === 0).length);
  readonly teamWithPasskey = computed(() => this.team().filter((row) => row.passkeyCount > 0).length);

  readonly invites = signal<InviteCode[]>([]);
  readonly invitesLoading = signal(false);
  readonly inviteNote = signal('');
  readonly inviteDays = signal(30);
  readonly inviteMinting = signal(false);
  readonly lastMintedCode = signal('');

  readonly auditEntries = signal<AuditEntry[]>([]);
  readonly auditLoading = signal(false);
  readonly auditPage = signal(0);
  readonly auditTotalPages = signal(0);
  readonly auditTotal = signal(0);
  readonly auditActor = signal('');
  readonly auditAction = signal('');
  /** How many times each action was recorded, as the API counted it. */
  readonly auditActionCounts = signal<AuditActionCount[]>([]);
  /** Whether the NDJSON download is in flight. */
  readonly auditExporting = signal(false);
  /** The options of the event filter, built from the counts; see `auditActionOptions`. */
  readonly auditActions = computed(() => auditActionOptions(this.auditActionCounts(), (key) => this.i18n.t(key)));
  /** Human label for the audited events; unknown actions render as-is. */
  readonly auditActionLabel = auditActionLabel;

  constructor() {
    this.load();
  }

  /** Loads the invite codes, the second-factor coverage and the security trail of the board. */
  load(): void {
    this.loadInvites();
    if (this.auth.can('admin.audit')) {
      this.loadTeam();
    }
    this.loadAudit();
  }

  loadTeam(): void {
    this.teamLoading.set(true);
    this.markFailed('team', false);
    this.api.teamSecondFactor().subscribe({
      next: (rows) => {
        this.team.set(rows);
        this.teamLoading.set(false);
      },
      error: () => {
        this.teamLoading.set(false);
        this.markFailed('team', true);
      },
    });
  }

  factorTone(row: TeamSecondFactorRow): 'none' | 'code' | 'key' {
    if (row.passkeyCount > 0) {
      return 'key';
    }
    return row.totpEnabled ? 'code' : 'none';
  }

  factorLabel(row: TeamSecondFactorRow): string {
    if (row.passkeyCount > 0 && row.totpEnabled) {
      return this.i18n.t('Llave y código');
    }
    if (row.passkeyCount > 0) {
      return this.i18n.t('Llave de acceso');
    }
    return row.totpEnabled ? this.i18n.t('Solo código') : this.i18n.t('Solo contraseña');
  }

  roleLabel(role: TeamSecondFactorRow['role']): string {
    switch (role) {
      case 'ADMIN': return this.i18n.t('Administración');
      case 'STAFF': return this.i18n.t('Equipo');
      default: return this.i18n.t('Permisos delegados');
    }
  }

  private markFailed(section: keyof SecurityFailures, failed: boolean): void {
    if (this.failed()[section] !== failed) {
      this.failed.update((current) => ({ ...current, [section]: failed }));
    }
  }

  /** Every invite code, newest first. */
  loadInvites(): void {
    this.invitesLoading.set(true);
    this.markFailed('invites', false);
    this.api.invites().subscribe({
      next: (list) => {
        this.invites.set(list);
        this.invitesLoading.set(false);
        this.rowFocus.settle();
      },
      error: (error) => {
        this.invitesLoading.set(false);
        this.markFailed('invites', true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudieron cargar las invitaciones.')));
      },
    });
  }

  /**
   * One page of the security trail with the current filters, and the count of
   * each event so the filter shows what the trail actually holds. The counts
   * are a convenience: if they fail the page still shows and the filter keeps
   * its labelled events.
   */
  loadAudit(): void {
    this.auditLoading.set(true);
    this.markFailed('audit', false);
    const actor = this.auditActor().trim() || undefined;
    const action = this.auditAction() || undefined;
    this.api.auditLog(this.auditPage(), 25, actor, action).subscribe({
      next: (page) => {
        this.auditEntries.set(page.items);
        this.auditTotalPages.set(page.totalPages);
        this.auditTotal.set(page.totalElements);
        this.auditLoading.set(false);
      },
      error: (error) => {
        this.auditLoading.set(false);
        this.markFailed('audit', true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar el registro de seguridad.')));
      },
    });
    this.api.auditActionCounts().subscribe({
      next: (counts) => this.auditActionCounts.set(counts),
      error: () => undefined,
    });
  }

  /**
   * Downloads the trail that matches the current filters as an NDJSON file,
   * the format external audit tooling reads offline. The session travels in
   * the request header, so the file is fetched and then handed to the browser
   * as a download rather than linked.
   */
  exportAudit(): void {
    if (this.auditExporting()) {
      return;
    }
    this.auditExporting.set(true);
    const actor = this.auditActor().trim() || undefined;
    const action = this.auditAction() || undefined;
    this.api.exportAudit(actor, action).subscribe({
      next: (ndjson) => {
        this.auditExporting.set(false);
        const rows = ndjson === '' ? 0 : ndjson.trimEnd().split('\n').length;
        saveTextFile('serenity-audit-' + new Date().toISOString().slice(0, 10) + '.ndjson', ndjson,
          'application/x-ndjson;charset=UTF-8');
        this.toast.success(rows === 1 ? this.i18n.t('Exportado 1 evento.') : this.i18n.t('Exportados {n} eventos.', { n: rows }));
      },
      error: (error) => {
        this.auditExporting.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo exportar el registro de seguridad.')));
      },
    });
  }

  applyAuditFilters(): void {
    this.auditPage.set(0);
    this.loadAudit();
  }

  clearAuditFilters(): void {
    this.auditActor.set('');
    this.auditAction.set('');
    this.applyAuditFilters();
  }

  goToAuditPage(page: number): void {
    this.auditPage.set(page);
    this.loadAudit();
  }

  /** Whether the event is a rejection worth a red badge. */
  isAuditAlert(action: string): boolean {
    return AUDIT_ALERT_ACTIONS.has(action);
  }

  /** Whether the audited event belongs to a request without a session. */
  isAnonymousActor(actor: string): boolean {
    return actor === 'anónimo';
  }

  /** Mints a single-use invite code and shows it ready to copy. */
  async mintInvite(): Promise<void> {
    if (this.inviteMinting()) {
      return;
    }
    this.inviteMinting.set(true);
    this.api.createInvite(this.inviteNote().trim(), this.inviteDays()).subscribe({
      next: (invite) => {
        this.inviteMinting.set(false);
        this.lastMintedCode.set(invite.code);
        this.inviteNote.set('');
        this.toast.info(this.i18n.t('Invitación creada: {code}', { code: invite.code }));
        this.load();
      },
      error: (error) => {
        this.inviteMinting.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo crear la invitación.')));
      },
    });
  }

  /** Withdraws an unused invite code after explicit confirmation. */
  async revokeInvite(code: string): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Retirar invitación'),
      message: this.i18n.t('El código {code} dejará de poder canjearse. Esta acción no se puede deshacer.', { code }),
      confirmLabel: this.i18n.t('Retirar'),
    });
    if (!confirmed) {
      return;
    }
    this.api.revokeInvite(code).subscribe({
      next: () => {
        this.rowFocus.remember(this.invites().map((item) => 'invite-' + item.id), 'invite-' + this.inviteId(code));
        this.toast.success(this.i18n.t('Invitación retirada.'));
        this.load();
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo retirar la invitación.'))),
    });
  }

  private inviteId(code: string): string {
    return String(this.invites().find((invite) => invite.code === code)?.id ?? '');
  }

  /** The human state of an invite code for the table. */
  inviteState(invite: InviteCode): string {
    if (invite.revoked) {
      return this.i18n.t('Retirada');
    }
    if (invite.usedBy) {
      return this.i18n.t('Usada por {name}', { name: invite.usedBy });
    }
    if (invite.expiresAt && new Date(invite.expiresAt).getTime() < Date.now()) {
      return this.i18n.t('Caducada');
    }
    return this.i18n.t('Activa');
  }
}
