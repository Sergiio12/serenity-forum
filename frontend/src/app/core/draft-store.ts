import { Injectable, inject } from '@angular/core';

import { ThemeService } from './theme.service';

/**
 * Autosaved message drafts, persisted in localStorage like Discourse does:
 * one draft per reply box and per new-thread form, restored on return.
 */
@Injectable({ providedIn: 'root' })
export class DraftStore {

  private readonly theme = inject(ThemeService);
  private readonly prefix = 'serenity.draft.';

  private get storage(): Storage | null {
    try {
      return this.theme.window()?.localStorage ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Reads a draft, or an empty string when there is none.
   */
  load(key: string): string {
    return this.storage?.getItem(this.prefix + key) ?? '';
  }

  /**
   * Saves a draft (empty text clears it).
   */
  save(key: string, text: string): void {
    const storage = this.storage;
    if (!storage) {
      return;
    }
    if (text.trim().length === 0) {
      storage.removeItem(this.prefix + key);
    } else {
      storage.setItem(this.prefix + key, text);
    }
  }
}
