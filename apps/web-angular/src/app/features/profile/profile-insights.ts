/**
 * What the «Información» tab derives from a profile the page already holds:
 * the member's journey (joined, trophies, latest activity, newest first) and
 * a handful of honest figures (tenure, pace, reactions per message). Pure
 * functions over the DTO, no requests: the tab costs nothing extra.
 */

import { MemberProfile } from '../../core/models/api.models';

export type JourneyKind = 'joined' | 'trophy' | 'thread' | 'post';

export interface JourneyStep {
  kind: JourneyKind;
  /** ISO instant the step happened. */
  when: string;
  /** Trophy title, thread title or null for the join step. */
  title: string | null;
  /** Trophy points, or null. */
  points: number | null;
  /** Thread link target (public key or id), or null. */
  link: string | null;
}

export interface ProfileFigures {
  /** Whole days since the member joined (0 on the day of joining). */
  daysInCommunity: number;
  /** Messages per week over the tenure; null before the first week is over. */
  messagesPerWeek: number | null;
  /** Reactions received per message; null without messages. */
  reactionsPerMessage: number | null;
}

const DAY_MS = 86_400_000;

/** The member's journey, newest step first. The join is always the last (oldest) one. */
export function journeyOf(profile: MemberProfile): JourneyStep[] {
  const steps: JourneyStep[] = [
    { kind: 'joined', when: profile.member.createdAt, title: null, points: null, link: null },
    ...profile.trophies.map((trophy) => ({
      kind: 'trophy' as const, when: trophy.awardedAt, title: trophy.title, points: trophy.points, link: null,
    })),
  ];
  const latestThread = newest(profile.recentThreads.map((thread) => thread.createdAt));
  if (latestThread) {
    const thread = profile.recentThreads.find((candidate) => candidate.createdAt === latestThread)!;
    steps.push({ kind: 'thread', when: thread.createdAt, title: thread.title, points: null,
      link: thread.publicKey || String(thread.id) });
  }
  const latestPost = newest(profile.recentPosts.map((post) => post.createdAt));
  if (latestPost) {
    const post = profile.recentPosts.find((candidate) => candidate.createdAt === latestPost)!;
    steps.push({ kind: 'post', when: post.createdAt, title: post.threadTitle, points: null,
      link: post.threadKey || String(post.threadId) });
  }
  return steps.sort((left, right) => time(right.when) - time(left.when));
}

/** Tenure and pace figures; `now` is injectable for the tests. */
export function figuresOf(profile: MemberProfile, now: Date = new Date()): ProfileFigures {
  const days = Math.max(0, Math.floor((now.getTime() - time(profile.member.createdAt)) / DAY_MS));
  const weeks = days / 7;
  const messages = profile.member.postCount;
  return {
    daysInCommunity: days,
    messagesPerWeek: weeks >= 1 ? round1(messages / weeks) : null,
    reactionsPerMessage: messages > 0 ? round1(profile.member.likesReceived / messages) : null,
  };
}

function newest(instants: string[]): string | null {
  return instants.reduce<string | null>((best, candidate) =>
    best === null || time(candidate) > time(best) ? candidate : best, null);
}

function time(iso: string): number {
  return new Date(iso).getTime();
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
