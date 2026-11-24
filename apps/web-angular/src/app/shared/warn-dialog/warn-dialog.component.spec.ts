import { ComponentFixture, TestBed } from '@angular/core/testing';

import { WarnDialogComponent, WarnSubmission } from './warn-dialog.component';

describe('WarnDialogComponent — aviso formal compartido', () => {
  let fixture: ComponentFixture<WarnDialogComponent>;
  let submissions: WarnSubmission[];
  let cancelled: number;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [WarnDialogComponent] });
    fixture = TestBed.createComponent(WarnDialogComponent);
    fixture.componentRef.setInput('username', 'nube_tinta');
    submissions = [];
    cancelled = 0;
    fixture.componentInstance.submitted.subscribe((warning) => submissions.push(warning));
    fixture.componentInstance.cancelled.subscribe(() => cancelled++);
    fixture.detectChanges();
  });

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;

  it('usa la misma escalera de puntos que la consola y el tope de 300 caracteres de la API', () => {
    const chips = Array.from(element().querySelectorAll<HTMLButtonElement>('.choice-chip'));
    expect(chips.map((chip) => chip.textContent!.trim())).toEqual(['1', '2', '3', '5']);
    expect(chips[1].getAttribute('aria-checked')).toBe('true');
    expect(element().querySelector('textarea')!.getAttribute('maxlength')).toBe('300');
    expect(element().querySelector('h3')!.textContent).toContain('Avisar a nube_tinta');
  });

  it('exige un motivo legible antes de emitir y lo dice junto al campo', () => {
    fixture.componentInstance.submit();
    fixture.detectChanges();

    expect(submissions).toEqual([]);
    expect(element().querySelector('[role="alert"]')!.textContent).toContain('al menos 5 caracteres');
  });

  it('conserva el contenido enviado sin permitir editarlo ni volver a emitir mientras espera', () => {
    fixture.componentInstance.onReasonInput('Un aviso que ya se está enviando');
    fixture.componentRef.setInput('busy', true); fixture.detectChanges();
    const input = element().querySelector('textarea') as HTMLTextAreaElement;
    expect(input.readOnly).toBe(true);
    expect(Array.from(element().querySelectorAll<HTMLButtonElement>('.choice-chip')).every((chip) => chip.disabled)).toBe(true);
    fixture.componentInstance.submit();
    expect(submissions).toEqual([]);
    expect(input.value).toBe('Un aviso que ya se está enviando');
  });

  it('emite motivo y puntos elegidos; el padre decide a quién y si confirma', () => {
    const chips = Array.from(element().querySelectorAll<HTMLButtonElement>('.choice-chip'));
    chips[3].click();
    fixture.componentInstance.onReasonInput(' Reincide tras el primer aviso. ');
    fixture.componentInstance.submit();

    expect(submissions).toEqual([{ reason: 'Reincide tras el primer aviso.', points: 5 }]);

    (element().querySelector('.btn-ghost') as HTMLElement).click();
    expect(cancelled).toBe(1);
  });
});
