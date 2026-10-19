import { AppNotification } from './models/api.models';
import { notificationLink } from './notification-link';

function notification(over: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 1,
    actorUsername: 'nube_tinta',
    type: 'REPLY',
    threadId: 42,
    threadKey: 'clave-hilo',
    threadTitle: 'Hoy no puedo con todo',
    message: 'respondió en «Hoy no puedo con todo».',
    read: false,
    createdAt: '2026-09-15T10:00:00Z',
    ...over,
  };
}

describe('notificationLink', () => {
  it('a safety signal opens the queue of the console, never the message', () => {
    expect(notificationLink(notification({ type: 'SAFETY_SIGNAL', threadId: null, threadKey: null }))).toEqual({
      commands: ['/moderacion'],
      extras: { queryParams: { pestana: 'senales' } },
    });
    expect(notificationLink(notification({ type: 'SAFETY_SIGNAL', postId: 7, postKey: 'clave' }))).toEqual({
      commands: ['/moderacion'],
      extras: { queryParams: { pestana: 'senales' } },
    });
  });

  it('a security notice opens the account tab of Settings', () => {
    expect(notificationLink(notification({ type: 'SECURITY', threadId: null, threadKey: null }))).toEqual({
      commands: ['/ajustes'],
      extras: { queryParams: { tab: 'cuenta' } },
    });
  });

  it('a reply opens the thread on the anchor of the message, by public keys', () => {
    expect(notificationLink(notification({ postId: 7, postKey: 'clave-mensaje' }))).toEqual({
      commands: ['/t', 'clave-hilo'],
      extras: { fragment: 'post-clave-mensaje' },
    });
  });

  it('falls back to the numeric ids when the keys are missing', () => {
    expect(notificationLink(notification({ threadKey: null, postId: 7, postKey: null }))).toEqual({
      commands: ['/t', 42],
      extras: { fragment: 'post-7' },
    });
  });

  it('an event without a message (or whose message is gone) opens the thread from the start', () => {
    expect(notificationLink(notification({ type: 'SOLUTION' }))).toEqual({ commands: ['/t', 'clave-hilo'] });
    expect(notificationLink(notification({ postId: null, postKey: null }))).toEqual({ commands: ['/t', 'clave-hilo'] });
  });

  it('a private message opens the inbox and never carries an anchor', () => {
    expect(notificationLink(notification({ type: 'MESSAGE', postId: 3, postKey: 'x' })))
      .toEqual({ commands: ['/mensajes', 'clave-hilo'] });
  });

  it('a notification with nowhere to go yields null', () => {
    expect(notificationLink(notification({ type: 'FOLLOW', threadId: null, threadKey: null }))).toBeNull();
  });
});
