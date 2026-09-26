import { ReactionKind } from './models/api.models';

/** Icon and Spanish label of every reaction kind, in the order the forum shows them. */
export const REACTION_META: Record<ReactionKind, { icon: string; label: string }> = {
  LIKE: { icon: 'thumb-up', label: 'Me gusta' },
  LOVE: { icon: 'heart', label: 'Me encanta' },
  HAHA: { icon: 'laugh', label: 'Jaja' },
  WOW: { icon: 'wow', label: 'Guau' },
  SAD: { icon: 'sad', label: 'Triste' },
  ANGRY: { icon: 'angry', label: 'Enfadado' },
};

/** The kinds in display order. */
export const REACTION_KINDS: ReactionKind[] = ['LIKE', 'LOVE', 'HAHA', 'WOW', 'SAD', 'ANGRY'];

/** Icon shown for a reaction kind; unknown kinds fall back to the thumb. */
export function reactionIcon(type: string): string {
  return REACTION_META[type as ReactionKind]?.icon ?? 'thumb-up';
}

/** Visible label of a reaction kind; unknown kinds show their name. */
export function reactionLabel(type: string): string {
  return REACTION_META[type as ReactionKind]?.label ?? type;
}
