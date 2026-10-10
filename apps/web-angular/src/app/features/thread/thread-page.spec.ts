import { MemberCard, Page, Post, ThreadDetail } from '../../core/models/api.models';
import {
  lastPageOf, medalsOf, pageFromQuery, pagesFor, postRefFromFragment, reactionCountOf, withPostReplaced, withQuote,
  withReaction, withReplyAppended, withoutPost,
} from './thread-page';

const AUTHOR: MemberCard = {
  username: 'nube_tinta', role: 'MEMBER', title: 'Voz amable', trophyPoints: 12, postCount: 34, likesReceived: 5,
  staff: false, online: false, createdAt: '2026-01-01T00:00:00Z', banned: false,
};

function post(id: number, content: string, extra: Partial<Post> = {}): Post {
  return {
    id, content, createdAt: '2026-09-01T10:00:00Z', author: AUTHOR, authorSignature: null, reactionScore: 0,
    myReaction: null, reactions: [], pinned: false, editCount: 0, editReason: null, ignoredByViewer: false, ...extra,
  };
}

function detail(items: Post[], size = 2, totalElements = items.length): ThreadDetail {
  const posts: Page<Post> = { items, page: 0, size, totalElements, totalPages: pagesFor(totalElements, size) };
  return {
    id: 7, title: 'Cómo gestiono la ansiedad antes de dormir', sticky: false, locked: false, viewCount: 40,
    replyCount: totalElements - 1, createdAt: '2026-09-01T09:00:00Z', author: AUTHOR, categorySlug: 'apoyo',
    categoryName: 'Apoyo mutuo', watching: false, deleted: false, poll: null, bookmarked: false,
    bestAnswerPostId: null, prefix: null, tags: [], posts,
  };
}

describe('thread-page — la aritmética de la página del hilo', () => {
  it('cuenta páginas sin bajar nunca de una ni dividir por cero', () => {
    expect(pagesFor(0, 15)).toBe(1);
    expect(pagesFor(15, 15)).toBe(1);
    expect(pagesFor(16, 15)).toBe(2);
    expect(pagesFor(3, 0)).toBe(3);
    expect(lastPageOf(detail([post(1, 'a'), post(2, 'b'), post(3, 'c')]))).toBe(1);
  });

  it('añade la respuesta a la página cargada y hace crecer los totales sin tocar el original', () => {
    const before = detail([post(1, 'a'), post(2, 'b')]);
    const after = withReplyAppended(before, post(3, 'c'));

    expect(after.posts.items.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(after.posts.totalElements).toBe(3);
    expect(after.posts.totalPages).toBe(2);
    expect(before.posts.items).toHaveLength(2);
    expect(before.posts.totalElements).toBe(2);
  });

  it('quita el mensaje borrado de la página, de los totales, del contador y de la mejor respuesta', () => {
    const before = { ...detail([post(1, 'a'), post(2, 'b'), post(3, 'c')], 3), bestAnswerPostId: 2 };
    const after = withoutPost(before, post(2, 'b'));

    expect(after.posts.items.map((item) => item.id)).toEqual([1, 3]);
    expect(after.posts.totalElements).toBe(2);
    expect(after.replyCount).toBe(1);
    expect(after.bestAnswerPostId).toBeNull();

    // A quarantined message never counted as a reply, so the counter stays.
    const held = withoutPost(before, post(3, 'c', { quarantined: true }));
    expect(held.replyCount).toBe(2);
    expect(held.bestAnswerPostId).toBe(2);
  });

  it('sustituye un mensaje por su copia fresca y deja los demás', () => {
    const before = detail([post(1, 'a'), post(2, 'b')]);
    const after = withPostReplaced(before, post(2, 'b editada', { editCount: 1 }));
    expect(after.posts.items[1].content).toBe('b editada');
    expect(after.posts.items[0]).toBe(before.posts.items[0]);
  });

  it('calcula la reacción optimista: dar, cambiar y quitar mueven chips y puntuación', () => {
    const plain = post(1, 'a', { reactions: [{ type: 'LIKE', count: 2 }] });

    const liked = withReaction(plain, 'LIKE');
    expect(liked.myReaction).toBe('LIKE');
    expect(reactionCountOf(liked, 'LIKE')).toBe(3);
    expect(liked.reactionScore).toBe(1);

    const switched = withReaction(liked, 'LOVE');
    expect(switched.myReaction).toBe('LOVE');
    expect(reactionCountOf(switched, 'LIKE')).toBe(2);
    expect(reactionCountOf(switched, 'LOVE')).toBe(1);
    expect(switched.reactionScore).toBe(1);
    expect(switched.reactions.map((entry) => entry.type)).toEqual(['LIKE', 'LOVE']);

    const removed = withReaction(switched, 'LOVE');
    expect(removed.myReaction).toBeNull();
    expect(reactionCountOf(removed, 'LOVE')).toBe(0);
    expect(removed.reactions.map((entry) => entry.type)).toEqual(['LIKE']);
    expect(removed.reactionScore).toBe(0);
    expect(plain.reactions[0].count).toBe(2);
  });

  it('cita sin anidar: las líneas ya citadas no viajan y el texto previo se conserva', () => {
    const quoted = post(4, '> @otra escribió:\n> algo antiguo\n\nLo que yo digo.\n\n\n\nY más.');
    expect(withQuote('', quoted)).toBe('> @nube_tinta escribió:\n> Lo que yo digo.\n> \n> Y más.\n\n');
    expect(withQuote('Mi borrador  ', quoted).startsWith('Mi borrador\n\n> @nube_tinta escribió:')).toBe(true);
    expect(withQuote('', post(5, '> solo cita'))).toBe('> @nube_tinta escribió:\n> …\n\n');
  });

  it('reparte medallas por tramos de trofeos', () => {
    expect(medalsOf(4)).toEqual([]);
    expect(medalsOf(5)).toEqual(['bronze']);
    expect(medalsOf(25)).toEqual(['bronze', 'silver']);
    expect(medalsOf(100)).toEqual(['bronze', 'silver', 'gold']);
  });

  it('lee `?page=N` solo cuando es un entero no negativo; lo demás no nombra página', () => {
    expect(pageFromQuery(null)).toBeNull();
    expect(pageFromQuery('')).toBeNull();
    expect(pageFromQuery('2')).toBe(2);
    expect(pageFromQuery('0')).toBe(0);
    expect(pageFromQuery('-1')).toBeNull();
    expect(pageFromQuery('1.5')).toBeNull();
    expect(pageFromQuery('dos')).toBeNull();
  });

  it('saca la clave del mensaje de un ancla `post-<clave>` y pasa de las demás', () => {
    expect(postRefFromFragment('post-8f3a')).toBe('8f3a');
    expect(postRefFromFragment('post-')).toBeNull();
    expect(postRefFromFragment('')).toBeNull();
    expect(postRefFromFragment('encuesta')).toBeNull();
  });
});
