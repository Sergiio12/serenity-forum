import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { ForumApi } from '../../core/forum-api.service';
import { ToastService } from '../../core/toast.service';
import { Category, CategoryGroup, MemberCard } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';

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
  imports: [FormsModule, RouterLink, AvatarComponent, BreadcrumbsComponent, RankBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
})
export class AdminComponent {
  private readonly api = inject(ForumApi);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  readonly auth = inject(AuthStore);

  readonly tabs = [
    { id: 'users', label: 'Miembros' },
    { id: 'forums', label: 'Estructura del foro' },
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

  constructor() {
    void this.searchMembers();
    void this.loadGroups();
  }

  selectTab(tab: (typeof this.tabs)[number]['id']): void {
    this.activeTab.set(tab);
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

  async applySanction(): Promise<void> {
    const pending = this.draft();
    if (!pending) {
      return;
    }
    this.saving.set(true);
    const request = pending.type === 'ban'
      ? this.api.banUser(pending.username, this.draftReason().trim() || 'Sin motivo indicado')
      : this.api.muteUser(pending.username, this.draftHours(), this.draftReason().trim() || 'Sin motivo indicado');
    request.subscribe({
      next: () => {
        this.toast.info(pending.type === 'ban'
          ? `${pending.username} suspendido.`
          : `${pending.username} silenciado ${this.draftHours()} h.`);
        this.saving.set(false);
        this.cancelSanction();
        void this.searchMembers();
      },
      error: () => {
        this.toast.error('No se pudo aplicar la sanción.');
        this.saving.set(false);
      },
    });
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
