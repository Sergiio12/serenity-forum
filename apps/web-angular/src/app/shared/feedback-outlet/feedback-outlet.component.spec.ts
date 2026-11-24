import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { FeedbackService } from '../../core/feedback.service';
import { FeedbackOutletComponent } from './feedback-outlet.component';

describe('FeedbackOutletComponent', () => {
  let feedback: FeedbackService;
  let fixture: ComponentFixture<FeedbackOutletComponent>;
  let previous: HTMLButtonElement;
  let router: { url: string; currentNavigation: jest.Mock };

  const render = () => {
    fixture = TestBed.createComponent(FeedbackOutletComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(async () => {
    jest.useFakeTimers();
    router = { url: '/moderacion', currentNavigation: jest.fn(() => null) };
    await TestBed.configureTestingModule({ imports: [FeedbackOutletComponent],
      providers: [{ provide: Router, useValue: router }] }).compileComponents();
    feedback = TestBed.inject(FeedbackService);
    previous = document.createElement('button'); previous.textContent = 'Acción anterior'; document.body.append(previous);
  });

  afterEach(() => {
    fixture?.destroy(); fixture?.nativeElement.remove(); previous.remove();
    feedback.clear(); jest.useRealTimers();
  });

  it('keeps the base card class together with the kind modifier', () => {
    feedback.info('Mensaje informativo');
    const card = render().querySelector('[role="status"]') as HTMLElement;
    expect(card.classList).toContain('card');
    expect(card.classList).toContain('card--info');
    expect(card.textContent).toContain('Mensaje informativo');
  });

  it('announces errors assertively and successes politely', () => {
    feedback.error('Algo ha fallado'); feedback.success('Todo en orden');
    const page = render();
    expect(page.querySelector('.card--error')?.getAttribute('role')).toBe('alert');
    expect(page.querySelector('.card--success')?.getAttribute('role')).toBe('status');
  });

  it('keeps the keyboard in the next notice, then returns it to the previous control', () => {
    feedback.info('Primero', { duration: 0 }); feedback.info('Segundo', { duration: 0 });
    const page = render(); previous.focus();
    (page.querySelector('.card:first-child .card-close') as HTMLButtonElement).focus();
    expect(feedback.paused()).toBe(true);
    (document.activeElement as HTMLButtonElement).click(); fixture.detectChanges(); jest.advanceTimersByTime(10);
    expect(document.activeElement).toBe(page.querySelector('.card-close'));
    (document.activeElement as HTMLButtonElement).click(); fixture.detectChanges(); jest.advanceTimersByTime(10);
    expect(document.activeElement).toBe(previous);
    expect(feedback.paused()).toBe(false);
  });

  it('does not steal focus if the person moves elsewhere before the notice disappears', () => {
    feedback.info('Primero', { duration: 0 }); feedback.info('Segundo', { duration: 0 });
    const page = render(); previous.focus();
    const close = page.querySelector<HTMLButtonElement>('.card-close')!;
    close.focus(); close.click(); fixture.detectChanges();
    const other = document.createElement('button'); document.body.append(other); other.focus();
    jest.advanceTimersByTime(10);
    expect(document.activeElement).toBe(other);
    expect(feedback.paused()).toBe(false);
    other.remove();
  });

  it('does not pull focus back from a notice action that opens another control', () => {
    const other = document.createElement('button'); document.body.append(other);
    feedback.info('Abrir', { actions: [{ label: 'Abrir', run: () => other.focus() }] });
    const page = render(); previous.focus();
    const action = page.querySelector<HTMLButtonElement>('.card-actions button')!;
    action.focus(); action.click(); fixture.detectChanges(); jest.advanceTimersByTime(10);
    expect(document.activeElement).toBe(other);
    expect(feedback.paused()).toBe(false);
    other.remove();
  });

  it('returns focus when an action stays on the page and does not choose a new control', () => {
    feedback.info('Acción', { actions: [{ label: 'Completar', run: () => {} }] });
    const page = render(); previous.focus();
    const action = page.querySelector<HTMLButtonElement>('.card-actions button')!;
    action.focus(); action.click(); fixture.detectChanges(); jest.advanceTimersByTime(10);
    expect(document.activeElement).toBe(previous);
    expect(feedback.paused()).toBe(false);
  });

  it('leaves focus to the router when an action starts navigation', () => {
    feedback.info('Acceso', { actions: [{ label: 'Entrar', run: () => router.currentNavigation.mockReturnValue({}) }] });
    const page = render(); previous.focus();
    const action = page.querySelector<HTMLButtonElement>('.card-actions button')!;
    action.focus(); action.click(); fixture.detectChanges(); jest.advanceTimersByTime(10);
    expect(document.activeElement).not.toBe(previous);
    expect(feedback.paused()).toBe(false);
  });
});
