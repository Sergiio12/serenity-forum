import { tk } from './i18n/i18n.service';
import { ReactionKind } from './models/api.models';

/**
 * Icon and label of every reaction kind, in the order the forum shows them. The
 * label is the Spanish dictionary key: templates render it through the `t` pipe.
 */
export const REACTION_META: Record<ReactionKind, { icon: string; label: string }> = {
  LIKE: { icon: 'thumb-up', label: tk('Me gusta') },
  LOVE: { icon: 'heart', label: tk('Me encanta') },
  HAHA: { icon: 'laugh', label: tk('Jaja') },
  WOW: { icon: 'wow', label: tk('Guau') },
  SAD: { icon: 'sad', label: tk('Triste') },
  ANGRY: { icon: 'angry', label: tk('Enfadado') },
};

/** The kinds in display order. */
export const REACTION_KINDS: ReactionKind[] = ['LIKE', 'LOVE', 'HAHA', 'WOW', 'SAD', 'ANGRY'];

/** Icon shown for a reaction kind; unknown kinds fall back to the thumb. */
export function reactionIcon(type: string): string {
  return REACTION_META[type as ReactionKind]?.icon ?? 'thumb-up';
}

/** Dictionary key of a reaction kind's label (translate with `t`); unknown kinds show their name. */
export function reactionLabel(type: string): string {
  return REACTION_META[type as ReactionKind]?.label ?? type;
}
