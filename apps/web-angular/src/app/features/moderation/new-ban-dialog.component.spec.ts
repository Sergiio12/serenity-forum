import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { Ban } from '../../core/models/api.models';
import { FeedbackService } from '../../core/feedback.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { NewBanDialogComponent } from './new-ban-dialog.component';

describe('NewBanDialogComponent', () => {
  let fixture: ComponentFixture<NewBanDialogComponent>;
  let toasts: string[];
  let calls: Array<{ username: string; reason: string; duration: number | null }>;
  let answer: () => ReturnType<ModerationApi['banUser']>;

  const ban = { id: 3, username: 'tormenta', reason: 'Spam', remainingSeconds: -1, expiresAt: null } as unknown as Ban;

  beforeEach(() => {
    toasts = [];
    calls = [];
    answer = () => of(ban);
    TestBed.configureTestingModule({
      imports: [NewBanDialogComponent],
      providers: [
        { provide: FeedbackService, useValue: { error: (message: string) => toasts.push(message) } },
        { provide: ModerationApi, useValue: {
          banUser: (username: string, reason: string, duration: number | null) => {
            calls.push({ username, reason, duration });
            return answer();
          },
        } },
      ],
    });
    fixture = TestBed.createComponent(NewBanDialogComponent);
  });

  const open = (target = ''): NewBanDialogComponent => {
    fixture.componentRef.setInput('initialTarget', target);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('arranca con el usuario que le dan y permanente por defecto', () => {
    const dialog = open('autor1');
    expect(dialog.target()).toBe('autor1');
    expect(dialog.permanent()).toBe(true);
    expect(dialog.computedDurationSeconds()).toBeNull();
  });

  it('sin usuario o sin motivo no viaja nada y lo dice', () => {
    const dialog = open();
    dialog.create();
    expect(calls).toEqual([]);
    expect(toasts).toEqual(['Indica el usuario y el motivo de la sanción.']);
  });

  it('con duración limitada pero vacía tampoco: una duración en blanco no es «permanente»', () => {
    const dialog = open('autor1');
    dialog.reason.set('Spam reiterado');
    dialog.permanent.set(false);
    dialog.create();
    expect(calls).toEqual([]);
    expect(toasts).toEqual(['Con duración limitada, indica días, horas, minutos o segundos.']);
  });

  it('un atajo rellena los campos y la sanción viaja con esos segundos; después avisa de que existe', () => {
    const dialog = open('autor1');
    const created: Ban[] = [];
    dialog.created.subscribe((value) => created.push(value));
    dialog.reason.set('  Spam reiterado  ');
    dialog.applyDuration({ label: '24 h', days: 1, hours: 0, minutes: 0, seconds: 0 });
    dialog.hours.set(2);

    dialog.create();

    expect(calls).toEqual([{ username: 'autor1', reason: 'Spam reiterado', duration: 86_400 + 7_200 }]);
    expect(created).toEqual([ban]);
    expect(dialog.banning()).toBe(false);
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

  it('si la API rechaza la sanción, el diálogo sigue abierto con su mensaje', () => {
    const dialog = open('autor1');
    answer = () => throwError(() => ({ error: { message: 'Ese miembro ya está sancionado.' } }));
    dialog.reason.set('Spam');
    dialog.create();
    expect(toasts).toEqual(['Ese miembro ya está sancionado.']);
    expect(dialog.banning()).toBe(false);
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
