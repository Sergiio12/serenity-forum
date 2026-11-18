import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ConfirmService } from './confirm.service';

describe('ConfirmService', () => {
  it('holds a pending request and settles it with the answer', async () => {
    const service = TestBed.inject(ConfirmService);
    const pending = service.confirm({ title: 'Borrar', message: '¿Seguro?' });

    const current = service.current();
    expect(current).not.toBeNull();
    expect(current?.title).toBe('Borrar');
    expect(current?.danger).toBeUndefined();

    service.settle(true);
    await expect(pending).resolves.toBe(true);
    expect(service.current()).toBeNull();
  });

  it('does not replace or orphan the first question when another arrives', async () => {
    const service = TestBed.inject(ConfirmService);
    const first = service.confirm({ title: 'Eliminar mensaje', message: '¿Seguro?' });
    const second = service.confirm({ title: 'Cerrar denuncias', message: '¿Seguro?' });
    await expect(second).resolves.toBe(false);
    expect(service.current()?.title).toBe('Eliminar mensaje');
    service.settle(true);
    await expect(first).resolves.toBe(true);
    expect(service.current()).toBeNull();
  });

  it('resolves false when dismissed', async () => {
    const service = TestBed.inject(ConfirmService);
    const pending = service.confirm({ title: 'Salir', message: '¿Cerrar?', danger: true });

    service.settle(false);
    await expect(pending).resolves.toBe(false);
  });
  it('cancela solo la pregunta asociada al ámbito que se invalidó', async () => {
    const service = TestBed.inject(ConfirmService);
    const controller = new AbortController();
    const pending = service.confirm({ title: 'Datos privados', message: '¿Seguro?' }, {
      isCurrent: () => !controller.signal.aborted, signals: [controller.signal],
    });
    controller.abort();
    await expect(pending).resolves.toBe(false);
    expect(service.current()).toBeNull();
    const next = service.confirm({ title: 'Otra acción', message: '¿Seguro?' });
    controller.abort();
    expect(service.current()?.title).toBe('Otra acción');
    service.settle(true);
    await expect(next).resolves.toBe(true);
  });

  it('oculta y no confirma una pregunta obsoleta incluso antes de procesar su cancelación', async () => {
    const service = TestBed.inject(ConfirmService);
    const allowed = signal(true);
    const pending = service.confirm({ title: 'Cuenta anterior', message: 'Dato privado' }, { isCurrent: allowed });
    allowed.set(false);
    expect(service.current()).toBeNull();
    service.settle(true);
    await expect(pending).resolves.toBe(false);
  });

  it('no abre una pregunta cuando su señal ya se canceló', async () => {
    const service = TestBed.inject(ConfirmService);
    const controller = new AbortController();
    controller.abort();
    await expect(service.confirm({ title: 'Anterior', message: '¿Seguro?' }, {
      isCurrent: () => true, signals: [controller.signal],
    })).resolves.toBe(false);
    expect(service.current()).toBeNull();
  });

});
