import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import {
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
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { BAN_DURATIONS, actionLabel, actionTone, banDurationLabel } from '../../shared/moderation-actions';

/** Pending sanction being composed for a member. */
interface SanctionDraft {
  username: string;
  type: 'ban' | 'mute' | 'warn';
}

/**
 * Human labels of the security trail events, one per code the API records
 * (`audit.record(actor, "code", …)` and `AuthRejectionAuditor`). A code without
 * a label rendered raw; a spec now checks this table against the Java sources.
 */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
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
  record_restored: 'Registro restaurado',
  related_accounts_checked: 'Consulta de cuentas relacionadas',
  request_unauthenticated: 'Petición sin sesión',
  request_forbidden: 'Petición rechazada por rol',
  permission_denied: 'Permiso denegado',
  access_mode_changed: 'Modo de acceso cambiado',
  config_changed: 'Configuración cambiada',
  tag_renamed: 'Etiqueta renombrada',
};

/** Security events that deserve a red badge: someone was kept out. */
const AUDIT_ALERT_ACTIONS = new Set(['login_failed', 'request_unauthenticated', 'request_forbidden',
  'permission_denied']);

/**
 * Tabs of the console. Declared outside the class so tests can check every
 * icon against the icon set without instantiating the component.
 */
/** Console tabs; `slug` is the value of `?pestana=` in the address bar. */
export const ADMIN_TABS = [
  { id: 'users', slug: 'miembros', label: 'Miembros', icon: 'users' },
  { id: 'forums', slug: 'estructura', label: 'Estructura del foro', icon: 'list' },
  { id: 'automod', slug: 'automoderacion', label: 'Automoderación', icon: 'warn' },
  { id: 'security', slug: 'seguridad', label: 'Acceso y seguridad', icon: 'lock' },
  { id: 'settings', slug: 'configuracion', label: 'Configuración', icon: 'gear' },
  { id: 'records', slug: 'registros', label: 'Auditoría de registros', icon: 'search' },
] as const;

/**
 * Administrator area: member management (sanctions and roles) and board structure.
 */
@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [FormsModule, RouterLink, AvatarComponent, BreadcrumbsComponent, RankBadgeComponent, MemberHoverDirective,
    AppIconComponent, RelativeTimePipe, FocusOnShowDirective, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
})
export class AdminComponent {
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly router = inject(Router);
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
  readonly auditPage = signal(0);
  readonly auditTotalPages = signal(0);
  readonly auditTotal = signal(0);
  readonly auditActor = signal('');
  readonly auditAction = signal('');
  /** Every labelled security event, filterable, sorted in Spanish. */
  readonly auditActions = [
    { value: '', label: 'Todos los eventos' },
    ...Object.entries(AUDIT_ACTION_LABELS)
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es')),
  ];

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
    // `/admin?pestana=seguridad` opens that tab: a refresh or a pasted link
    // lands where the administrator was, not on the member list.
    const requested = inject(ActivatedRoute).snapshot.queryParamMap.get('pestana');
    const tab = ADMIN_TABS.find((entry) => entry.slug === requested);
    if (tab && tab.id !== 'users') {
      this.selectTab(tab.id);
    }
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
    this.loadAudit();
  }

  /** One page of the security trail with the current filters. */
  loadAudit(): void {
    this.auditLoading.set(true);
    const actor = this.auditActor().trim() || undefined;
    const action = this.auditAction() || undefined;
    this.api.auditLog(this.auditPage(), 25, actor, action).subscribe({
      next: (page) => {
        this.auditEntries.set(page.items);
        this.auditTotalPages.set(page.totalPages);
        this.auditTotal.set(page.totalElements);
        this.auditLoading.set(false);
      },
      error: () => {
        this.auditLoading.set(false);
        this.toast.error('No se pudo cargar el registro de seguridad.');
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
    return AUDIT_ACTION_LABELS[action] ?? action;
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
    const slug = ADMIN_TABS.find((entry) => entry.id === tab)?.slug ?? null;
    void this.router.navigate([], {
      queryParams: { pestana: tab === 'users' ? null : slug },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (tab === 'security' && this.invites().length === 0 && this.auditEntries().length === 0) {
      void this.loadSecurity();
    }
    if (tab === 'automod' && !this.wordFilterLoaded()) {
      void this.loadWordFilters();
    }
    if (tab === 'records' && this.recordEntities().length === 0) {
      void this.loadRecordEntities();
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
      error: () => {
        this.historyLoading.set(false);
        this.toast.error('No se pudo cargar el historial de ' + username + '.');
      },
    });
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
    const reason = this.draftReason().trim();
    if (pending.type === 'warn' && !reason) {
      this.toast.error('Un aviso necesita un motivo: el miembro lo leerá.');
      return;
    }
    const banLabel = banDurationLabel(this.draftBanSeconds());
    const prompts = {
      ban: {
        title: 'Suspender miembro',
        message: `El acceso de ${pending.username} quedará bloqueado (${banLabel.toLowerCase()}).`,
        confirmLabel: 'Suspender',
      },
      mute: {
        title: 'Silenciar miembro',
        message: `${pending.username} no podrá escribir durante ${this.draftHours()} horas.`,
        confirmLabel: 'Silenciar',
      },
      warn: {
        title: 'Advertir al miembro',
        message: `${pending.username} recibirá un aviso de ${this.draftPoints()} punto(s) con el motivo indicado.`,
        confirmLabel: 'Advertir',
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
      this.toast.error('No se pudo aplicar la sanción.');
    };
    if (pending.type === 'ban') {
      this.api.banUser(pending.username, reason || 'Sin motivo indicado', this.draftBanSeconds())
        .subscribe({ next: onDone, error: onError });
    } else if (pending.type === 'mute') {
      this.api.muteUser(pending.username, this.draftHours(), reason || 'Sin motivo indicado')
        .subscribe({ next: onDone, error: onError });
    } else {
      this.api.warnUser(pending.username, reason, this.draftPoints()).subscribe({
        next: () => {
          onDone();
          this.toast.info('Aviso registrado y notificado a ' + pending.username + '.');
        },
        error: onError,
      });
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
    const select = event.target as HTMLSelectElement;
    const role = select.value as MemberCard['role'];
    if (role === member.role) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: 'Cambiar rol',
      message: `¿Convertir a ${member.username} en ${role.toLowerCase()}? Se aplicará en su próximo inicio de sesión.`,
      confirmLabel: 'Cambiar',
      danger: role === 'MEMBER',
    });
    if (!confirmed) {
      // The select already shows the new value: put the real role back.
      select.value = member.role;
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
