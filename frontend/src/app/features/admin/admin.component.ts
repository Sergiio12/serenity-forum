import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { ForumApi } from '../../core/forum-api.service';
import { ToastService } from '../../core/toast.service';
import {
  AuditEntry,
  Category,
  CategoryGroup,
  InviteCode,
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

/** Pending sanction being composed for a member. */
interface SanctionDraft {
  username: string;
  type: 'ban' | 'mute';
}

/**
 * Administrator area: member management (sanctions and roles) and board structure.
 */
@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [FormsModule, RouterLink, AvatarComponent, BreadcrumbsComponent, RankBadgeComponent, MemberHoverDirective,
    AppIconComponent, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
})
export class AdminComponent {
  private readonly api = inject(ForumApi);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  readonly auth = inject(AuthStore);

  readonly permissionDialog = signal<{ username: string; effective: string[]; overrides: PermissionOverride[] } | null>(null);
  readonly permissionCatalog = signal<PermissionInfo[]>([]);
  readonly permissionDraft = signal<Record<string, boolean>>({});
  readonly savingPermissions = signal(false);

  readonly tabs = [
    { id: 'users', label: 'Miembros' },
    { id: 'forums', label: 'Estructura del foro' },
    { id: 'security', label: 'Acceso y seguridad' },
    { id: 'settings', label: 'Configuración' },
  ] as const;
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
        this.toast.info('Invitación retirada.');
        void this.loadSecurity();
      },
      error: () => this.toast.error('No se pudo retirar la invitación.'),
    });
  }

  /** The human state of an invite code for the table. */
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
        this.toast.info('Cuenta de ' + member.username + ' eliminada.');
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
        this.toast.info('Permisos actualizados para ' + dialog.username + '.');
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
    const onDone = () => {
      this.saving.set(false);
      this.toast.info(pending.type === 'ban'
        ? `${pending.username} suspendido.`
        : `${pending.username} silenciado ${this.draftHours()} h.`);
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
        this.toast.info(`Sanción levantada a ${username}.`);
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
        this.toast.info(`Rol de ${member.username} actualizado a ${role}.`);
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
    this.api.categories().subscribe((tree) => this.groups.set(tree));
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
        this.toast.info('Foro actualizado.');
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
        this.toast.info(`Foro «${name}» creado.`);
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
        this.toast.info(`Categoría «${name}» creada.`);
        this.newCategoryName.set('');
        this.newCategoryDescription.set('');
        void this.loadGroups();
      },
      error: () => this.toast.error('No se pudo crear la categoría.'),
    });
  }
}