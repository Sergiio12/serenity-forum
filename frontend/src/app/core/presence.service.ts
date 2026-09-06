import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ForumApi } from './forum-api.service';
import { MemberCard, PresenceSummary } from './models/api.models';

/**
 * Who-is-online use cases: the presence summary behind the online page and
 * the home widgets, with the staff split ready for display.
 */
@Injectable({ providedIn: 'root' })
export class PresenceService {
  private readonly api = inject(ForumApi);

  /** The full summary: members (staff first), total and staff count. */
  online(limit = 60): Observable<PresenceSummary> {
    return this.api.presenceOnline(limit);
  }

  /** Staff members of a summary, in display order. */
  staffOf(summary: PresenceSummary): MemberCard[] {
    return summary.members.filter((entry) => entry.staff).map((entry) => entry.card);
  }

  /** Non-staff members of a summary, in display order. */
  membersOf(summary: PresenceSummary): MemberCard[] {
    return summary.members.filter((entry) => !entry.staff).map((entry) => entry.card);
  }
}
