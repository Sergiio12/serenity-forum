import { NavigationExtras } from '@angular/router';

import { AppNotification } from './models/api.models';

/**
 * Where a notification leads. Conversations open the inbox; anything that
 * happened on a message opens its thread with the `#post-<key>` anchor —the
 * thread page asks the server which page that message is on—; the rest opens
 * the thread from the start. Null when there is nowhere to go.
 */
export function notificationLink(notification: AppNotification): { commands: unknown[]; extras?: NavigationExtras } | null {
  if (notification.type === 'SAFETY_SIGNAL') {
    // The nudge opens the queue, never the message: the context is there.
    return { commands: ['/moderacion'], extras: { queryParams: { pestana: 'senales' } } };
  }
  if (notification.type === 'SECURITY') {
    // Something changed in the account itself: the place to act is Settings.
    return { commands: ['/ajustes'], extras: { queryParams: { tab: 'cuenta' } } };
  }
  if (notification.threadId === null) {
    return null;
  }
  const threadRef = notification.threadKey ?? notification.threadId;
  if (notification.type === 'MESSAGE') {
    return { commands: ['/mensajes', threadRef] };
  }
  const postRef = notification.postKey ?? notification.postId ?? null;
  if (postRef === null) {
    return { commands: ['/t', threadRef] };
  }
  return { commands: ['/t', threadRef], extras: { fragment: 'post-' + postRef } };
}
