import { tk } from '../../core/i18n/i18n.service';
import { ModerationOverview } from '../../core/models/api.models';

export type BanTab = 'overview' | 'reports' | 'quarantine' | 'safety' | 'bans' | 'warnings' | 'appeals' | 'isolations' | 'log';

/**
 * Tabs of the console. Declared outside the class so tests can check every
 * icon against the icon set without instantiating the component.
 */
/**
 * Console tabs; `slug` is the value of `?pestana=` in the address bar and
 * `permission` the catalogue key the API asks for behind the tab (S-27):
 * a member who does not hold it is not shown the door (B-72).
 */
export const MODERATION_TABS = [
  { id: 'overview', slug: 'resumen', label: tk('Resumen'), icon: 'chart', group: tk('Panel'),
    permission: 'moderation.audit' },
  { id: 'reports', slug: 'denuncias', label: tk('Denuncias'), icon: 'flag', group: tk('Colas'),
    permission: 'moderation.reports' },
  { id: 'quarantine', slug: 'cuarentena', label: tk('Cuarentena'), icon: 'shield', group: tk('Colas'),
    permission: 'moderation.reports' },
  { id: 'safety', slug: 'senales', label: tk('Señales'), icon: 'heart', group: tk('Colas'),
    permission: 'moderation.safety' },
  { id: 'appeals', slug: 'apelaciones', label: tk('Apelaciones'), icon: 'reply', group: tk('Colas'),
    permission: 'moderation.bans' },
  { id: 'bans', slug: 'sanciones', label: tk('Sanciones'), icon: 'lock', group: tk('Miembros'),
    permission: 'moderation.bans' },
  { id: 'warnings', slug: 'avisos', label: tk('Avisos'), icon: 'warn', group: tk('Miembros'),
    permission: 'moderation.warnings' },
  { id: 'isolations', slug: 'aislamientos', label: tk('Aislamientos'), icon: 'users', group: tk('Miembros'),
    permission: 'moderation.isolation' },
  { id: 'log', slug: 'registro', label: tk('Registro||bitácora'), icon: 'list', group: tk('Historial'),
    permission: 'moderation.audit' },
] as const;

/** The tabs a member holding `permissions` may open, in console order; admins hold everything. */
export function visibleTabs(can: (key: string) => boolean): readonly (typeof MODERATION_TABS)[number][] {
  // When sanctions are available, their page already includes warnings: no duplicate tab.
  return MODERATION_TABS.filter((tab) => can(tab.permission) && (tab.id !== 'warnings' || !can('moderation.bans')));
}

/** Counter beside a console section; zero hides the badge. */
export function tabCount(tab: BanTab, snapshot: ModerationOverview | null, safetyOpen: number): number {
  switch (tab) {
    case 'reports': return snapshot?.openReports ?? 0;
    case 'quarantine': return snapshot?.quarantined ?? 0;
    case 'appeals': return snapshot?.openAppeals ?? 0;
    case 'bans': return snapshot?.activeBans ?? 0;
    case 'safety': return safetyOpen;
    default: return 0;
  }
}

/** Queues wait for a verdict: counts there ask for attention; sanctions do not. */
export function isQueue(tab: BanTab): boolean {
  return tab === 'reports' || tab === 'quarantine' || tab === 'appeals' || tab === 'safety';
}

/** Reveal the current console section without scrolling the page itself. */
export function revealCurrentSection(navigation: HTMLElement | null): void {
  if (!navigation || navigation.scrollWidth <= navigation.clientWidth) {
    return;
  }
  const current = navigation.querySelector<HTMLElement>('[aria-current="page"]');
  if (!current) {
    return;
  }
  const outer = navigation.getBoundingClientRect();
  const item = current.getBoundingClientRect();
  if (item.left < outer.left) {
    navigation.scrollLeft += item.left - outer.left - 8;
  } else if (item.right > outer.right) {
    navigation.scrollLeft += item.right - outer.right + 8;
  }
}
