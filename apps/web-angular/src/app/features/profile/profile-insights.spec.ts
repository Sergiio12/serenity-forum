import { MemberProfile } from '../../core/models/api.models';
import { figuresOf, journeyOf } from './profile-insights';

function profileWith(partial: Partial<MemberProfile> = {}): MemberProfile {
  return {
    member: {
      username: 'nube_tinta', role: 'MEMBER', title: 'Miembro nuevo', trophyPoints: 10, postCount: 14,
      likesReceived: 7, staff: false, online: false, createdAt: '2026-09-01T10:00:00Z', banned: false,
      mutedUntil: null, lastSeenAt: null,
    },
    bio: null, location: null, trophies: [], recentThreads: [], recentPosts: [], followersCount: 0,
    followingCount: 0, viewerFollows: false, viewerIgnores: false, birthdayToday: false, birthDate: null,
    birthday: null, coverStyle: 'AURORA', viewerCanIgnore: true, viewerCanReport: true, warningPoints: null,
    gender: null, age: null, status: null, followsYou: false, lastSection: null, signature: null, threadCount: 0,
    ...partial,
  } as MemberProfile;
}

describe('profile-insights', () => {
  it('journeyOf ordena del paso más reciente al alta, con un solo hilo y un solo mensaje (los últimos)', () => {
    const steps = journeyOf(profileWith({
      trophies: [
        { code: 'first-post', title: 'Primer mensaje', points: 5, awardedAt: '2026-09-02T09:00:00Z' },
        { code: 'first-like', title: 'Primer me gusta', points: 5, awardedAt: '2026-09-10T09:00:00Z' },
      ],
      recentThreads: [
        { id: 3, publicKey: 'k3', title: 'Viejo', categorySlug: 'a', categoryName: 'A', replyCount: 0,
          createdAt: '2026-09-03T09:00:00Z' },
        { id: 4, publicKey: 'k4', title: 'Nuevo', categorySlug: 'a', categoryName: 'A', replyCount: 0,
          createdAt: '2026-09-20T09:00:00Z' },
      ],
      recentPosts: [
        { id: 9, threadId: 4, threadKey: null, threadTitle: 'Nuevo', excerpt: '…', createdAt: '2026-09-25T09:00:00Z' },
      ],
    }));

    expect(steps.map((step) => step.kind)).toEqual(['post', 'thread', 'trophy', 'trophy', 'joined']);
    expect(steps[0].link).toBe('4');
    expect(steps[1].title).toBe('Nuevo');
    expect(steps[1].link).toBe('k4');
    expect(steps[2].points).toBe(5);
    expect(steps[4].when).toBe('2026-09-01T10:00:00Z');
  });

  it('figuresOf calcula antigüedad, ritmo semanal y reacciones por mensaje, y calla lo que aún no se puede medir', () => {
    const now = new Date('2026-10-26T12:00:00Z');
    const figures = figuresOf(profileWith(), now);
    expect(figures.daysInCommunity).toBe(55);
    expect(figures.messagesPerWeek).toBe(1.8);
    expect(figures.reactionsPerMessage).toBe(0.5);

    const newcomer = figuresOf(profileWith({
      member: { ...profileWith().member, createdAt: '2026-10-24T12:00:00Z', postCount: 0, likesReceived: 0 },
    }), now);
    expect(newcomer.daysInCommunity).toBe(2);
    expect(newcomer.messagesPerWeek).toBeNull();
    expect(newcomer.reactionsPerMessage).toBeNull();
  });
});
