import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import {
  AuditEntry,
  Category,
  CategoryGroup,
  InviteCode,
  MemberCard,
  PermissionInfo,
  PermissionOverride,
  SiteConfig,
  SystemLog,
  JournalEvent,
  Page,
  SystemLogStats,
  UserPermissions,
  WordFilter,
  WordFilterAction,
  RecordAudit,
  RecordEntityOption,
  RecordRevision,
} from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';

/** Pending sanction being composed for a member. */
interface SanctionDraft {
  username: string;
  type: 'ban' | 'mute';
}

/**
 * Tabs of the console. Declared outside the class so tests can check every
 * icon against the icon set without instantiating the component.
 */
export const ADMIN_TABS = [
  { id: 'users', label: 'Miembros', icon: 'users' },
  { id: 'forums', label: 'Estructura del foro', icon: 'list' },
  { id: 'automod', label: 'Automoderación', icon: 'warn' },
  { id: 'security', label: 'Acceso y seguridad', icon: 'lock' },
  { id: 'settings', label: 'Configuración', icon: 'gear' },
  { id: 'logs', label: 'Registros del sistema', icon: 'shield' },
  { id: 'events', label: 'Diario de eventos', icon: 'list' },
  { id: 'records', label: 'Auditoría de registros', icon: 'search' },
] as const;

/**
 * Administrator area: member management (sanctions and roles) and board structure.
 */
@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [FormsModule, RouterLink, AvatarComponent, BreadcrumbsComponent, RankBadgeComponent, MemberHoverDirective,
    AppIconComponent, RelativeTimePipe, FocusOnShowDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
})
export class AdminComponent {
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);
  readonly auth = inject(AuthStore);

  readonly permissionDialog = signal<{ username: string; effective: string[]; overrides: PermissionOverride[] } | null>(null);
  readonly permissionCatalog = signal<PermissionInfo[]>([]);
  readonly permissionDraft = signal<Record<string, boolean>>({});
  readonly savingPermissions = signal(false);

  /** Each tab carries its own icon, so the template stays free of conditionals. */
  readonly tabs = ADMIN_TABS;
  readonly activeTab = signal<(typeof this.tabs)[number]['id']>('users');

  readonly query = signal('');
  readonly members = signal<MemberCard[]>([]);
  readonly loading = signal(false);
  readonly draft = signal<SanctionDraft | null>(null);
  readonly draftReason = signal('');
  readonly draftHours = signal(24);
  readonly saving = signal(false);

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
  readonly siteRules = signal('');
  readonly siteRegistrationOpen = signal(true);
  readonly siteAccessMode = signal<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  readonly savingSite = signal(false);
  readonly deleting = signal('');

  readonly invites = signal<InviteCode[]>([]);
  readonly invitesLoading = signal(false);
  readonly inviteNote = signal('');
  readonly inviteDays = signal(30);
  readonly inviteMinting = signal(false);
  readonly lastMintedCode = signal('');
  readonly auditEntries = signal<AuditEntry[]>([]);
  readonly auditLoading = signal(false);

  readonly systemLogs = signal<SystemLog[]>([]);
  readonly systemLogStats = signal<SystemLogStats | null>(null);
  readonly systemLogLoading = signal(false);
  readonly systemLogTotal = signal(0);
  readonly systemLogPage = signal(0);
  readonly systemLogLevel = signal('');
  readonly systemLogSource = signal('');
  readonly systemLogOpenOnly = signal(false);
  readonly systemLogExpanded = signal<number | null>(null);
  readonly systemLogBusy = signal(false);
  private readonly systemLogSize = 20;

  readonly recordEntities = signal<RecordEntityOption[]>([]);
  readonly recordEntity = signal('');
  readonly recordMode = signal<'deleted' | 'changes'>('deleted');
  readonly recordRows = signal<RecordAudit[]>([]);
  readonly recordTotal = signal(0);
  readonly recordPage = signal(0);
  readonly recordLoading = signal(false);
  readonly recordActor = signal('');
  readonly recordSince = signal('');
  readonly recordDetail = signal<RecordAudit | null>(null);
  readonly recordDetailLoading = signal(false);
  readonly recordHistory = signal<RecordRevision[]>([]);
  private readonly recordSize = 20;

  readonly wordFilters = signal<WordFilter[]>([]);
  readonly wordFilterLoading = signal(false);
  readonly wordFilterLoaded = signal(false);
  readonly newFilterPattern = signal('');
  readonly newFilterAction = signal<WordFilterAction>('QUARANTINE');
  readonly savingFilter = signal(false);
  readonly busyFilterId = signal<number | null>(null);

  constructor() {
    void this.searchMembers();
    void this.loadGroups();
    void this.loadSiteConfig();
  }

  /** Loads the invite codes and the security trail of the board. */
  loadSecurity(): void {
    this.invitesLoading.set(true);
    this.api.invites().subscribe({
      next: (list) => {
        this.invites.set(list);
        this.invitesLoading.set(false);
      },
      error: () => {
        this.invitesLoading.set(false);
        this.toast.error('No se pudieron cargar las invitaciones.');
      },
    });
    this.auditLoading.set(true);
    this.api.auditLog(0, 25).subscribe({
      next: (page) => {
        this.auditEntries.set(page.items);
        this.auditLoading.set(false);
      },
      error: () => {
        this.auditLoading.set(false);
        this.toast.error('No se pudo cargar el registro de seguridad.');
      },
    });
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
        this.toast.info('Invitación creada: ' + invite.code);
        void this.loadSecurity();
      },
      error: () => {
        this.inviteMinting.set(false);
        this.toast.error('No se pudo crear la invitación.');
      },
    });
  }

  /** Withdraws an unused invite code after explicit confirmation. */
  async revokeInvite(code: string): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Retirar invitación',
      message: 'El código ' + code + ' dejará de poder canjearse. Esta acción no se puede deshacer.',
      confirmLabel: 'Retirar',
    });
    if (!confirmed) {
      return;
    }
    this.api.revokeInvite(code).subscribe({
      next: () => {
        void this.loadSecurity();
      },
      error: () => this.toast.error('No se pudo retirar la invitación.'),
    });
  }

  /** The human state of an invite code for the table. */
  /** Human label for the audited events; unknown actions render as-is. */
  auditActionLabel(action: string): string {
    const labels: Record<string, string> = {
      register: 'Registro de cuenta',
      login_failed: 'Acceso rechazado',
      totp_enabled: 'Segundo factor activado',
      totp_disabled: 'Segundo factor desactivado',
      password_changed: 'Contraseña cambiada',
      sessions_revoked: 'Sesiones cerradas',
      invite_created: 'Invitación creada',
      invite_revoked: 'Invitación retirada',
      invite_used: 'Invitación usada',
      record_deleted: 'Registro eliminado',
      related_accounts_checked: 'Consulta de cuentas relacionadas',
      request_unauthenticated: 'Petición sin sesión',
    };
    return labels[action] ?? action;
  }

  /** Whether the audited event belongs to a request without a session. */
  isAnonymousActor(actor: string): boolean {
    return actor === 'anónimo';
  }

  inviteState(invite: InviteCode): string {
    if (invite.revoked) {
      return 'Retirada';
    }
    if (invite.usedBy) {
      return 'Usada por ' + invite.usedBy;
    }
    if (invite.expiresAt && new Date(invite.expiresAt).getTime() < Date.now()) {
      return 'Caducada';
    }
    return 'Activa';
  }

  // ---- Configuración del foro ----

  /** Loads the public board configuration into the editable draft. */
  loadSiteConfig(): void {
    this.api.site().subscribe({
      next: (config) => {
        this.siteConfig.set(config);
        this.siteName.set(config.siteName);
        this.siteTagline.set(config.tagline);
        this.siteRules.set(config.rulesText);
        this.siteRegistrationOpen.set(config.registrationOpen);
        this.siteAccessMode.set(config.accessMode);
      },
      error: () => this.toast.error('No se pudo cargar la configuración del foro.'),
    });
  }

  /** Persists the board configuration draft. */
  async saveSiteConfig(): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Guardar configuración',
      message: 'Los cambios se aplican al instante para toda la comunidad.',
      confirmLabel: 'Guardar',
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
    }).subscribe({
      next: (config) => {
        this.savingSite.set(false);
        this.siteConfig.set(config);
        this.toast.info('Configuración del foro guardada.');
      },
      error: () => {
        this.savingSite.set(false);
        this.toast.error('No se pudo guardar la configuración.');
      },
    });
  }

  /** Deletes a member account after explicit confirmation. Team accounts are
   * protected by the backend and hidden here. */
  async deleteAccount(member: MemberCard): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Eliminar cuenta',
      message: 'La cuenta de ' + member.username + ' quedará eliminada: no podrá iniciar sesión, '
          + 'su perfil desaparecerá y su nombre no podrá registrarse de nuevo. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar cuenta',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.deleting.set(member.username);
    this.api.deleteAccount(member.username).subscribe({
      next: () => {
        this.deleting.set('');
        void this.searchMembers();
      },
      error: () => {
        this.deleting.set('');
        this.toast.error('No se pudo eliminar la cuenta.');
      },
    });
  }

  selectTab(tab: (typeof this.tabs)[number]['id']): void {
    this.activeTab.set(tab);
    if (tab === 'security' && this.invites().length === 0 && this.auditEntries().length === 0) {
      void this.loadSecurity();
    }
    if (tab === 'logs' && this.systemLogStats() === null) {
      void this.loadSystemLogs();
    }
    if (tab === 'automod' && !this.wordFilterLoaded()) {
      void this.loadWordFilters();
    }
    if (tab === 'records' && this.recordEntities().length === 0) {
      void this.loadRecordEntities();
    }
    if (tab === 'events' && this.journalEvents() === null && !this.eventsLoading()) {
      void this.loadJournal(0);
    }
  }

  // ---- Automoderación ----

  /** Loads the automoderation ruleset with how often each rule has fired. */
  loadWordFilters(): void {
    this.wordFilterLoading.set(true);
    this.api.wordFilters().subscribe({
      next: (list) => {
        this.wordFilters.set(list);
        this.wordFilterLoading.set(false);
        this.wordFilterLoaded.set(true);
      },
      error: () => {
        this.wordFilterLoading.set(false);
        this.toast.error('No se pudo cargar la automoderación.');
      },
    });
  }

  /** Adds a rule. The backend is the authority on duplicates and on limits. */
  createWordFilter(): void {
    const pattern = this.newFilterPattern().trim();
    if (pattern === '' || this.savingFilter()) {
      return;
    }
    this.savingFilter.set(true);
    this.api.createWordFilter(pattern, this.newFilterAction()).subscribe({
      next: (created) => {
        this.savingFilter.set(false);
        this.newFilterPattern.set('');
        this.toast.success('Filtro añadido: ' + created.pattern);
        void this.loadWordFilters();
      },
      error: () => {
        this.savingFilter.set(false);
        this.toast.error('No se pudo añadir el filtro. Puede que ya exista.');
      },
    });
  }

  /** Switches a rule on or off, keeping its history of hits. */
  toggleWordFilter(filter: WordFilter): void {
    this.busyFilterId.set(filter.id);
    this.api.setWordFilterEnabled(filter.id, !filter.enabled).subscribe({
      next: () => {
        this.busyFilterId.set(null);
        void this.loadWordFilters();
      },
      error: () => {
        this.busyFilterId.set(null);
        this.toast.error('No se pudo cambiar el filtro.');
      },
    });
  }

  /** Removes a rule after explicit confirmation. */
  async removeWordFilter(filter: WordFilter): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Eliminar filtro',
      message: 'La expresión «' + filter.pattern + '» dejará de revisarse. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar',
    });
    if (!confirmed) {
      return;
    }
    this.busyFilterId.set(filter.id);
    this.api.deleteWordFilter(filter.id).subscribe({
      next: () => {
        this.busyFilterId.set(null);
        this.toast.success('Filtro eliminado.');
        void this.loadWordFilters();
      },
      error: () => {
        this.busyFilterId.set(null);
        this.toast.error('No se pudo eliminar el filtro.');
      },
    });
  }

  /** What the rule does, in the words of the console. */
  filterActionLabel(action: WordFilterAction): string {
    return action === 'BLOCK' ? 'Rechazar el mensaje' : 'Retener para el equipo';
  }

  // ---- Diario de eventos unificado ----

  readonly journalEvents = signal<Page<JournalEvent> | null>(null);
  readonly eventsLoading = signal(false);
  readonly eventsFailed = signal(false);
  readonly evLevel = signal('');
  readonly evChannel = signal('');
  readonly evActor = signal('');
  readonly evIp = signal('');
  readonly evCorrelation = signal('');
  readonly evTerm = signal('');
  readonly evPage = signal(0);
  readonly evExpanded = signal<number | null>(null);

  /** Loads the journal page with the active filters. */
  loadJournal(page: number): void {
    this.eventsLoading.set(true);
    this.eventsFailed.set(false);
    this.api.journalEvents(page, 20, {
      level: this.evLevel(), channel: this.evChannel(), actor: this.evActor(),
      ip: this.evIp(), correlation: this.evCorrelation(), term: this.evTerm(),
    }).subscribe({
      next: (result) => {
        this.journalEvents.set(result);
        this.evPage.set(result.page);
        this.eventsLoading.set(false);
      },
      error: () => {
        this.eventsLoading.set(false);
        this.eventsFailed.set(true);
        this.toast.error('No se pudo cargar el diario de eventos.');
      },
    });
  }

  applyJournalFilters(): void {
    this.evExpanded.set(null);
    void this.loadJournal(0);
  }

  clearJournalFilters(): void {
    this.evLevel.set('');
    this.evChannel.set('');
    this.evActor.set('');
    this.evIp.set('');
    this.evCorrelation.set('');
    this.evTerm.set('');
    this.evExpanded.set(null);
    void this.loadJournal(0);
  }

  /** Follows one event's request chain: every lane that fired together. */
  followChain(event: JournalEvent): void {
    if (!event.correlationId) {
      return;
    }
    this.evCorrelation.set(event.correlationId);
    this.evExpanded.set(null);
    void this.loadJournal(0);
  }

  toggleEvent(event: JournalEvent): void {
    this.evExpanded.set(this.evExpanded() === event.id ? null : event.id);
  }

  /** Head of the correlation identifier for compact display. */
  shortCorrelation(correlationId: string | null): string {
    return correlationId ? correlationId.slice(0, 8) + '…' : '—';
  }

  // ---- System log ----

  /** Loads the incident dashboard and the filtered page of incidents. */
  loadSystemLogs(page = 0): void {
    this.systemLogLoading.set(true);
    this.systemLogPage.set(page);
    this.api.systemLogStats().subscribe({
      next: (stats) => this.systemLogStats.set(stats),
      error: () => this.toast.error('No se pudo cargar el resumen de incidentes.'),
    });
    this.api.systemLogs(page, this.systemLogSize, this.systemLogLevel() || undefined,
      this.systemLogSource() || undefined, this.systemLogOpenOnly()).subscribe({
      next: (result) => {
        this.systemLogs.set(result.items);
        this.systemLogTotal.set(result.totalElements);
        this.systemLogLoading.set(false);
      },
      error: () => {
        this.toast.error('No se pudo cargar el registro del sistema.');
        this.systemLogLoading.set(false);
      },
    });
  }

  /** Applies a filter change from page zero. */
  filterSystemLogs(): void {
    this.systemLogExpanded.set(null);
    this.loadSystemLogs(0);
  }

  /** Flips the open-only checkbox and reloads. */
  toggleSystemLogOpenOnly(): void {
    this.systemLogOpenOnly.set(!this.systemLogOpenOnly());
    this.filterSystemLogs();
  }

  /** Expands or collapses the technical detail of one incident. */
  toggleSystemLogDetail(id: number): void {
    this.systemLogExpanded.set(this.systemLogExpanded() === id ? null : id);
  }

  /** Older or newer pages. */
  moveSystemLogPage(delta: number): void {
    const next = this.systemLogPage() + delta;
    if (next < 0 || next * this.systemLogSize >= this.systemLogTotal()) {
      return;
    }
    this.systemLogExpanded.set(null);
    this.loadSystemLogs(next);
  }

  /** Marks one incident as reviewed. */
  resolveSystemLog(id: number): void {
    this.systemLogBusy.set(true);
    this.api.resolveSystemLog(id).subscribe({
      next: () => {
        this.systemLogBusy.set(false);
        this.loadSystemLogs(this.systemLogPage());
      },
      error: () => {
        this.systemLogBusy.set(false);
        this.toast.error('No se pudo cerrar el incidente.');
      },
    });
  }

  /** Closes every open incident after explicit confirmation. */
  async resolveAllSystemLogs(): Promise<void> {
    const open = this.systemLogStats()?.open ?? 0;
    if (open === 0) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: 'Cerrar incidentes abiertos',
      message: 'Se marcarán como revisados los ' + open + ' incidentes abiertos. Esta acción no se puede deshacer.',
      confirmLabel: 'Cerrar todos',
    });
    if (!confirmed) {
      return;
    }
    this.systemLogBusy.set(true);
    this.api.resolveAllSystemLogs().subscribe({
      next: () => {
        this.systemLogBusy.set(false);
        this.loadSystemLogs(0);
      },
      error: () => {
        this.systemLogBusy.set(false);
        this.toast.error('No se pudieron cerrar los incidentes.');
      },
    });
  }

  /** Total pages for the pager hint. */
  systemLogPageCount(): number {
    return Math.max(1, Math.ceil(this.systemLogTotal() / this.systemLogSize));
  }

  // ---- Members ----

  searchMembers(): void {
    const term = this.query().trim();
    this.loading.set(true);
    const onDone = {
      next: (members: MemberCard[]) => {
        this.members.set(members);
        this.loading.set(false);
      },
      error: () => {
        this.toast.error('No se pudo cargar la lista de miembros.');
        this.loading.set(false);
      },
    };
    if (term.length >= 2) {
      this.api.search(term).subscribe({ next: (results) => onDone.next(results.members.items), error: onDone.error });
    } else {
      this.api.members(0, 30, 'newest').subscribe({ next: (page) => onDone.next(page.items), error: onDone.error });
    }
  }

  startSanction(username: string, type: 'ban' | 'mute'): void {
    this.draft.set({ username, type });
    this.draftReason.set('');
    this.draftHours.set(24);
  }

  cancelSanction(): void {
    this.draft.set(null);
  }

  /** Opens the granular permission editor for one member. */
  openPermissions(member: MemberCard): void {
    this.api.permissionCatalog().subscribe({
      next: (catalog) => {
        this.api.userPermissions(member.username).subscribe({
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
          error: () => this.toast.error('No se pudieron cargar los permisos.'),
        });
      },
      error: () => this.toast.error('No se pudo cargar el catálogo de permisos.'),
    });
  }

  closePermissions(): void {
    this.permissionDialog.set(null);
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
      title: 'Guardar permisos',
      message: 'Se actualizarán los permisos de ' + dialog.username + '. Los cambios son inmediatos.',
      confirmLabel: 'Guardar',
    });
    if (!confirmed) {
      return;
    }
    const grants: PermissionOverride[] = Object.entries(this.permissionDraft())
      .map(([permission, allowed]) => ({ permission, allowed }));
    this.savingPermissions.set(true);
    this.api.setUserPermissions(dialog.username, grants).subscribe({
      next: () => {
        this.savingPermissions.set(false);
        this.permissionDialog.set(null);
      },
      error: () => {
        this.savingPermissions.set(false);
        this.toast.error('No se pudieron guardar los permisos.');
      },
    });
  }

  async applySanction(): Promise<void> {
    const pending = this.draft();
    if (!pending) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: pending.type === 'ban' ? 'Suspender miembro' : 'Silenciar miembro',
      message: pending.type === 'ban'
        ? 'El acceso de ' + pending.username + ' quedará bloqueado según la duración indicada.'
        : pending.username + ' no podrá escribir durante ' + this.draftHours() + ' horas.',
      confirmLabel: pending.type === 'ban' ? 'Suspender' : 'Silenciar',
      danger: true,
    });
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
      this.toast.error('No se pudo aplicar la sanción.');
    };
    if (pending.type === 'ban') {
      this.api.banUser(pending.username, this.draftReason().trim() || 'Sin motivo indicado', null)
        .subscribe({ next: onDone, error: onError });
    } else {
      this.api.muteUser(pending.username, this.draftHours(), this.draftReason().trim() || 'Sin motivo indicado')
        .subscribe({ next: onDone, error: onError });
    }
  }

  async liftSanction(username: string, kind: 'ban' | 'mute'): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: kind === 'ban' ? 'Levantar suspensión' : 'Levantar silencio',
      message: `¿Restaurar el acceso completo de ${username}?`,
      confirmLabel: 'Levantar',
    });
    if (!confirmed) {
      return;
    }
    const request = kind === 'ban' ? this.api.unbanUser(username) : this.api.unmuteUser(username);
    request.subscribe({
      next: () => {
        void this.searchMembers();
      },
      error: () => this.toast.error('No se pudo levantar la sanción.'),
    });
  }

  async changeRole(member: MemberCard, event: Event): Promise<void> {
    const role = (event.target as HTMLSelectElement).value as MemberCard['role'];
    const confirmed = await this.confirm.confirm({
      title: 'Cambiar rol',
      message: `¿Convertir a ${member.username} en ${role.toLowerCase()}? Se aplicará en su próximo inicio de sesión.`,
      confirmLabel: 'Cambiar',
      danger: role === 'MEMBER',
    });
    if (!confirmed) {
      return;
    }
    this.api.changeRole(member.username, role).subscribe({
      next: () => {
        void this.searchMembers();
      },
      error: () => {
        this.toast.error('No se pudo cambiar el rol.');
        void this.searchMembers();
      },
    });
  }

  // ---- Board structure ----

  private loadGroups(): void {
    this.api.categories().subscribe({
      next: (tree) => this.groups.set(tree),
      error: () => this.toast.info('No se pudo cargar la estructura del foro.'),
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
      error: () => this.toast.error('No se pudo actualizar el foro.'),
    });
  }

  async createForum(): Promise<void> {
    const parent = this.newForumParent();
    const name = this.newForumName().trim();
    if (!parent || name.length < 3) {
      this.toast.error('Elige un foro padre y un nombre de al menos 3 letras.');
      return;
    }
    this.api.createForum(parent, name, this.newForumDescription().trim()).subscribe({
      next: () => {
        this.newForumName.set('');
        this.newForumDescription.set('');
        void this.loadGroups();
      },
      error: () => this.toast.error('No se pudo crear el foro.'),
    });
  }

  createCategory(): void {
    const name = this.newCategoryName().trim();
    if (name.length < 3) {
      this.toast.error('El nombre de la categoría es demasiado corto.');
      return;
    }
    this.api.createCategory(name, this.newCategoryDescription().trim()).subscribe({
      next: () => {
        this.newCategoryName.set('');
        this.newCategoryDescription.set('');
        void this.loadGroups();
      },
      error: () => this.toast.error('No se pudo crear la categoría.'),
    });
  }

  // ---- Auditoría de registros ----

  /** Loads the selector of what can be inspected, then its first page. */
  loadRecordEntities(): void {
    this.api.recordEntities().subscribe({
      next: (entities) => {
        this.recordEntities.set(entities);
        if (!this.recordEntity() && entities.length > 0) {
          this.recordEntity.set(entities[0].entity);
        }
        this.loadRecords(0);
      },
      error: () => this.toast.error('No se pudo cargar qué se puede auditar.'),
    });
  }

  /**
   * Loads the rows of the selected entity: the deleted ones, or the ones modified
   * inside a window. Both are reads —there is nothing to restore or purge here—.
   */
  loadRecords(page = 0): void {
    const entity = this.recordEntity();
    if (!entity) {
      return;
    }
    this.recordLoading.set(true);
    this.recordPage.set(page);
    const since = this.recordSinceIso();
    if (this.recordMode() === 'changes') {
      this.api.recordChanges(entity, since, this.recordSize).subscribe({
        next: (rows) => {
          this.recordRows.set(rows);
          this.recordTotal.set(rows.length);
          this.recordLoading.set(false);
        },
        error: () => {
          this.recordLoading.set(false);
          this.toast.error('No se pudo cargar la ventana de cambios.');
        },
      });
      return;
    }
    this.api.deletedRecords(entity, page, this.recordSize, this.recordActor().trim() || undefined, since)
      .subscribe({
        next: (result) => {
          this.recordRows.set(result.items);
          this.recordTotal.set(result.totalElements);
          this.recordLoading.set(false);
        },
        error: () => {
          this.recordLoading.set(false);
          this.toast.error('No se pudo cargar el contenido borrado.');
        },
      });
  }

  /** Applies a filter change from page zero. */
  filterRecords(): void {
    this.recordDetail.set(null);
    this.loadRecords(0);
  }

  /** Switches between the deleted rows and the window of changes. */
  selectRecordMode(mode: 'deleted' | 'changes'): void {
    if (this.recordMode() === mode) {
      return;
    }
    this.recordMode.set(mode);
    this.filterRecords();
  }

  /** Changes the entity being inspected. */
  selectRecordEntity(entity: string): void {
    this.recordEntity.set(entity);
    this.filterRecords();
  }

  /** Older or newer pages. The window of changes is a single page. */
  moveRecordPage(delta: number): void {
    if (this.recordMode() === 'changes') {
      return;
    }
    const next = this.recordPage() + delta;
    if (next < 0 || next * this.recordSize >= this.recordTotal()) {
      return;
    }
    this.recordDetail.set(null);
    this.loadRecords(next);
  }

  /**
   * Opens the complete audit card of one row, with every version of it: the columns
   * remember the last hand and the revisions remember all of them.
   */
  openRecord(row: RecordAudit): void {
    this.recordDetailLoading.set(true);
    this.recordHistory.set([]);
    this.api.recordHistory(row.entity, row.id).subscribe({
      next: (revisions) => this.recordHistory.set(revisions),
      error: () => this.toast.error('No se pudo cargar el historial de revisiones.'),
    });
    this.api.recordCard(row.entity, row.id).subscribe({
      next: (card) => {
        this.recordDetail.set(card);
        this.recordDetailLoading.set(false);
      },
      error: () => {
        this.recordDetailLoading.set(false);
        this.toast.error('No se pudo abrir la ficha del registro.');
      },
    });
  }

  /** Closes the audit card. */
  closeRecordDetail(): void {
    this.recordDetail.set(null);
    this.recordHistory.set([]);
  }

  /** How many pages the current filter has. */
  recordPageCount(): number {
    return Math.max(1, Math.ceil(this.recordTotal() / this.recordSize));
  }

  /** Title of the entity being inspected, for the empty states. */
  recordEntityTitle(): string {
    const entity = this.recordEntity();
    return this.recordEntities().find((option) => option.entity === entity)?.title ?? entity;
  }

  /** The date filter as the instant the API expects, or undefined for «always». */
  private recordSinceIso(): string | undefined {
    const date = this.recordSince();
    return date ? `${date}T00:00:00Z` : undefined;
  }
}
