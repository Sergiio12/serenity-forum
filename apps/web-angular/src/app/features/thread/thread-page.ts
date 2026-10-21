import { Post, ReactionCount, ReactionKind, ThreadDetail } from '../../core/models/api.models';

/**
 * The arithmetic of the thread page, kept apart from the component so it can
 * be read and tested without a DOM: how a loaded page changes when a reply
 * arrives, a message leaves or one is replaced, what a reaction does to the
 * chips before the server answers, and how a quote is built. Every function
 * returns a new object and leaves its input alone.
 */

/** Pages a total of elements spans at this page size, never fewer than one. */
export function pagesFor(totalElements: number, size: number): number {
  return Math.max(1, Math.ceil(totalElements / Math.max(1, size)));
}

/** Index of the last page of the thread (0 when it has none). */
export function lastPageOf(thread: ThreadDetail): number {
  return Math.max(0, thread.posts.totalPages - 1);
}

/** The thread with a reply appended to the loaded page and the totals grown. */
export function withReplyAppended(thread: ThreadDetail, created: Post): ThreadDetail {
  const totalElements = thread.posts.totalElements + 1;
  return {
    ...thread,
    posts: {
      ...thread.posts,
      items: [...thread.posts.items, created],
      totalElements,
      totalPages: pagesFor(totalElements, thread.posts.size),
    },
  };
}

/**
 * The thread without a deleted message: out of the page, out of the totals,
 * out of the reply count (a quarantined message never counted) and no longer
 * the solution if it was.
 */
export function withoutPost(thread: ThreadDetail, removed: Post): ThreadDetail {
  const items = thread.posts.items.filter((post) => post.id !== removed.id);
  const totalElements = Math.max(0, thread.posts.totalElements - 1);
  return {
    ...thread,
    replyCount: removed.quarantined ? thread.replyCount : Math.max(0, thread.replyCount - 1),
    bestAnswerPostId: thread.bestAnswerPostId === removed.id ? null : thread.bestAnswerPostId,
    posts: { ...thread.posts, items, totalElements, totalPages: pagesFor(totalElements, thread.posts.size) },
  };
}

/** The thread with one message swapped for a fresher copy of itself. */
export function withPostReplaced(thread: ThreadDetail, updated: Post): ThreadDetail {
  return {
    ...thread,
    posts: {
      ...thread.posts,
      items: thread.posts.items.map((post) => (post.id === updated.id ? updated : post)),
    },
  };
}

/** Count of one reaction kind inside a post (0 when absent). */
export function reactionCountOf(post: Post, type: ReactionKind): number {
  return post.reactions.find((entry) => entry.type === type)?.count ?? 0;
}

/**
 * The message as it will look once the server has registered the reaction:
 * pressing the kind already given removes it, another kind replaces it, and
 * the chips and the score move accordingly. The server answer replaces this
 * guess; a failure restores the original.
 */
export function withReaction(post: Post, type: ReactionKind): Post {
  const hadMine = post.myReaction !== null;
  const mine = hadMine && post.myReaction === type ? null : type;

  let reactions: ReactionCount[] = post.reactions.map((entry) => ({ ...entry }));
  if (hadMine) {
    const oldType = post.myReaction as ReactionKind;
    reactions = reactions.map((entry) =>
      entry.type === oldType ? { ...entry, count: Math.max(0, entry.count - 1) } : entry);
  }
  if (mine !== null) {
    const existing = reactions.find((entry) => entry.type === mine);
    reactions = existing
      ? reactions.map((entry) => (entry.type === mine ? { ...entry, count: entry.count + 1 } : entry))
      : [...reactions, { type: mine, count: 1 } as ReactionCount];
  }
  const delta = mine === null ? -1 : hadMine ? 0 : 1;
  return {
    ...post,
    myReaction: mine,
    reactions: reactions.filter((entry) => entry.count > 0).sort((a, b) => b.count - a.count),
    reactionScore: post.reactionScore + delta,
  };
}

/**
 * The composer text after quoting a message. Like the classic forums, a
 * quote of a quote is dropped: the lines the other member was already
 * quoting (and their «escribió:» header) do not travel again, so a long
 * exchange does not nest into a staircase.
 */
export function withQuote(existing: string, post: Post): string {
  const own = post.content.split('\n').filter((line) => !/^>/.test(line));
  const trimmed = own.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const quoted = (trimmed || '…').split('\n').map((line) => '> ' + line).join('\n');
  const block = '> @' + post.author.username + ' escribió:\n' + quoted + '\n\n';
  const before = existing.trimEnd();
  return before ? before + '\n\n' + block : block;
}

/**
 * Trophy medal tiers under the avatar (XF-style): bronze from 5 points,
 * silver from 25 and gold from 100.
 */
export function medalsOf(points: number): string[] {
  const medals: string[] = [];
  if (points >= 5) {
    medals.push('bronze');
  }
  if (points >= 25) {
    medals.push('silver');
  }
  if (points >= 100) {
    medals.push('gold');
  }
  return medals;
}

/** The page a `?page=N` parameter asks for: a non-negative integer, or null when absent or malformed. */
export function pageFromQuery(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') {
    return null;
  }
  const page = Number(raw);
  return Number.isInteger(page) && page >= 0 ? page : null;
}

/** The message key inside a `post-<key>` anchor, or null for any other fragment. */
export function postRefFromFragment(fragment: string): string | null {
  return fragment.startsWith('post-') && fragment.length > 'post-'.length ? fragment.slice('post-'.length) : null;
}
