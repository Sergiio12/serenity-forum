import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ForumApi } from './forum-api.service';
import { Tag } from './models/api.models';

/**
 * Tag discovery use cases: the popular-tags cloud and the autocomplete
 * suggestions of the thread editors. Listing threads by tag lives in the
 * forum API; this service focuses on choosing tags.
 */
@Injectable({ providedIn: 'root' })
export class TagService {
  /** Threads accept at most this many tags, mirroring the backend rule. */
  readonly maxTagsPerThread = 5;

  private readonly api = inject(ForumApi);

  /** The most used tags, newest activity first. */
  cloud(limit = 24): Observable<Tag[]> {
    return this.api.tagCloud(limit);
  }

  /** Suggestions for the autocomplete of the tag inputs. */
  suggest(query: string): Observable<Tag[]> {
    const term = query.trim();
    if (term.length < 2) {
      return this.api.tagSuggestions('', 8);
    }
    return this.api.tagSuggestions(term, 8);
  }

  /**
   * Splits the raw content of a tag input into clean tags: trims each
   * comma-separated piece, drops empties and dedupes (case-insensitive).
   */
  parse(raw: string): string[] {
    const seen = new Set<string>();
    const tags: string[] = [];
    for (const piece of raw.split(',')) {
      const title = piece.trim();
      if (!title) {
        continue;
      }
      const key = title.toLowerCase();
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      tags.push(title);
    }
    return tags.slice(0, this.maxTagsPerThread);
  }

  /** Joins tags back into the raw text of an input. */
  format(tags: string[]): string {
    return tags.join(', ');
  }
}
