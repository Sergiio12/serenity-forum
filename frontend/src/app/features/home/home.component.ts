import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';


import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { CategoryGroup, MemberCard, SiteStats } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';

/** Friendly glyph per board, shown in the round icon chips of the index. */
const BOARD_ICONS: Record<string, string> = {
  news: '📢',
  changes: '🛠️',
  ansiedad: '🌫️',
  animo: '🌤️',
  autoestima: '🪞',
  habitos: '🌙',
  desahogo: '🌧️',
  relaciones: '🤝',
  estudios: '📚',
  presentaciones: '👋',
  'off-topic': '🎧',
  juegos: '🎲',
  creatividad: '🎨',
  guias: '📖',
  sugerencias: '💡',
  normas: '🛡️',
};

/** Section navigation shown in the left sidebar of the index. */
const SIDE_SECTIONS = [
  { label: 'Inicio', icon: '🏠', path: '/', exact: true },
  { label: 'Novedades', icon: '⚡', path: '/novedades', exact: false },
  { label: 'Miembros', icon: '👥', path: '/miembros', exact: false },
  { label: 'Clasificación', icon: '🥇', path: '/clasificacion', exact: false },
  { label: 'Trofeos', icon: '🏆', path: '/trofeos', exact: false },
  { label: 'Ayuda', icon: '🧭', path: '/ayuda', exact: false },
];

/**
 * Forum index in the style of the CubeCraft board: section sidebar, header
 * panel with search and tabs, vivid blue category panels and a widget rail
 * (talk promo, team online, crisis resources and community stats).
 */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, AvatarComponent, RelativeTimePipe, MemberHoverDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  private readonly api = inject(ForumApi);
  private readonly router = inject(Router);
  readonly auth = inject(AuthStore);

  readonly groups = signal<CategoryGroup[]>([]);
  readonly stats = signal<SiteStats | null>(null);
  readonly online = signal<MemberCard[]>([]);
  readonly loading = signal(true);
  readonly collapsed = signal<Record<string, boolean>>({});

  readonly sideSections = SIDE_SECTIONS;

  constructor() {
    this.api.categories().subscribe((groups) => {
      this.groups.set(groups);
      this.loading.set(false);
    });
    this.api.stats().subscribe((stats) => this.stats.set(stats));
    this.api.membersOnline().subscribe((members) => this.online.set(members));
  }

  /** Glyph of a board, with a calm speech-bubble fallback. */
  iconOf(slug: string): string {
    return BOARD_ICONS[slug] ?? '💬';
  }

  /** Folds or unfolds a category panel. */
  toggleGroup(slug: string): void {
    this.collapsed.update((state) => ({ ...state, [slug]: !state[slug] }));
  }

  /** The moderation team currently connected. */
  teamOnline(): MemberCard[] {
    return this.online().filter((member) => member.staff);
  }

  /** Members online excluding the team. */
  membersOnlineOnly(): MemberCard[] {
    return this.online().filter((member) => !member.staff);
  }

  /** Jumps to the global search results page. */
  submitSearch(query: string): void {
    const term = query.trim();
    if (term.length >= 2) {
      void this.router.navigate(['/busqueda'], { queryParams: { q: term } });
    }
  }
}
