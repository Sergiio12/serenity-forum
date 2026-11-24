import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { MemberCard, Post, ThreadDetail } from '../../core/models/api.models';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { InlineSelection } from '../../shared/inline-mod/inline-selection';
import { ThreadInlineModComponent } from './thread-inline-mod.component';
import { ThreadModerationView } from './thread-moderation-state';

const AUTHOR: MemberCard = {
  username: 'nube_tinta', role: 'MEMBER', title: 'Voz amable', trophyPoints: 1, postCount: 3, likesReceived: 0,
  staff: false, online: false, createdAt: '2026-01-01T00:00:00Z', banned: false,
};

const post = (id: number): Post => ({
  id, publicKey: 'k' + id, content: 'texto', createdAt: '2026-09-01T10:00:00Z', author: AUTHOR, authorSignature: null,
  reactionScore: 0, myReaction: null, reactions: [], pinned: false, editCount: 0, editReason: null, ignoredByViewer: false,
});

const thread = (total: number): ThreadDetail => ({
  id: 7, title: 'Hilo', sticky: false, locked: false, viewCount: 0, replyCount: total - 1, createdAt: '2026-09-01T09:00:00Z',
  author: AUTHOR, categorySlug: 'apoyo', categoryName: 'Apoyo', watching: false, deleted: false, poll: null,
  bookmarked: false, bestAnswerPostId: null, prefix: null, tags: [],
  posts: { items: [post(1), post(2), post(3)], page: 0, size: 15, totalElements: total, totalPages: 1 },
});

describe('ThreadInlineModComponent', () => {
  let fixture: ComponentFixture<ThreadInlineModComponent>;
  let selection: InlineSelection<number>;
  const api = { deletePost: jest.fn() };
  const moderationApi = { flagPostAsSpam: jest.fn() };
  const toast = { info: jest.fn(), error: jest.fn() };
  const confirm = { confirm: jest.fn() };
  const context = new AbortController().signal;
  let changed: number;
  let gone: number;

  const flush = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
  };

  const buttons = (): HTMLButtonElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('.inline-mod-actions button'));

  const setup = (total: number): void => {
    selection = new InlineSelection<number>();
    changed = 0;
    gone = 0;
    fixture = TestBed.createComponent(ThreadInlineModComponent);
    fixture.componentRef.setInput('thread', thread(total));
    fixture.componentRef.setInput('selection', selection);
    fixture.componentInstance.changed.subscribe(() => changed++);
    fixture.componentInstance.threadGone.subscribe(() => gone++);
    fixture.detectChanges();
  };

  beforeEach(() => {
    jest.clearAllMocks();
    confirm.confirm.mockResolvedValue(true);
    api.deletePost.mockReturnValue(of(undefined));
    moderationApi.flagPostAsSpam.mockReturnValue(of({}));
    TestBed.configureTestingModule({
      imports: [ThreadInlineModComponent],
      providers: [
        { provide: ForumApi, useValue: api },
        { provide: ModerationApi, useValue: moderationApi },
        { provide: FeedbackService, useValue: toast },
        { provide: ConfirmService, useValue: confirm },
        { provide: ThreadModerationView, useValue: {
          contextSignal: () => context, capture: () => ({ id: 7, page: 0, session: 'test', signal: context }),
          current: () => true, thread: () => fixture.componentInstance.thread(),
          confirmation: (_token: unknown, isCurrent: () => boolean) => ({ isCurrent }),
        } },
      ],
    });
  });

  it('renders nothing until a message is ticked, then the bar with both actions', () => {
    setup(10);
    expect(fixture.nativeElement.querySelector('.inline-mod-bar')).toBeNull();
    selection.set(2, true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('mensaje seleccionado');
    expect(buttons().map((button) => button.textContent?.trim())).toEqual(['Marcar spam', 'Eliminar']);
  });

  it('deletes each ticked message by its public key, confirms once and asks for a reload', async () => {
    setup(10);
    selection.set(1, true);
    selection.set(3, true);
    selection.set(99, true); // not on this page: ignored
    fixture.detectChanges();
    buttons()[1].click();
    await flush();
    expect(confirm.confirm).toHaveBeenCalledTimes(1);
    expect(confirm.confirm.mock.calls[0][0].title).toBe('Eliminar 2 mensajes');
    expect(api.deletePost.mock.calls.map((call) => call[0])).toEqual(['k1', 'k3']);
    expect(toast.info).toHaveBeenCalledWith('2 mensajes eliminados.');
    expect(selection.ids()).toEqual([99]); // an unprocessed selection is not silently discarded
    expect(changed).toBe(1);
    expect(gone).toBe(0);
  });

  it('deleting every message of the thread announces the thread is gone', async () => {
    setup(3);
    [1, 2, 3].forEach((id) => selection.set(id, true));
    fixture.detectChanges();
    buttons()[1].click();
    await flush();
    expect(confirm.confirm.mock.calls[0][0].message).toContain('el hilo completo se eliminará');
    expect(gone).toBe(1);
    expect(changed).toBe(0);
  });

  it('a refused confirmation changes nothing', async () => {
    setup(10);
    confirm.confirm.mockResolvedValue(false);
    selection.set(1, true);
    fixture.detectChanges();
    buttons()[1].click();
    await flush();
    expect(api.deletePost).not.toHaveBeenCalled();
    expect(selection.size()).toBe(1);
  });

  it('a failure in one call does not abort the rest and is counted in the toast', async () => {
    setup(10);
    moderationApi.flagPostAsSpam
      .mockReturnValueOnce(of({}))
      .mockReturnValueOnce(throwError(() => new Error('429')));
    selection.set(1, true);
    selection.set(2, true);
    fixture.detectChanges();
    buttons()[0].click();
    await flush();
    expect(moderationApi.flagPostAsSpam).toHaveBeenCalledTimes(2);
    expect(toast.error).toHaveBeenCalledWith('Marcados: 1. Sin marcar: 1.');
    expect(selection.ids()).toEqual([2]);
    expect(changed).toBe(1);
  });
});
