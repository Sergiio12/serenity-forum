import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ForumApi } from './forum-api.service';
import { EditRevision, Post } from './models/api.models';

/**
 * Edit-history use cases: the revisions of a message and the restoration of
 * one of them, the XenForo way.
 */
@Injectable({ providedIn: 'root' })
export class EditHistoryService {
  private readonly api = inject(ForumApi);

  /** Every revision of a message, newest first. */
  revisions(postId: number): Observable<EditRevision[]> {
    return this.api.editHistory(postId);
  }

  /** Restores one revision; the current content becomes a new revision. */
  restore(postId: number, revisionId: number): Observable<Post> {
    return this.api.restoreRevision(postId, revisionId);
  }
}
