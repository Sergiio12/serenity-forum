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

    // Writing enough clears the message without another click.
    fixture.componentInstance.onReasonInput('insulta a otra persona');
    fixture.detectChanges();
    expect(element().querySelector('[role="alert"]')).toBeNull();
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
