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

  it('resolves false when dismissed', async () => {
    const service = TestBed.inject(ConfirmService);
    const pending = service.confirm({ title: 'Salir', message: '¿Cerrar?', danger: true });

    service.settle(false);
    await expect(pending).resolves.toBe(false);
  });
});
