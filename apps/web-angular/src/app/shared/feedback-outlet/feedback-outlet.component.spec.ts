import { TestBed } from '@angular/core/testing';

import { FeedbackService } from '../../core/feedback.service';
import { FeedbackOutletComponent } from './feedback-outlet.component';

describe('FeedbackOutletComponent', () => {
  let feedback: FeedbackService;

  const render = () => {
    const fixture = TestBed.createComponent(FeedbackOutletComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [FeedbackOutletComponent] }).compileComponents();
    feedback = TestBed.inject(FeedbackService);
  });

  afterEach(() => {
    // Vacía la cola para no arrastrar tarjetas entre casos.
    for (const card of feedback.messages()) {
      feedback.dismiss(card.id);
    }
  });

  it('keeps the base card class together with the kind modifier', () => {
    feedback.info('Mensaje informativo');
    const card = render().querySelector('[role="status"]') as HTMLElement;

    expect(card.classList).toContain('card');
    expect(card.classList).toContain('card--info');
    expect(card.textContent).toContain('Mensaje informativo');
  });

  it('announces errors assertively and successes politely', () => {
    feedback.error('Algo ha fallado');
    feedback.success('Todo en orden');
    const page = render();
    const error = page.querySelector('.card--error') as HTMLElement;
    const ok = page.querySelector('.card--success') as HTMLElement;

    expect(error.getAttribute('role')).toBe('alert');
    expect(ok.getAttribute('role')).toBe('status');
  });
});
