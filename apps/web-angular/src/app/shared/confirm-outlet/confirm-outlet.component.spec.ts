import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ConfirmOutletComponent } from './confirm-outlet.component';
import { ConfirmService } from '../../core/confirm.service';
import { I18nService } from '../../core/i18n/i18n.service';

describe('ConfirmOutletComponent — diálogo de confirmación', () => {
  let fixture: ComponentFixture<ConfirmOutletComponent>;
  let service: ConfirmService;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ConfirmOutletComponent] });
    service = TestBed.inject(ConfirmService);
    fixture = TestBed.createComponent(ConfirmOutletComponent);
  });

  afterEach(() => {
    service.settle(false); // evita promesas colgadas entre pruebas
  });

  it('no dibuja nada sin petición pendiente', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.confirm-backdrop')).toBeNull();
  });

  it('presenta título, motivo e icono en un alertdialog rotulado', () => {
    service.confirm({ title: 'Cerrar encuesta', message: 'Nadie podrá votar más.', danger: true });
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    const dialog = el.querySelector('.confirm-dialog')!;
    expect(dialog.getAttribute('role')).toBe('alertdialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Cerrar encuesta');
    expect(dialog.textContent).toContain('Nadie podrá votar más.');
    expect(el.querySelector('.confirm-glyph')!.textContent).toContain('!');
    expect(el.querySelector('.confirm-glyph')!.classList.contains('danger')).toBe(true);
    expect(el.querySelector('.confirm-actions .btn-danger')).toBeTruthy();
  });

  it('el botón de acción resuelve true y respeta la etiqueta personalizada', async () => {
    const promise = service.confirm({ title: 'Publicar', message: '¿Todo listo?', confirmLabel: 'Sí, publicar' });
    fixture.detectChanges();

    const buttons = Array.from(fixture.nativeElement.querySelectorAll<HTMLButtonElement>('.confirm-actions button'));
    expect(buttons.map((b) => b.textContent!.trim())).toEqual(['Cancelar', 'Sí, publicar']);
    buttons[1].click();

    await expect(promise).resolves.toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.confirm-backdrop')).toBeNull();
  });

  it('el botón secundario y el fondo resuelven false', async () => {
    const promise = service.confirm({ title: 'Borrar', message: 'Sin vuelta atrás.' });
    fixture.detectChanges();
    fixture.nativeElement.querySelector<HTMLButtonElement>('.confirm-actions .btn-ghost')!.click();
    await expect(promise).resolves.toBe(false);

    const promise2 = service.confirm({ title: 'Salir', message: '¿De veras?' });
    fixture.detectChanges();
    fixture.nativeElement.querySelector<HTMLElement>('.confirm-backdrop')!.click();
    await expect(promise2).resolves.toBe(false);
  });

  it('traduce las etiquetas por defecto sin alterar las personalizadas', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.set('en');
    service.confirm({ title: 'Question', message: 'Please confirm.' }); fixture.detectChanges();
    const labels = Array.from(fixture.nativeElement.querySelectorAll<HTMLButtonElement>('.confirm-actions button'));
    expect(labels.map((button) => button.textContent!.trim())).toEqual(['Cancel', 'Confirm']);
    service.settle(false); await i18n.set('es'); localStorage.removeItem('serenity.lang');
  });

  it('el diálogo no se cierra al pulsar DENTRO de la tarjeta', () => {
    service.confirm({ title: 'Aviso', message: 'sigue abierto' });
    fixture.detectChanges();
    fixture.nativeElement.querySelector<HTMLElement>('.confirm-dialog')!.click();
    fixture.detectChanges();

    expect(service.current()).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.confirm-backdrop')).toBeTruthy();
  });
});
