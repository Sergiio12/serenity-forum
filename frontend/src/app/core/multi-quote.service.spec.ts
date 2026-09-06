import { TestBed } from '@angular/core/testing';

import { MultiQuoteService } from './multi-quote.service';
import { MemberCard, Post } from './models/api.models';

/** Builds a minimal message for the selection tests. */
function postOf(id: number, username: string): Post {
  const author = { username } as MemberCard;
  return { id, content: 'Línea uno\nLínea dos', author } as unknown as Post;
}

describe('MultiQuoteService', () => {
  let service: MultiQuoteService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(MultiQuoteService);
  });

  it('toggles messages and keeps the count in sync', () => {
    const first = postOf(1, 'Ana');
    const second = postOf(2, 'Carlos');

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
    service.toggle(postOf(1, 'Ana'));
    service.toggle(postOf(2, 'Carlos'));

    const quotes = service.renderQuotes();
    expect(quotes).toContain('> @Ana escribió:');
    expect(quotes).toContain('> Línea uno');
    expect(quotes).toContain('> @Carlos escribió:');
    expect(quotes.indexOf('@Ana')).toBeLessThan(quotes.indexOf('@Carlos'));
  });

  it('clears the selection', () => {
    service.toggle(postOf(1, 'Ana'));
    service.clear();
    expect(service.count()).toBe(0);
    expect(service.renderQuotes()).toBe('');
  });
});
