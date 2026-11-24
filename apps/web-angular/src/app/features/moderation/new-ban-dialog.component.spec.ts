import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FeedbackService } from '../../core/feedback.service';
import { NewBanDialogComponent, NewBanDraft, NewBanSubmission } from './new-ban-dialog.component';

describe('NewBanDialogComponent', () => {
  let fixture: ComponentFixture<NewBanDialogComponent>;
  let toasts: string[];
  let submitted: NewBanSubmission[];

  beforeEach(() => {
    toasts = [];
    submitted = [];
    TestBed.configureTestingModule({
      imports: [NewBanDialogComponent],
      providers: [{ provide: FeedbackService, useValue: { error: (message: string) => toasts.push(message) } }],
    });
    fixture = TestBed.createComponent(NewBanDialogComponent);
    fixture.componentInstance.submitted.subscribe((value) => submitted.push(value));
  });

  const open = (target = '', draft: NewBanDraft | null = null): NewBanDialogComponent => {
    fixture.componentRef.setInput('initialTarget', target);
    fixture.componentRef.setInput('initialDraft', draft);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('arranca con el usuario que le dan y permanente por defecto', () => {
    const dialog = open('autor1');
    expect(dialog.target()).toBe('autor1');
    expect(dialog.permanent()).toBe(true);
    expect(dialog.computedDurationSeconds()).toBeNull();
  });

  it('sin usuario o sin motivo no envía nada y lo dice', () => {
    const dialog = open();
    dialog.create();
    expect(submitted).toEqual([]);
    expect(toasts).toEqual(['Indica el usuario y el motivo de la sanción.']);
  });

  it('una duración limitada vacía no se interpreta como permanente', () => {
    const dialog = open('autor1');
    dialog.reason.set('Spam reiterado');
    dialog.permanent.set(false);
    dialog.create();
    expect(submitted).toEqual([]);
    expect(toasts).toEqual(['Con duración limitada, indica días, horas, minutos o segundos.']);
  });

  it('entrega los datos y el borrador exacto a la consola, que se ocupa de enviarlos', () => {
    const dialog = open('autor1');
    dialog.reason.set('  Spam reiterado  ');
    dialog.applyDuration({ label: '24 h', days: 1, hours: 0, minutes: 0, seconds: 0 });
    dialog.hours.set(2);
    dialog.create();
    expect(submitted).toEqual([{
      target: 'autor1', reason: 'Spam reiterado', duration: 86_400 + 7_200,
      draft: { target: 'autor1', reason: '  Spam reiterado  ', permanent: false, days: 1, hours: 2, minutes: 0, seconds: 0 },
    }]);
  });

  it('bloquea el envío y protege los campos mientras la consola espera al servidor', async () => {
    const dialog = open('autor1');
    dialog.reason.set('Spam');
    dialog.permanent.set(false);
    fixture.componentRef.setInput('banning', true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    dialog.create();
    dialog.applyDuration({ label: '24 h', days: 1, hours: 0, minutes: 0, seconds: 0 });
    expect(submitted).toEqual([]);
    expect(dialog.days()).toBe(0);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector<HTMLInputElement>('#ban-target')!.readOnly).toBe(true);
    expect(root.querySelector<HTMLTextAreaElement>('#ban-reason')!.readOnly).toBe(true);
    expect(root.querySelector<HTMLInputElement>('input[type="checkbox"]')!.disabled).toBe(true);
    expect(Array.from(root.querySelectorAll<HTMLInputElement>('.duration-row input')).every((field) => field.readOnly)).toBe(true);
    expect(Array.from(root.querySelectorAll<HTMLButtonElement>('.duration-presets button')).every((button) => button.disabled)).toBe(true);
    expect(root.querySelector('[role="status"]')?.textContent).toContain('no cancela la solicitud');
    expect(root.querySelector('.ban-actions .btn-ghost')?.textContent).toContain('Cerrar');
  });

  it('recupera un borrador enviado que falló después de cerrar el diálogo', () => {
    const draft = { target: ' autor1 ', reason: 'texto privado', permanent: false, days: 1, hours: 2, minutes: 3, seconds: 4 };
    const dialog = open('', draft);
    expect(dialog.target()).toBe(' autor1 ');
    expect(dialog.reason()).toBe('texto privado');
    expect(dialog.computedDurationSeconds()).toBe(93_784);
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="status"]')?.textContent)
      .toContain('Revísalos antes de volver a enviar');
  });

  it('los campos numéricos leen el número que escribe el moderador', () => {
    const dialog = open('autor1');
    dialog.permanent.set(false);
    fixture.detectChanges();
    const days = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[aria-label="Días"]')!;
    days.value = '3';
    days.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(dialog.days()).toBe(3);
    expect(dialog.computedDurationSeconds()).toBe(3 * 86_400);
  });

  it('cancelar y pulsar la sombra avisan a la consola; un clic dentro de la tarjeta no', () => {
    const dialog = open();
    let cancelled = 0;
    dialog.cancelled.subscribe(() => cancelled++);
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLElement>('.modal-card')!.click();
    expect(cancelled).toBe(0);
    root.querySelector<HTMLElement>('.modal-backdrop')!.click();
    expect(cancelled).toBe(1);
  });
});
