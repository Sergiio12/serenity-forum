import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ReportDialogComponent, ReportSubmission } from './report-dialog.component';
import { I18nService } from '../../core/i18n/i18n.service';

describe('ReportDialogComponent — denuncia compartida', () => {
  let fixture: ComponentFixture<ReportDialogComponent>;
  let submissions: ReportSubmission[];
  let cancelled: number;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ReportDialogComponent] });
    fixture = TestBed.createComponent(ReportDialogComponent);
    fixture.componentRef.setInput('title', 'Denunciar mensaje');
    submissions = [];
    cancelled = 0;
    fixture.componentInstance.submitted.subscribe((report) => submissions.push(report));
    fixture.componentInstance.cancelled.subscribe(() => cancelled++);
    fixture.detectChanges();
  });

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;

  afterEach(() => TestBed.inject(I18nService).set('es'));

  it('los motivos del catálogo (tk) y el título del padre se traducen al cambiar de idioma (B-44)', async () => {
    await TestBed.inject(I18nService).set('en');
    fixture.detectChanges();

    const labels = Array.from(element().querySelectorAll('.report-category-label')).map((chip) => chip.textContent!.trim());
    expect(labels).toEqual(['Breaks the rules', 'Spam or advertising', "I'm worried about this person"]);
    expect(element().querySelector('[role="dialog"]')!.getAttribute('aria-label')).toBe('Report post');
    expect(element().querySelector('.muted')!.textContent).toContain('The moderation team will review it.');
  });

  it('ofrece los tres motivos de siempre y arranca en «rompe las normas»', () => {
    const chips = Array.from(element().querySelectorAll<HTMLButtonElement>('.report-category'));
    expect(chips.map((chip) => chip.querySelector('.report-category-label')!.textContent!.trim()))
      .toEqual(['Rompe las normas', 'Spam o publicidad', 'Me preocupa esta persona']);
    expect(chips[0].getAttribute('aria-checked')).toBe('true');
    expect(element().querySelector('[role="dialog"]')!.getAttribute('aria-label')).toBe('Denunciar mensaje');
    expect(element().querySelector('textarea')!.getAttribute('maxlength')).toBe('400');
  });

  it('no envía un motivo de menos de 5 caracteres: lo dice junto al campo', () => {
    fixture.componentInstance.onReasonInput('mal');
    fixture.componentInstance.submit();
    fixture.detectChanges();

    expect(submissions).toEqual([]);
    const alert = element().querySelector('[role="alert"]');
    expect(alert!.textContent).toContain('al menos 5 caracteres');
    expect(element().querySelector('textarea')!.getAttribute('aria-invalid')).toBe('true');
    expect(element().querySelector('textarea')!.getAttribute('aria-describedby')).toBe(alert!.id);

    // Writing enough clears the message without another click.
    fixture.componentInstance.onReasonInput('insulta a otra persona');
    fixture.detectChanges();
    expect(element().querySelector('[role="alert"]')).toBeNull();
  });

  it('traduce el mensaje de validación también en inglés', async () => {
    await TestBed.inject(I18nService).set('en');
    fixture.componentInstance.onReasonInput('bad'); fixture.componentInstance.submit(); fixture.detectChanges();
    expect(element().querySelector('[role="alert"]')?.textContent).toContain('at least 5 characters');
  });

  it('anuncia un fallo del servidor dentro del diálogo y lo descarta al editar o volver a enviar', () => {
    const edited = jest.fn();
    fixture.componentInstance.edited.subscribe(edited);
    fixture.componentRef.setInput('serverError', 'No se pudo enviar. Inténtalo de nuevo.'); fixture.detectChanges();
    const alert = element().querySelector<HTMLElement>('.report-error')!;
    const textarea = element().querySelector('textarea')!;
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('Inténtalo de nuevo');
    expect(textarea.getAttribute('aria-describedby')).toBe(alert.id);
    expect(textarea.getAttribute('aria-invalid')).toBe('false'); // un 503 no invalida el campo
    fixture.componentInstance.onReasonInput('Motivo suficiente');
    expect(edited).toHaveBeenCalledTimes(1);
    fixture.componentInstance.selectCategory('SPAM');
    expect(edited).toHaveBeenCalledTimes(2);
    fixture.componentInstance.submit();
    expect(edited).toHaveBeenCalledTimes(3);
    fixture.componentRef.setInput('serverError', null); fixture.detectChanges();
    expect(element().querySelector('.report-error')).toBeNull();
    expect(textarea.getAttribute('aria-describedby')).toBeNull();
  });

  it('no altera ni vuelve a enviar el motivo mientras la denuncia está en curso', () => {
    fixture.componentInstance.onReasonInput('Un motivo que ya se está enviando');
    fixture.componentRef.setInput('busy', true); fixture.detectChanges();
    const textarea = element().querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea.readOnly).toBe(true);
    expect(Array.from(element().querySelectorAll<HTMLButtonElement>('.report-category')).every((button) => button.disabled)).toBe(true);
    fixture.componentInstance.onReasonInput('Intento de cambio durante el envío');
    fixture.componentInstance.selectCategory('SPAM');
    fixture.componentInstance.submit();
    expect(submissions).toEqual([]);
    expect(fixture.componentInstance.reason()).toBe('Un motivo que ya se está enviando');
    expect(fixture.componentInstance.category()).toBe('RULE_BREAK');
    expect(textarea.value).toBe('Un motivo que ya se está enviando');
    expect(element().querySelector('.report-pending')?.textContent).toContain('seguirá enviándose');
    expect(element().querySelector('.report-actions .btn-ghost')?.textContent).toContain('Cerrar');
  });

  it('emite motivo recortado y categoría elegida; cancelar avisa al padre', () => {
    const chips = Array.from(element().querySelectorAll<HTMLButtonElement>('.report-category'));
    chips[2].click();
    fixture.componentInstance.onReasonInput('  Habla de hacerse daño y nadie le contesta.  ');
    fixture.componentInstance.submit();

    expect(submissions).toEqual([{ reason: 'Habla de hacerse daño y nadie le contesta.', category: 'CONCERN' }]);

    (element().querySelector('.modal-backdrop') as HTMLElement).click();
    expect(cancelled).toBe(1);
  });

  it('un clic dentro de la tarjeta no cierra; Escape desde cualquier campo sí (paridad de teclado)', () => {
    (element().querySelector('.modal-card') as HTMLElement).click();
    expect(cancelled).toBe(0);

    const textarea = element().querySelector('textarea') as HTMLTextAreaElement;
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(cancelled).toBe(1);
  });
});
