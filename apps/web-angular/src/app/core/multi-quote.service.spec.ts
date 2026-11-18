import { TestBed } from '@angular/core/testing';

import { MultiQuoteService } from './multi-quote.service';
import { AuthStore } from './auth-store';
import { MemberCard, Post } from './models/api.models';

/** Builds a minimal message for the selection tests. */
function postOf(id: number, username: string): Post {
  const author = { username } as MemberCard;
  return { id, content: 'Línea uno\nLínea dos', author } as unknown as Post;
}

describe('MultiQuoteService', () => {
  let service: MultiQuoteService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [MultiQuoteService, {
      provide: AuthStore, useValue: { isAuthenticated: () => true, user: () => ({ id: 1, username: 'lectora' }) },
    }] });
    service = TestBed.inject(MultiQuoteService);
    service.selectThread(7);
  });

  it('toggles messages and keeps the count in sync', () => {
    const first = postOf(1, 'nube_tinta');
    const second = postOf(2, 'apuntes_y_cafe');

    service.toggle(first);
    expect(service.count()).toBe(1);
    expect(service.has(1)).toBe(true);

    service.toggle(second);
    expect(service.count()).toBe(2);

    service.toggle(second);
    expect(service.count()).toBe(1);
    expect(service.has(2)).toBe(false);
  });

  it('renders the selection as attributed blockquotes in order', () => {
    service.toggle(postOf(1, 'nube_tinta'));
    service.toggle(postOf(2, 'apuntes_y_cafe'));

    const quotes = service.renderQuotes();
    expect(quotes).toContain('> @nube_tinta escribió:');
    expect(quotes).toContain('> Línea uno');
    expect(quotes).toContain('> @apuntes_y_cafe escribió:');
    expect(quotes.indexOf('@nube_tinta')).toBeLessThan(quotes.indexOf('@apuntes_y_cafe'));
  });

  it('clears the selection', () => {
    service.toggle(postOf(1, 'nube_tinta'));
    service.clear();
    expect(service.count()).toBe(0);
    expect(service.renderQuotes()).toBe('');
  });
});
