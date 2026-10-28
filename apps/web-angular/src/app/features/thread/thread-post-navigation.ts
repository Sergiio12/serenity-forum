import { Router } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { Post, ThreadDetail } from '../../core/models/api.models';
import { revealAndFocus } from '../../shared/focus-on-show/reveal-focus';
import { postRefFromFragment } from './thread-page';

/** A numeric permalink and a public key can both name the same post. */
export function findPostByRef(posts: readonly Post[], ref: string): Post | undefined {
  return posts.find((post) => post.publicKey === ref || String(post.id) === ref);
}

/** Focus after rendering; push links can use numeric ids while the DOM uses keys. */
export function focusPostFragment(fragment: string, posts: readonly Post[]): void {
  const ref = postRefFromFragment(fragment);
  if (!ref) { return; }
  const post = findPostByRef(posts, ref);
  const anchor = 'post-' + (post?.publicKey || post?.id || ref);
  setTimeout(() => {
    const target = revealAndFocus(anchor);
    if (target) {
      target.classList.add('post-highlight');
      setTimeout(() => target.classList.remove('post-highlight'), 2400);
    }
  }, 120);
}

/** Keep the current page in the address bar without adding a history entry. */
export function rememberThreadPage(router: Router, page: number): void {
  void router.navigate([], {
    queryParams: { page: page > 0 ? page : null },
    queryParamsHandling: 'merge',
    replaceUrl: true,
  });
}

/** Preserve the thread, page and anchor after a visitor signs in. */
export function threadReturnUrl(url: string, thread: ThreadDetail | null): string {
  return url.startsWith('/t/') ? url : thread ? `/t/${thread.publicKey || thread.id}` : '/';
}

interface PostNavigationContext {
  thread: ThreadDetail | null;
  router: Router;
  api: ForumApi;
  load: (ref: number | string, page: number) => void;
  missing: () => void;
}

/** The thread map scrolls locally or locates the post's page before loading it. */
export function jumpToThreadPost(key: string, context: PostNavigationContext): void {
  const current = context.thread;
  if (!current) { return; }
  const fragment = 'post-' + key;
  const post = findPostByRef(current.posts.items, key);
  const renderedAnchor = 'post-' + (post?.publicKey || post?.id || key);
  if (document.getElementById(renderedAnchor)) {
    void context.router.navigate([], { fragment, queryParamsHandling: 'preserve', replaceUrl: true });
    focusPostFragment(fragment, current.posts.items);
    return;
  }
  context.api.postLocation(key).subscribe({
    next: (location) => {
      void context.router.navigate([], {
        fragment,
        queryParams: { page: location.page > 0 ? location.page : null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
      context.load(current.publicKey || current.id, location.page);
    },
    error: () => context.missing(),
  });
}
