import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';


import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { TagService } from '../../core/tag.service';
import {
  BirthdayEntry,
  CategoryGroup,
  MemberCard,
  SiteStats,
  Tag,
  ThreadListItem,
} from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';

/** Flat icon per board, shown in the square chips of the index. */
const BOARD_ICONS: Record<string, string> = {
  news: 'megaphone',
  changes: 'gear',
  ansiedad: 'heart',
  animo: 'heart',
  autoestima: 'heart',
  habitos: 'heart',
  desahogo: 'heart',
  relaciones: 'heart',
  estudios: 'book',
  presentaciones: 'users',
  'off-topic': 'message',
  juegos: 'message',
  creatividad: 'message',
  guias: 'book',
  sugerencias: 'star',
  normas: 'shield',
};

/** Section navigation shown in the left sidebar of the index. */
const SIDE_SECTIONS = [
  { label: 'Inicio', icon: 'home', path: '/', exact: true },
  { label: 'Novedades', icon: 'clock', path: '/novedades', exact: false },
  { label: 'Miembros', icon: 'users', path: '/miembros', exact: false },
  { label: 'Conectados', icon: 'clock', path: '/conectados', exact: false },
  { label: 'Etiquetas', icon: 'tag', path: '/etiquetas', exact: false },
  { label: 'Clasificación', icon: 'medal', path: '/clasificacion', exact: false },
  { label: 'Trofeos', icon: 'trophy', path: '/trofeos', exact: false },
  { label: 'Ayuda', icon: 'heart', path: '/ayuda', exact: false },
];

/**
 * Forum index in the style of the CubeCraft board: section sidebar, header
 * panel with search and tabs, vivid blue category panels and a widget rail
 * (talk promo, team online, crisis resources and community stats).
 */
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [AppIconComponent, RouterLink, RouterLinkActive, AvatarComponent, RelativeTimePipe, MemberHoverDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  private readonly api = inject(ForumApi);
  private readonly router = inject(Router);
  readonly auth = inject(AuthStore);

  private readonly tagService = inject(TagService);

  readonly groups = signal<CategoryGroup[]>([]);
  readonly stats = signal<SiteStats | null>(null);
  readonly online = signal<MemberCard[]>([]);
  readonly trending = signal<ThreadListItem[]>([]);
  readonly tagCloud = signal<Tag[]>([]);
  readonly birthdays = signal<BirthdayEntry[]>([]);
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
    this.api.trending().subscribe((threads) => this.trending.set(threads));
    this.tagService.cloud(14).subscribe((tags) => this.tagCloud.set(tags));
    this.api.birthdays(7).subscribe((entries) => this.birthdays.set(entries));
  }

  /** Glyph of a board, with a calm speech-bubble fallback. */
  iconOf(slug: string): string {
    return BOARD_ICONS[slug] ?? 'heart';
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
