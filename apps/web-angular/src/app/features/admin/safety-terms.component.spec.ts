import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { SafetySeverity, SafetyTerm } from '../../core/models/api.models';
import { SafetyApi } from '../../core/safety-api.service';
import { SafetyTermsComponent } from './safety-terms.component';

const buildTerm = (id: number, over: Partial<SafetyTerm> = {}): SafetyTerm => ({
  id,
  pattern: 'quiero morirme',
  severity: 'HIGH',
  enabled: true,
  createdAt: '2026-10-01T10:00:00Z',
  signals: 0,
  falsePositives: 0,
  ...over,
});

/**
 * El léxico de apoyo en la consola de administración: alta, pausa y borrado
 * confirmado. El backend normaliza y decide los duplicados.
 */
describe('SafetyTermsComponent', () => {
  let fixture: ComponentFixture<SafetyTermsComponent>;
  let terms: SafetyTerm[];
  let created: Array<{ pattern: string; severity: SafetySeverity }>;
  let toggled: Array<{ id: number; enabled: boolean }>;
  let deleted: number[];
  let confirmAnswer: boolean;

  beforeEach(() => {
    terms = [
      buildTerm(1, { signals: 12, falsePositives: 3 }),
      buildTerm(2, { pattern: 'me corto', severity: 'MEDIUM', signals: 5, falsePositives: 4 }),
    ];
    created = [];
    toggled = [];
    deleted = [];
    confirmAnswer = true;
    TestBed.configureTestingModule({
      imports: [SafetyTermsComponent],
      providers: [
        {
          provide: SafetyApi,
          useValue: {
            terms: () => of(terms),
            createTerm: (pattern: string, severity: SafetySeverity) => {
              created.push({ pattern, severity });
              return of(buildTerm(9, { pattern: pattern.toLowerCase(), severity }));
            },
            setTermEnabled: (id: number, enabled: boolean) => {
              toggled.push({ id, enabled });
              return of(buildTerm(id, { enabled }));
            },
            deleteTerm: (id: number) => {
              deleted.push(id);
              return of(undefined);
            },
          },
        },
        { provide: FeedbackService, useValue: { success: () => undefined, error: () => undefined } },
        { provide: ConfirmService, useValue: { confirm: () => Promise.resolve(confirmAnswer) } },
      ],
    });
    fixture = TestBed.createComponent(SafetyTermsComponent);
    fixture.detectChanges();
  });

  it('lists the lexicon with its severity and state', () => {
    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('quiero morirme');
    expect(rows[0].textContent).toContain('Urgente');
    expect(rows[1].textContent).toContain('A valorar');
  });

  it('shows how each term has been doing and flags the noisy ones', () => {
    const rows = fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLElement>;
    expect(rows[0].textContent).toContain('3 de 12 (25 %)');
    expect(rows[0].querySelector('.noisy')).toBeNull();
    expect(rows[1].textContent).toContain('4 de 5 (80 %)');
    expect(rows[1].querySelector('.noisy')?.getAttribute('title')).toContain('falso positivo');
    // Too few signals to call a term noisy, and a dash while nothing has fired.
    const component = fixture.componentInstance;
    expect(component.isNoisy(buildTerm(3, { signals: 2, falsePositives: 2 }))).toBe(false);
    expect(component.falsePositiveLabel(buildTerm(4))).toBe('—');
  });

  it('adds a term with the chosen severity and clears the box', () => {
    const component = fixture.componentInstance;
    component.pattern.set('Frase nueva');
    component.severity.set('MEDIUM');
    component.create();
    fixture.detectChanges();
    expect(created).toEqual([{ pattern: 'Frase nueva', severity: 'MEDIUM' }]);
    expect(component.pattern()).toBe('');
    expect(fixture.nativeElement.textContent).toContain('frase nueva');
  });

  it('pauses a term and deletes only after confirmation', async () => {
    const component = fixture.componentInstance;
    component.toggle(terms[0]);
    expect(toggled).toEqual([{ id: 1, enabled: false }]);

    confirmAnswer = false;
    await component.remove(terms[1]);
    expect(deleted).toEqual([]);

    confirmAnswer = true;
    await component.remove(terms[1]);
    fixture.detectChanges();
    expect(deleted).toEqual([2]);
    expect(fixture.nativeElement.querySelectorAll('tbody tr').length).toBe(1);
  });
});
