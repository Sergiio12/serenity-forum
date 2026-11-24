import { signal } from '@angular/core';

import { ModerationOverview } from '../../core/models/api.models';

/** Minimal notification-store double for isolated console component tests. */
export function moderationNotificationMock() {
  const moderationPending = signal(0);
  const moderationQueuesLoaded = signal(false);
  const moderationQueues = signal({ reports: 0, appeals: 0, quarantined: 0 });
  return {
    moderationPending, moderationQueuesLoaded, moderationQueues,
    beginModerationRead: () => 0,
    applyModerationOverview: (snapshot: ModerationOverview) => {
      moderationPending.set(snapshot.pending);
      moderationQueues.set({ reports: snapshot.openReports, quarantined: snapshot.quarantined, appeals: snapshot.openAppeals });
      moderationQueuesLoaded.set(true);
    },
  };
}
