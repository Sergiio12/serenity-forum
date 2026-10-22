import { ChangeDetectionStrategy, Component, DOCUMENT, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import {
  AuditActionCount,
  AuditEntry,
  Category,
  CategoryGroup,
  InviteCode,
  LogEntry,
  MemberCard,
  PermissionInfo,
  PermissionOverride,
  SiteConfig,
  UserPermissions,
} from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { ReturnFocusDirective } from '../../shared/focus-on-show/return-focus.directive';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { saveTextFile } from '../../shared/download';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { BAN_DURATIONS, actionLabel, actionTone, banDurationLabel } from '../../shared/moderation-actions';
import { AUDIT_ALERT_ACTIONS, auditActionLabel, auditActionOptions } from './admin-audit';
import { ManagedTagsComponent } from './managed-tags.component';
import { SafetyTermsComponent } from './safety-terms.component';
import { DigestRunComponent } from './digest-run.component';
import { SearchReindexComponent } from './search-reindex.component';
import { WordFiltersComponent } from './word-filters.component';
import { AdminRecordsComponent } from './admin-records.component';
import { PageTitleStrategy } from '../../core/i18n/page-title.strategy';
import { I18nService, tk } from '../../core/i18n/i18n.service';
import { problemMessage } from '../../core/problem-detail';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';

/** Pending sanction being composed for a member. */
interface SanctionDraft {
  username: string;
  type: 'ban' | 'mute' | 'warn';
}

/**
 * Lists the console loads on their own. Each one remembers whether its last
 * load failed, so the panel says so and offers a retry instead of posing as
 * empty: an empty member table and a member table that never arrived are
 * different things for the administrator.
 */
export type AdminSection = 'members' | 'structure' | 'invites' | 'audit' | 'site';

const NOTHING_FAILED: Readonly<Record<AdminSection, boolean>> = {
  members: false, structure: false, invites: false, audit: false, site: false,
};

/**
 * Tabs of the console. Declared outside the class so tests can check every
 * icon against the icon set without instantiating the component.
 */
/** Console tabs; `slug` is the value of `?pestana=` in the address bar. */
export const ADMIN_TABS = [
  { id: 'users', slug: 'miembros', label: tk('Miembros'), icon: 'users', group: tk('Comunidad') },
  { id: 'forums', slug: 'estructura', label: tk('Estructura del foro'), icon: 'list', group: tk('Contenido') },
  { id: 'tags', slug: 'etiquetas', label: tk('Etiquetas'), icon: 'tag', group: tk('Contenido') },
  { id: 'automod', slug: 'automoderacion', label: tk('Automoderación'), icon: 'warn', group: tk('Protección') },
  { id: 'security', slug: 'seguridad', label: tk('Acceso y seguridad'), icon: 'lock', group: tk('Protección') },
  { id: 'settings', slug: 'configuracion', label: tk('Configuración'), icon: 'gear', group: tk('Sistema') },
  { id: 'records', slug: 'registros', label: tk('Auditoría de registros'), icon: 'search', group: tk('Sistema') },
] as const;

/**
 * Administrator area: member management (sanctions and roles) and board structure.
 */
@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [BusyDirective, FormsModule, RouterLink, AvatarComponent, BreadcrumbsComponent, RankBadgeComponent, MemberHoverDirective,
    AppIconComponent, RelativeTimePipe, FocusOnShowDirective, ReturnFocusDirective, PaginationComponent, SafetyTermsComponent, DigestRunComponent,
    SearchReindexComponent, WordFiltersComponent, ManagedTagsComponent, AdminRecordsComponent, LoadErrorComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
})
export class AdminComponent {
  private readonly i18n = inject(I18nService);
  private readonly pageTitle = inject(PageTitleStrategy);
  private readonly api = inject(ForumApi);
  private readonly moderationApi = inject(ModerationApi);
  private readonly toast = inject(FeedbackService);
  /**
   * Tras eliminar una cuenta, levantar una sanción, cambiar un rol o retirar una invitación la tabla se
   * vuelve a pintar y el botón que tenía el foco deja de existir: el foco va a la misma fila si sigue, a
   * una vecina, o a la pestaña activa. El resultado se anuncia aparte por `FeedbackService`.
   */
  private readonly rowFocus = new RowFocus('.console-side [role="tab"][aria-selected="true"]', inject(DOCUMENT));
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);
  readonly auth = inject(AuthStore);

  readonly permissionDialog = signal<{ username: string; effective: string[]; overrides: PermissionOverride[] } | null>(null);
  readonly permissionCatalog = signal<PermissionInfo[]>([]);
  readonly permissionDraft = signal<Record<string, boolean>>({});
  readonly savingPermissions = signal(false);

  /** Which console loads failed last time; see {@link AdminSection}. */
  readonly failed = signal<Readonly<Record<AdminSection, boolean>>>(NOTHING_FAILED);

  /** Each tab carries its own icon, so the template stays free of conditionals. */
  readonly tabs = ADMIN_TABS;
  readonly activeTab = signal<(typeof this.tabs)[number]['id']>('users');

  readonly query = signal('');
  readonly members = signal<MemberCard[]>([]);
  readonly loading = signal(false);
  readonly draft = signal<SanctionDraft | null>(null);
  readonly draftReason = signal('');
  readonly draftHours = signal(24);
  /** Suspension length in seconds; `null` is permanent. */
  readonly draftBanSeconds = signal<number | null>(BAN_DURATIONS[1].seconds);
  readonly draftPoints = signal(1);
  readonly banDurations = BAN_DURATIONS;
  readonly saving = signal(false);
  /** Member whose moderation history is unfolded under its row, and the entries. */
  readonly historyOpen = signal('');
  readonly historyEntries = signal<LogEntry[]>([]);
  readonly historyLoading = signal(false);
  readonly actionLabel = actionLabel;
  readonly actionTone = actionTone;

  readonly groups = signal<CategoryGroup[]>([]);
  readonly editing = signal<Category | null>(null);
  readonly editName = signal('');
  readonly editDescription = signal('');
  readonly newForumParent = signal('');
  readonly newForumName = signal('');
  readonly newForumDescription = signal('');
  readonly newCategoryName = signal('');
  readonly newCategoryDescription = signal('');


  readonly siteConfig = signal<SiteConfig | null>(null);
  readonly siteName = signal('');
  readonly siteTagline = signal('');
  readonly siteContactEmail = signal('');
  readonly siteRules = signal('');
  readonly siteRegistrationOpen = signal(true);
  readonly siteAccessMode = signal<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  readonly savingSite = signal(false);
  readonly deleting = signal('');
  /** Username whose second factor is being cleared, while the call is in flight. */
  readonly resettingFactor = signal('');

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



  constructor() {
    // «Estructura del foro · Administración — Serenity»: the open tab names the page (U-69).
    effect(() => {
      const tab = ADMIN_TABS.find((entry) => entry.id === this.activeTab());
      this.pageTitle.setSection(tab ? { label: tab.label } : null);
    });
    void this.searchMembers();
    void this.loadGroups();
    void this.loadSiteConfig();
    // `/admin?pestana=seguridad` opens that tab: a refresh or a pasted link
    // lands where the administrator was, not on the member list.
    const requested = inject(ActivatedRoute).snapshot.queryParamMap.get('pestana');
    // Set directly, not through `selectTab`: navigating while the page is
    // being activated would cancel the navigation that opened it (U-69).
    const tab = ADMIN_TABS.find((entry) => entry.slug === requested);
    if (tab && tab.id !== 'users') {
      this.openTab(tab.id);
    }
  }

  /** Remembers whether one load of the console failed, for its panel to say so. */
  private markFailed(section: AdminSection, failed: boolean): void {
    if (this.failed()[section] !== failed) {
      this.failed.update((current) => ({ ...current, [section]: failed }));
    }
  }

  /** Loads the invite codes and the security trail of the board. */
  loadSecurity(): void {
    this.loadInvites();
    this.loadAudit();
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
        void this.loadSecurity();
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
        void this.loadSecurity();
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo retirar la invitación.'))),
    });
  }

  private inviteId(code: string): string {
    return String(this.invites().find((invite) => invite.code === code)?.id ?? '');
  }

  /** The human state of an invite code for the table. */
  /** Human label for the audited events; unknown actions render as-is. */
  readonly auditActionLabel = auditActionLabel;

  /** Whether the audited event belongs to a request without a session. */
  isAnonymousActor(actor: string): boolean {
    return actor === 'anónimo';
  }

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

  // ---- Configuración del foro ----

  /** Loads the public board configuration into the editable draft. */
  loadSiteConfig(): void {
    this.markFailed('site', false);
    this.api.site().subscribe({
      next: (config) => {
        this.siteConfig.set(config);
        this.siteName.set(config.siteName);
        this.siteTagline.set(config.tagline);
        this.siteContactEmail.set(config.contactEmail ?? '');
        this.siteRules.set(config.rulesText);
        this.siteRegistrationOpen.set(config.registrationOpen);
        this.siteAccessMode.set(config.accessMode);
      },
      error: (error) => {
        // Without the current values the form must not show: saving it would blank the board.
        this.markFailed('site', true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar la configuración del foro.')));
      },
    });
  }

  /** Persists the board configuration draft. */
  async saveSiteConfig(): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Guardar configuración'),
      message: this.i18n.t('Los cambios se aplican al instante para toda la comunidad.'),
      confirmLabel: this.i18n.t('Guardar'),
    });
    if (!confirmed) {
      return;
    }
    this.savingSite.set(true);
    this.api.updateSite({
      siteName: this.siteName().trim(),
      tagline: this.siteTagline().trim(),
      registrationOpen: this.siteRegistrationOpen(),
      rulesText: this.siteRules().trim(),
      accessMode: this.siteAccessMode(),
      contactEmail: this.siteContactEmail().trim() || null,
    }).subscribe({
      next: (config) => {
        this.savingSite.set(false);
        this.siteConfig.set(config);
        this.toast.info(this.i18n.t('Configuración del foro guardada.'));
      },
      error: (error) => {
        this.savingSite.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo guardar la configuración.')));
      },
    });
  }

  /** Deletes a member account after explicit confirmation. Team accounts are
   * protected by the backend and hidden here. */
  async deleteAccount(member: MemberCard): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Eliminar cuenta'),
      message: this.i18n.t(
        'La cuenta de {name} quedará eliminada: no podrá iniciar sesión, su perfil desaparecerá y su nombre no podrá registrarse de nuevo. Esta acción no se puede deshacer.',
        { name: member.username }),
      confirmLabel: this.i18n.t('Eliminar cuenta'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.deleting.set(member.username);
    this.api.deleteAccount(member.username).subscribe({
      next: () => {
        this.deleting.set('');
        this.rememberMemberRow(member.username);
        this.toast.success(this.i18n.t('Cuenta de {name} eliminada.', { name: member.username }));
        void this.searchMembers();
      },
      error: (error) => {
        this.deleting.set('');
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo eliminar la cuenta.')));
      },
    });
  }

  /**
   * Clears the TOTP of a member who lost the authenticator (ADR 0037). The
   * dialog spells out the one thing the software cannot do: make sure the
   * person asking is the owner. That check happens before this click.
   */
  async resetSecondFactor(member: MemberCard): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Restablecer la verificación en dos pasos'),
      message: this.i18n.t(
        'Antes de seguir, comprueba por otro canal que quien lo pide es {name}: la verificación se desactivará, todas sus sesiones se cerrarán y podrá entrar solo con la contraseña. La persona recibirá un aviso y quedará en la auditoría con tu nombre.',
        { name: member.username }),
      confirmLabel: this.i18n.t('Restablecer'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.resettingFactor.set(member.username);
    this.api.resetSecondFactor(member.username).subscribe({
      next: () => {
        this.resettingFactor.set('');
        this.toast.success(this.i18n.t('Verificación en dos pasos de {name} restablecida.', { name: member.username }));
      },
      error: (error) => {
        this.resettingFactor.set('');
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo restablecer la verificación.')));
      },
    });
  }

  /** Opens a tab from a click: the address bar follows (`?pestana=`). */
  selectTab(tab: (typeof this.tabs)[number]['id']): void {
    this.openTab(tab);
    const slug = ADMIN_TABS.find((entry) => entry.id === tab)?.slug ?? null;
    void this.router.navigate([], {
      queryParams: { pestana: tab === 'users' ? null : slug },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Shows a tab and loads what it lists; the address bar is not touched. */
  private openTab(tab: (typeof this.tabs)[number]['id']): void {
    this.activeTab.set(tab);
    if (tab === 'security' && this.invites().length === 0 && this.auditEntries().length === 0) {
      void this.loadSecurity();
    }
  }

  // ---- Members ----

  searchMembers(): void {
    const term = this.query().trim();
    this.loading.set(true);
    this.markFailed('members', false);
    const onDone = {
      next: (members: MemberCard[]) => {
        this.members.set(members);
        this.loading.set(false);
        this.rowFocus.settle();
      },
      error: (error: unknown) => {
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar la lista de miembros.')));
        this.loading.set(false);
        this.markFailed('members', true);
      },
    };
    if (term.length >= 2) {
      this.api.search(term).subscribe({ next: (results) => onDone.next(results.members.items), error: onDone.error });
    } else {
      this.api.members(0, 30, 'newest').subscribe({ next: (page) => onDone.next(page.items), error: onDone.error });
    }
  }

  startSanction(username: string, type: 'ban' | 'mute' | 'warn'): void {
    this.draft.set({ username, type });
    this.draftReason.set('');
    this.draftHours.set(24);
    this.draftBanSeconds.set(BAN_DURATIONS[1].seconds);
    this.draftPoints.set(1);
  }

  /** Unfolds (or folds) the moderation history of a member under its row. */
  toggleHistory(username: string): void {
    if (this.historyOpen() === username) {
      this.historyOpen.set('');
      return;
    }
    this.historyOpen.set(username);
    this.historyEntries.set([]);
    this.historyLoading.set(true);
    this.api.moderationHistory(username).subscribe({
      next: (entries) => {
        this.historyEntries.set(entries);
        this.historyLoading.set(false);
      },
      error: (error) => {
        this.historyLoading.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar el historial de {name}.', { name: username })));
      },
    });
  }

  cancelSanction(): void {
    this.draft.set(null);
  }

  /** Opens the granular permission editor for one member. */
  openPermissions(member: MemberCard): void {
    this.moderationApi.permissionCatalog().subscribe({
      next: (catalog) => {
        this.moderationApi.userPermissions(member.username).subscribe({
          next: (perms: UserPermissions) => {
            const draft: Record<string, boolean> = {};
            for (const info of catalog) {
              draft[info.key] = perms.effective.includes(info.key);
            }
            this.permissionCatalog.set(catalog);
            this.permissionDraft.set(draft);
            this.permissionDialog.set({ username: member.username, effective: perms.effective,
              overrides: perms.overrides });
          },
          error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudieron cargar los permisos.'))),
        });
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar el catálogo de permisos.'))),
    });
  }

  closePermissions(): void {
    this.permissionDialog.set(null);
  }

  /**
   * A click on the shade around the dialog closes it; a click inside the
   * card does not, because it bubbles up to the same element. Escape closes
   * it too, from wherever the focus is inside the dialog.
   */
  dismissPermissions(event: Event): void {
    if (event.target === event.currentTarget) {
      this.closePermissions();
    }
  }

  togglePermission(key: string, allowed: boolean): void {
    this.permissionDraft.update((current) => ({ ...current, [key]: allowed }));
  }

  async savePermissions(): Promise<void> {
    const dialog = this.permissionDialog();
    if (!dialog) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Guardar permisos'),
      message: this.i18n.t('Se actualizarán los permisos de {name}. Los cambios son inmediatos.', { name: dialog.username }),
      confirmLabel: this.i18n.t('Guardar'),
    });
    if (!confirmed) {
      return;
    }
    const grants: PermissionOverride[] = Object.entries(this.permissionDraft())
      .map(([permission, allowed]) => ({ permission, allowed }));
    this.savingPermissions.set(true);
    this.moderationApi.setUserPermissions(dialog.username, grants).subscribe({
      next: () => {
        this.savingPermissions.set(false);
        this.permissionDialog.set(null);
      },
      error: (error) => {
        this.savingPermissions.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudieron guardar los permisos.')));
      },
    });
  }

  async applySanction(): Promise<void> {
    const pending = this.draft();
    if (!pending) {
      return;
    }
    const reason = this.draftReason().trim();
    if (pending.type === 'warn' && !reason) {
      this.toast.error(this.i18n.t('Un aviso necesita un motivo: el miembro lo leerá.'));
      return;
    }
    const banLabel = banDurationLabel(this.draftBanSeconds());
    const prompts = {
      ban: {
        title: this.i18n.t('Suspender miembro'),
        message: this.i18n.t('El acceso de {name} quedará bloqueado ({duration}).',
          { name: pending.username, duration: this.i18n.t(banLabel).toLowerCase() }),
        confirmLabel: this.i18n.t('Suspender'),
      },
      mute: {
        title: this.i18n.t('Silenciar miembro'),
        message: this.i18n.t('{name} no podrá escribir durante {n} horas.', { name: pending.username, n: this.draftHours() }),
        confirmLabel: this.i18n.t('Silenciar'),
      },
      warn: {
        title: this.i18n.t('Advertir al miembro'),
        message: this.i18n.t('{name} recibirá un aviso de {n} punto(s) con el motivo indicado.',
          { name: pending.username, n: this.draftPoints() }),
        confirmLabel: this.i18n.t('Advertir'),
      },
    };
    const confirmed = await this.confirm.confirm({ ...prompts[pending.type], danger: pending.type !== 'warn' });
    if (!confirmed) {
      return;
    }
    this.saving.set(true);
    // The member list refreshes with the sanction applied: no fanfare needed.
    const onDone = () => {
      this.saving.set(false);
      this.draft.set(null);
      void this.searchMembers();
    };
    const onError = () => {
      this.saving.set(false);
      this.toast.error(this.i18n.t('No se pudo aplicar la sanción.'));
    };
    if (pending.type === 'ban') {
      this.moderationApi.banUser(pending.username, reason || 'Sin motivo indicado', this.draftBanSeconds())
        .subscribe({ next: onDone, error: onError });
    } else if (pending.type === 'mute') {
      this.moderationApi.muteUser(pending.username, this.draftHours(), reason || 'Sin motivo indicado')
        .subscribe({ next: onDone, error: onError });
    } else {
      this.moderationApi.warnUser(pending.username, reason, this.draftPoints()).subscribe({
        next: () => {
          onDone();
          this.toast.info(this.i18n.t('Aviso registrado y notificado a {name}.', { name: pending.username }));
        },
        error: onError,
      });
    }
  }

  async liftSanction(username: string, kind: 'ban' | 'mute'): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: kind === 'ban' ? this.i18n.t('Levantar suspensión') : this.i18n.t('Levantar silencio'),
      message: this.i18n.t('¿Restaurar el acceso completo de {name}?', { name: username }),
      confirmLabel: this.i18n.t('Levantar'),
    });
    if (!confirmed) {
      return;
    }
    const request = kind === 'ban' ? this.moderationApi.unbanUser(username) : this.moderationApi.unmuteUser(username);
    request.subscribe({
      next: () => {
        this.rememberMemberRow(username);
        this.toast.success(kind === 'ban' ? this.i18n.t('Suspensión levantada.') : this.i18n.t('Silencio levantado.'));
        void this.searchMembers();
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo levantar la sanción.'))),
    });
  }

  async changeRole(member: MemberCard, event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    const role = select.value as MemberCard['role'];
    if (role === member.role) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Cambiar rol'),
      message: this.i18n.t('¿Convertir a {name} en {role}? Se aplicará en su próximo inicio de sesión.',
        { name: member.username, role: role.toLowerCase() }),
      confirmLabel: this.i18n.t('Cambiar'),
      danger: role === 'MEMBER',
    });
    if (!confirmed) {
      // The select already shows the new value: put the real role back.
      select.value = member.role;
      return;
    }
    this.moderationApi.changeRole(member.username, role).subscribe({
      next: () => {
        this.rememberMemberRow(member.username);
        this.toast.success(this.i18n.t('Rol de {name} cambiado a {role}.', { name: member.username, role: role.toLowerCase() }));
        void this.searchMembers();
      },
      error: (error) => {
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cambiar el rol.')));
        void this.searchMembers();
      },
    });
  }

  /** The member table re-renders after every action: keep the focus on (or next to) the row. */
  private rememberMemberRow(username: string): void {
    this.rowFocus.remember(this.members().map((item) => 'member-' + item.username), 'member-' + username);
  }

  // ---- Board structure ----

  loadGroups(): void {
    this.markFailed('structure', false);
    this.api.categories().subscribe({
      next: (tree) => this.groups.set(tree),
      error: (error) => {
        this.markFailed('structure', true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar la estructura del foro.')));
      },
    });
  }

  startEdit(forum: Category): void {
    this.editing.set(forum);
    this.editName.set(forum.name);
    this.editDescription.set(forum.description ?? '');
  }

  cancelEdit(): void {
    this.editing.set(null);
  }

  saveEdit(): void {
    const forum = this.editing();
    if (!forum) {
      return;
    }
    this.api.updateCategory(forum.slug, this.editName().trim(), this.editDescription().trim()).subscribe({
      next: () => {
        this.cancelEdit();
        void this.loadGroups();
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo actualizar el foro.'))),
    });
  }

  async createForum(): Promise<void> {
    const parent = this.newForumParent();
    const name = this.newForumName().trim();
    if (!parent || name.length < 3) {
      this.toast.error(this.i18n.t('Elige un foro padre y un nombre de al menos 3 letras.'));
      return;
    }
    this.api.createForum(parent, name, this.newForumDescription().trim()).subscribe({
      next: () => {
        this.newForumName.set('');
        this.newForumDescription.set('');
        void this.loadGroups();
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo crear el foro.'))),
    });
  }

  createCategory(): void {
    const name = this.newCategoryName().trim();
    if (name.length < 3) {
      this.toast.error(this.i18n.t('El nombre de la categoría es demasiado corto.'));
      return;
    }
    this.api.createCategory(name, this.newCategoryDescription().trim()).subscribe({
      next: () => {
        this.newCategoryName.set('');
        this.newCategoryDescription.set('');
        void this.loadGroups();
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo crear la categoría.'))),
    });
  }

  // ---- Auditoría de registros ----
}
