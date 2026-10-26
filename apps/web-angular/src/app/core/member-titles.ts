import { tk } from './i18n/i18n.service';

/**
 * One step of the member ladder: the title the API hands out once the member
 * holds `points` trophy points, the glyph and the plate colour the SPA
 * paints it with.
 */
export interface MemberTitleStep {
  /** Title exactly as the API writes it (`MemberTitle.displayName`). */
  title: string;
  /** Trophy points that unlock the step. */
  points: number;
  /** Language-free name of the step, as `GET /api/members?rank=` accepts it (`MemberTitle.slug`). */
  slug: string;
  /** Label key for the interface (the API title is the Spanish source text). */
  label: string;
  /** Icon of the plate (`app-icon` name). */
  icon: string;
  /** CSS modifier of the plate. */
  css: string;
}

/**
 * Mirror of `com.serenity.forum.trophy.MemberTitle` (same order, points and
 * titles; a spec checks the two never drift). The SPA uses it to translate
 * the plate, pick its glyph and tell how far the next step is.
 */
export const MEMBER_TITLES: readonly MemberTitleStep[] = [
  { title: 'Nuevo miembro', points: 0, slug: 'new', label: tk('Nuevo miembro'), icon: 'leaf', css: 'rank--new' },
  { title: 'Miembro activo', points: 15, slug: 'active', label: tk('Miembro activo'), icon: 'message', css: 'rank--active' },
  { title: 'Miembro conocido', points: 45, slug: 'known', label: tk('Miembro conocido'), icon: 'users', css: 'rank--known' },
  { title: 'Veterano del foro', points: 90, slug: 'veteran', label: tk('Veterano del foro'), icon: 'medal', css: 'rank--veteran' },
  { title: 'Experto del foro', points: 150, slug: 'expert', label: tk('Experto del foro'), icon: 'star', css: 'rank--expert' },
  { title: 'Leyenda del foro', points: 250, slug: 'legend', label: tk('Leyenda del foro'), icon: 'crown', css: 'rank--legend' },
];

/**
 * The step of a title as the API writes it. A title the ladder does not know
 * (a future step, a custom one) keeps its own text and borrows the look of the
 * first step rather than breaking the plate.
 */
export function titleStep(title: string | null | undefined): MemberTitleStep {
  const known = MEMBER_TITLES.find((step) => step.title === title);
  if (known) {
    return known;
  }
  const text = title && title.trim() ? title : MEMBER_TITLES[0].title;
  return { ...MEMBER_TITLES[0], title: text, label: text };
}

/** Where a member stands on the ladder and what the next step costs. */
export interface LadderProgress {
  current: MemberTitleStep;
  /** Null at the top of the ladder. */
  next: MemberTitleStep | null;
  /** Points still missing for `next` (0 at the top). */
  remaining: number;
  /** 0–100 share of the stretch between `current` and `next` already walked (100 at the top). */
  percent: number;
}

/** Resolves the ladder position from trophy points, exactly as the API does. */
export function ladderProgress(points: number): LadderProgress {
  const safe = Math.max(0, Math.floor(points || 0));
  let index = 0;
  MEMBER_TITLES.forEach((step, i) => {
    if (safe >= step.points) {
      index = i;
    }
  });
  const current = MEMBER_TITLES[index];
  const next = MEMBER_TITLES[index + 1] ?? null;
  if (next === null) {
    return { current, next, remaining: 0, percent: 100 };
  }
  const stretch = next.points - current.points;
  const walked = safe - current.points;
  return { current, next, remaining: next.points - safe, percent: Math.round((walked / stretch) * 100) };
}
