/**
 * Contract of the personal data export (`GET /api/members/me/export`).
 * Re-exported from `api.models.ts`.
 */
import type { UserSettings } from './api.models';

// ---- Data export ----

/** A capped section of the export; `truncated` when more rows existed than fit. */
export interface MemberExportSection<T> {
  items: T[];
  count: number;
  truncated: boolean;
}

/** Answer of `GET /api/members/me/export` (`format` names the edition of its shape). */
export interface MemberExport {
  exportedAt: string;
  format: string;
  profile: { username: string; email: string; role: string; memberSince: string } & Record<string, unknown>;
  settings: UserSettings;
  threads: MemberExportSection<unknown>;
  posts: MemberExportSection<unknown>;
  wallPosts: MemberExportSection<unknown>;
  wallComments: MemberExportSection<unknown>;
  privateMessages: MemberExportSection<unknown>;
  moodEntries: MemberExportSection<unknown>;
  bookmarks: MemberExportSection<unknown>;
  following: MemberExportSection<string>;
  /** Edición 2: lo que la persona siguió, ignoró, votó, reaccionó, apeló o denunció, más push y accesos. */
  activity: Record<string, MemberExportSection<unknown>>;
}

/** Every capped section of an export, top level and `activity` alike, so a truncation check sees them all. */
export function exportSections(data: MemberExport): MemberExportSection<unknown>[] {
  const top = [data.threads, data.posts, data.wallPosts, data.wallComments, data.privateMessages,
    data.moodEntries, data.bookmarks, data.following];
  return [...top, ...Object.values(data.activity ?? {})].filter((section) => !!section);
}
