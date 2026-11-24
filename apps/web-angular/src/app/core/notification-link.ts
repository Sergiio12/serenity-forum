import { NavigationExtras } from '@angular/router';

import { AppNotification } from './models/api.models';

/**
 * Every notification opens its real destination: the message's thread and
 * anchor, a conversation, the relevant wall or a moderation/settings tab.
 * Historical events without a recoverable target open their own detail rather
 * than guessing whose profile or which content they referred to.
 */
export function notificationLink(
  notification: AppNotification, viewerUsername?: string | null,
): { commands: unknown[]; extras?: NavigationExtras } {
  if (notification.type === 'SAFETY_SIGNAL') {
    return { commands: ['/moderacion'], extras: { queryParams: { pestana: 'senales' } } };
  }
  if (notification.type === 'APPEAL_FILED') {
    return { commands: ['/moderacion'], extras: { queryParams: { pestana: 'apelaciones' } } };
  }
  if (notification.type === 'SECURITY') {
    return { commands: ['/ajustes'], extras: { queryParams: { tab: 'cuenta' } } };
  }
  if (notification.targetProfileUsername) {
    return { commands: ['/miembros', notification.targetProfileUsername] };
  }
  // Legacy profile-post rows still identify the wall owner as the recipient.
  if (notification.type === 'PROFILE_POST' && viewerUsername) {
    return { commands: ['/miembros', viewerUsername] };
  }
  if (notification.type === 'FOLLOW' && notification.actorUsername) {
    return { commands: ['/miembros', notification.actorUsername] };
  }
  if (notification.threadId !== null && notification.threadId !== undefined) {
    const threadRef = notification.threadKey ?? notification.threadId;
    if (notification.type === 'MESSAGE') {
      return { commands: ['/mensajes', threadRef] };
    }
    const postRef = notification.postKey ?? notification.postId ?? null;
    if (postRef !== null) {
      return { commands: ['/t', threadRef], extras: { fragment: 'post-' + postRef, onSameUrlNavigation: 'reload' } };
    }
    return { commands: ['/t', threadRef] };
  }
  return { commands: ['/notificaciones', notification.id] };
}
