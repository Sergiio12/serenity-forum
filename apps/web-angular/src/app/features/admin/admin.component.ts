import { ChangeDetectionStrategy, Component, DOCUMENT, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import {
  Category,
  CategoryGroup,
  LogEntry,
  MemberCard,
  PermissionInfo,
  PermissionOverride,
  SiteConfig,
  SiteConfigChanges,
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
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { BAN_DURATIONS, actionLabel, actionTone, banDurationLabel } from '../../shared/moderation-actions';
import { ManagedTagsComponent } from './managed-tags.component';
import { SafetyTermsComponent } from './safety-terms.component';
import { DigestRunComponent } from './digest-run.component';
import { SearchReindexComponent } from './search-reindex.component';
import { WordFiltersComponent } from './word-filters.component';
import { AdminRecordsComponent } from './admin-records.component';
import { AdminSecurityComponent } from './admin-security.component';
import { PageTitleStrategy } from '../../core/i18n/page-title.strategy';
import { I18nService, tk } from '../../core/i18n/i18n.service';
import { problemMessage } from '../../core/problem-detail';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { StableImeSubmitDirective } from '../../shared/keyboard/stable-ime-submit.directive';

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
export type AdminSection = 'members' | 'structure' | 'site';

const NOTHING_FAILED: Readonly<Record<AdminSection, boolean>> = {
  members: false, structure: false, site: false,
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
  imports: [BusyDirective, StableImeSubmitDirective, FormsModule, RouterLink, AvatarComponent, BreadcrumbsComponent, RankBadgeComponent, MemberHoverDirective,
    AppIconComponent, RelativeTimePipe, FocusOnShowDirective, ReturnFocusDirective, SafetyTermsComponent, DigestRunComponent,
    SearchReindexComponent, WordFiltersComponent, ManagedTagsComponent, AdminRecordsComponent, AdminSecurityComponent, LoadErrorComponent, TPipe],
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
  /** Member whose mailbox the console is about to move (ADR 0046), with the new address and why. */
  readonly emailDraft = signal<string | null>(null);
  readonly emailDraftAddress = signal('');
  readonly emailDraftReason = signal('');
  readonly sendingEmailLink = signal(false);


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

  /**
   * Persists the board configuration draft. The access-mode form (`scope`
   * «access») sends only what it edits, so the texts it never showed cannot be
   * overwritten even if the draft were stale (S-49, server-side patch rule).
   */
  async saveSiteConfig(scope: 'all' | 'access' = 'all'): Promise<void> {
    if (!this.siteConfig()) {
      // The draft is empty until the current values arrive: saving it would blank the board (S-49).
      this.toast.error(this.i18n.t('No se pudo cargar la configuración del foro.'));
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Guardar configuración'),
      message: this.i18n.t('Los cambios se aplican al instante para toda la comunidad.'),
      confirmLabel: this.i18n.t('Guardar'),
    });
    if (!confirmed) {
      return;
    }
    this.savingSite.set(true);
    const changes: SiteConfigChanges = {
      siteName: this.siteName().trim(),
      registrationOpen: this.siteRegistrationOpen(),
      accessMode: this.siteAccessMode(),
    };
    if (scope === 'all') {
      // Empty strings clear on purpose; the server keeps whatever is omitted.
      changes.tagline = this.siteTagline().trim();
      changes.rulesText = this.siteRules().trim();
      changes.contactEmail = this.siteContactEmail().trim();
    }
    this.api.updateSite(changes).subscribe({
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

  /** Opens the panel that sends a member the link to a new mailbox (ADR 0046). */
  startEmailChange(username: string): void {
    this.draft.set(null);
    this.emailDraft.set(username);
    this.emailDraftAddress.set('');
    this.emailDraftReason.set('');
  }

  cancelEmailChange(): void {
    this.emailDraft.set(null);
  }

  /**
   * The link goes to the new address; the account keeps the old one until
   * it is opened. The check the software cannot make —that whoever asked is
   * the owner— happened before this click, and the reason records it.
   */
  sendEmailLink(): void {
    const username = this.emailDraft();
    const address = this.emailDraftAddress().trim();
    if (!username || !address || this.sendingEmailLink()) {
      return;
    }
    this.sendingEmailLink.set(true);
    this.api.staffChangeEmail(username, address, this.emailDraftReason().trim()).subscribe({
      next: () => {
        this.sendingEmailLink.set(false);
        this.emailDraft.set(null);
        this.toast.success(this.i18n.t('Enlace enviado a la nueva dirección de {name}; su cuenta no cambia hasta que lo abra.', { name: username }));
      },
      error: (error) => {
        this.sendingEmailLink.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo enviar el enlace de cambio de correo.')));
      },
    });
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
