import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ForumApi } from './forum-api.service';
import { MemberCard } from './models/api.models';

/**
 * Ignored-member use cases: ignore, unignore and list. Ignoring collapses a
 * member's messages for you only, without them ever knowing.
 */
@Injectable({ providedIn: 'root' })
export class IgnoreService {
  private readonly api = inject(ForumApi);

  /** Ignores a member. */
  ignore(username: string): Observable<void> {
    return this.api.ignoreUser(username);
  }

  /** Stops ignoring a member. */
  unignore(username: string): Observable<void> {
    return this.api.unignoreUser(username);
  }

  /** The members you ignore, newest first. */
  list(): Observable<MemberCard[]> {
    return this.api.ignoredMembers();
  }
}
