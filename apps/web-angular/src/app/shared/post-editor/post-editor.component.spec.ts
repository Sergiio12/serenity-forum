import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { MemberCard } from '../../core/models/api.models';
import { PostEditorComponent } from './post-editor.component';

function member(username: string): MemberCard {
  return {
    username,
    role: 'MEMBER',
    title: '',
    trophyPoints: 0,
    postCount: 0,
    likesReceived: 0,
    staff: false,
    online: false,
    createdAt: '2026-01-01T00:00:00Z',
    banned: false,
    mutedUntil: null,
    lastSeenAt: null,
  };
}

describe('PostEditorComponent mention autocomplete', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PostEditorComponent>;
  let textarea: HTMLTextAreaElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PostEditorComponent, HttpClientTestingModule],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PostEditorComponent);
    fixture.detectChanges();
    textarea = fixture.nativeElement.querySelector('textarea');
  });

  afterEach(() => http.verify());

  /** Escribe la consulta de mención y sirve el directorio que dispara el desplegable. */
  function typeQuery(query: string): void {
    textarea.value = query;
    textarea.focus();
    textarea.setSelectionRange(query.length, query.length);
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    http.expectOne('/api/members?page=0&size=50&sort=points').flush({
      items: [member('nube_tinta'), member('nubes'), member('apuntes_y_cafe')],
      page: 0,
      size: 50,
      totalElements: 3,
      totalPages: 1,
    });
    fixture.detectChanges();
  }

  function options(): HTMLElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('li[role="option"]'));
  }

  it('links the textarea to the open listbox and the active option', () => {
    typeQuery('@nu');

    const list = fixture.nativeElement.querySelector('ul[role="listbox"]') as HTMLElement;
    const opts = options();
    expect(textarea.getAttribute('aria-expanded')).toBe('true');
    expect(textarea.getAttribute('aria-controls')).toBe(list.id);
    expect(opts.map((opt) => opt.textContent)).toEqual(['nube_tinta', 'nubes']);
    expect(textarea.getAttribute('aria-activedescendant')).toBe(opts[0].id);
    expect(opts[0].getAttribute('aria-selected')).toBe('true');
  });

  it('moves the active descendant with the arrow keys', () => {
    typeQuery('@nu');

    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    fixture.detectChanges();

    const opts = options();
    expect(textarea.getAttribute('aria-activedescendant')).toBe(opts[1].id);
    expect(opts[0].getAttribute('aria-selected')).toBe('false');
    expect(opts[1].getAttribute('aria-selected')).toBe('true');

    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    fixture.detectChanges();
    expect(textarea.getAttribute('aria-activedescendant')).toBe(opts[0].id);
  });

  it('clears the wiring when Escape closes the suggestions', () => {
    typeQuery('@nu');

    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(options().length).toBe(0);
    expect(textarea.getAttribute('aria-expanded')).toBe('false');
    expect(textarea.getAttribute('aria-controls')).toBeNull();
    expect(textarea.getAttribute('aria-activedescendant')).toBeNull();
  });

  it('inserts the highlighted option on Enter and closes the list', () => {
    typeQuery('@nu');

    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();

    expect(fixture.componentInstance.value()).toBe('@nube_tinta ');
    expect(options().length).toBe(0);
  });
});
