import { ActivatedRouteSnapshot } from '@angular/router';

import { skipMessageViewTransition } from './route-transition';

const route = (...segments: string[]): ActivatedRouteSnapshot => ({
  firstChild: { url: segments.map((path) => ({ path })) },
}) as unknown as ActivatedRouteSnapshot;

describe('Transiciones de rutas privadas', () => {
  it.each([
    [route('mensajes', '123'), route('mensajes', '456')],
    [route('mensajes'), route('t', '7')],
    [route('busqueda'), route('mensajes', 'nueva')],
  ])('omite el fundido cuando se entra, sale o cambia de mensajes', async (from, to) => {
    const transition = { ready: Promise.resolve(), skipTransition: jest.fn() };
    skipMessageViewTransition(from, to, transition);
    await transition.ready;
    expect(transition.skipTransition).toHaveBeenCalledTimes(1);
  });

  it('conserva el fundido en las rutas públicas', async () => {
    const transition = { ready: Promise.resolve(), skipTransition: jest.fn() };
    skipMessageViewTransition(route('t', 'mensajes'), route('busqueda'), transition);
    await transition.ready;
    expect(transition.skipTransition).not.toHaveBeenCalled();
  });
});
