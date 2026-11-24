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

  it.each([
    ['composing', { isComposing: true, keyCode: 13 }],
    ['older Safari', { isComposing: false, keyCode: 229 }],
  ])('does not insert a mention when Enter confirms %s text', (_name, properties) => {
    typeQuery('@nu');
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...properties });
    textarea.dispatchEvent(event);
    fixture.detectChanges();
    expect(event.defaultPrevented).toBe(false);
    expect(fixture.componentInstance.value()).toBe('@nu');
    expect(options()).toHaveLength(2);

    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toBe('@nube_tinta ');
  });

  it('leaves IME arrows and Escape to the input method instead of the mention list or parent', () => {
    typeQuery('@nu');
    const parentEscape = jest.fn();
    fixture.nativeElement.addEventListener('keydown', parentEscape);
    const arrow = new KeyboardEvent('keydown', { key: 'ArrowDown', isComposing: true, bubbles: true, cancelable: true });
    textarea.dispatchEvent(arrow);
    fixture.detectChanges();
    expect(arrow.defaultPrevented).toBe(false);
    expect(textarea.getAttribute('aria-activedescendant')).toBe(options()[0].id);

    parentEscape.mockClear();
    for (const properties of [{ isComposing: true }, { keyCode: 229 }]) {
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...properties });
      textarea.dispatchEvent(escape);
      fixture.detectChanges();
      expect(escape.defaultPrevented).toBe(false);
      expect(parentEscape).not.toHaveBeenCalled();
      expect(options()).toHaveLength(2);
    }
  });

  it('does not send a keyboard shortcut while composing, but keeps Ctrl+Enter afterward', () => {
    const saved = jest.fn();
    fixture.componentInstance.saveShortcut.subscribe(saved);
    const composing = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true, cancelable: true });
    textarea.dispatchEvent(composing);
    expect(composing.defaultPrevented).toBe(false);
    expect(saved).not.toHaveBeenCalled();
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, cancelable: true }));
    expect(saved).toHaveBeenCalledTimes(1);
  });
});

describe('PostEditorComponent maxLength', () => {
  let fixture: ComponentFixture<PostEditorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PostEditorComponent, HttpClientTestingModule],
    }).compileComponents();
    fixture = TestBed.createComponent(PostEditorComponent);
  });

  function textarea(): HTMLTextAreaElement {
    return fixture.nativeElement.querySelector('textarea');
  }

  function counter(): HTMLElement | null {
    return fixture.nativeElement.querySelector('.editor-count');
  }

  it('leaves the textarea unbounded and shows no counter when no ceiling is given', () => {
    fixture.componentRef.setInput('value', 'x'.repeat(5000));
    fixture.detectChanges();
    expect(textarea().hasAttribute('maxlength')).toBe(false);
    expect(counter()).toBeNull();
  });

  it('caps the textarea at the ceiling and only counts once the text is close to it', () => {
    fixture.componentRef.setInput('maxLength', 100);
    fixture.componentRef.setInput('value', 'x'.repeat(79));
    fixture.detectChanges();
    expect(textarea().getAttribute('maxlength')).toBe('100');
    expect(counter()).toBeNull();

    fixture.componentRef.setInput('value', 'x'.repeat(80));
    fixture.detectChanges();
    expect(counter()?.textContent?.trim()).toBe('80/100');
    expect(counter()?.classList.contains('over')).toBe(false);
  });

  it('names the textarea through `label` and leaves no aria-label behind when none is given', () => {
    fixture.detectChanges();
    expect(textarea().hasAttribute('aria-label')).toBe(false);
    fixture.componentRef.setInput('label', 'Tu respuesta');
    fixture.detectChanges();
    expect(textarea().getAttribute('aria-label')).toBe('Tu respuesta');
  });

  it('flags text pasted past the ceiling so the server rejection is not a surprise', () => {
    fixture.componentRef.setInput('maxLength', 100);
    fixture.componentRef.setInput('value', 'x'.repeat(101));
    fixture.detectChanges();
    expect(counter()?.textContent?.trim()).toBe('101/100');
    expect(counter()?.classList.contains('over')).toBe(true);
  });
});

describe('PostEditorComponent toolbar keyboard', () => {
  let fixture: ComponentFixture<PostEditorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PostEditorComponent, HttpClientTestingModule],
    }).compileComponents();
    fixture = TestBed.createComponent(PostEditorComponent);
    fixture.detectChanges();
  });

  function buttons(): HTMLButtonElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('.tool-btn'));
  }

  it('is a single Tab stop: only one button is tabbable and the arrows move inside (APG toolbar)', () => {
    const tools = buttons();
    expect(tools).toHaveLength(7);
    expect(tools.map((b) => b.tabIndex)).toEqual([0, -1, -1, -1, -1, -1, -1]);

    tools[0].focus();
    tools[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(tools[1]);
    expect(tools.map((b) => b.tabIndex)).toEqual([-1, 0, -1, -1, -1, -1, -1]);

    tools[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(tools[6]);
    expect(tools[6].getAttribute('aria-label')).toBe('Vista previa');

    tools[6].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(tools[0]);

    tools[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(tools[6]);
  });

  it('the preview toggle announces its state and still switches the view', () => {
    const preview = buttons()[6];
    expect(preview.getAttribute('aria-pressed')).toBe('false');
    preview.click();
    fixture.detectChanges();
    expect(preview.getAttribute('aria-pressed')).toBe('true');
    expect(fixture.nativeElement.querySelector('.editor-preview')).not.toBeNull();
  });
});
