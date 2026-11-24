import { DestroyRef, Injectable, inject } from '@angular/core';
import { Subject } from 'rxjs';

import { PendingActions } from '../../shared/busy/pending-actions';

/** A sent appeal outlives the gate; a new view must not send it twice. */
@Injectable({ providedIn: 'root' })
export class SanctionAppealOperations {
  readonly pending = new PendingActions(inject(DestroyRef));
  private readonly changesSubject = new Subject<number>();
  readonly changes = this.changesSubject.asObservable();

  /** Re-read only for the same account, without carrying an old response or message into a new session. */
  invalidate(userId: number): void {
    this.changesSubject.next(userId);
  }
}
