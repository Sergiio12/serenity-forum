import { FeedbackService } from './feedback.service';

describe('FeedbackService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('queues cards with the duration of their severity', () => {
    const service = new FeedbackService();

    service.success('Mensaje publicado');
    service.error('No se pudo publicar');
    service.critical('Sesión cerrada por seguridad');

    expect(service.messages()).toHaveLength(3);
    expect(service.messages()[0].kind).toBe('success');
    expect(service.messages()[2].duration).toBe(0);
  });

  it('collapses repeated cards inside the dedupe window', () => {
    const service = new FeedbackService();

    service.error('Fallo de red');
    service.error('Fallo de red');
    jest.advanceTimersByTime(2100);
    service.error('Fallo de red');

    expect(service.messages()).toHaveLength(2);
  });

  it('auto-dismisses after the kind duration and keeps critical ones', () => {
    const service = new FeedbackService();
    service.info('Aviso');
    service.critical('Grave');

    jest.advanceTimersByTime(4100);
    expect(service.messages()).toHaveLength(1);
    expect(service.messages()[0].kind).toBe('critical');

    service.dismiss(service.messages()[0].id);
    expect(service.messages()).toHaveLength(0);
  });

  it('caps the queue, dropping the oldest non-critical card', () => {
    const service = new FeedbackService();
    for (let index = 0; index < 6; index += 1) {
      service.info(`Aviso ${index}`);
    }

    expect(service.messages()).toHaveLength(4);
    expect(service.messages()[0].message).toBe('Aviso 2');
  });

  it('keeps actionable notices until acted on unless a duration was explicitly supplied', () => {
    const service = new FeedbackService();
    let clicked = false;
    service.info('Sesión expirada', { actions: [{ label: 'Iniciar sesión', run: () => (clicked = true) }] });
    service.info('Otro aviso', { actions: [{ label: 'Abrir', run: () => {} }], duration: 2000 });
    jest.advanceTimersByTime(6000);
    expect(service.messages()).toHaveLength(1);
    const card = service.messages()[0];
    expect(card.duration).toBe(0);
    service.act(card.id, card.actions[0]);
    expect(clicked).toBe(true);
    expect(service.messages()).toHaveLength(0);
  });

  it('pauses the remaining time while the tray has focus or the pointer, including newly added notices', () => {
    const service = new FeedbackService();
    service.success('Primero');
    jest.advanceTimersByTime(1200);
    service.pause('focus');
    service.pause('pointer');
    service.info('Segundo');
    jest.advanceTimersByTime(10000);
    expect(service.messages()).toHaveLength(2);
    service.resume('focus');
    jest.advanceTimersByTime(10000);
    expect(service.messages()).toHaveLength(2);
    service.resume('pointer');
    jest.advanceTimersByTime(1999);
    expect(service.messages()).toHaveLength(2);
    jest.advanceTimersByTime(1);
    expect(service.messages().map((card) => card.message)).toEqual(['Segundo']);
    jest.advanceTimersByTime(2000);
    expect(service.messages()).toHaveLength(0);
  });

  it('does not remove the notice being read when a burst arrives; bounds the queue after leaving', () => {
    const service = new FeedbackService();
    service.pause('focus');
    for (let index = 0; index < 6; index += 1) { service.info(`Aviso ${index}`); }
    expect(service.messages()).toHaveLength(6);
    service.resume('focus');
    expect(service.messages().map((card) => card.message)).toEqual(['Aviso 2', 'Aviso 3', 'Aviso 4', 'Aviso 5']);
    jest.advanceTimersByTime(4100);
    expect(service.messages()).toHaveLength(0);
  });

  it('clear removes held timers and does not keep later notices paused', () => {
    const service = new FeedbackService();
    service.pause('focus'); service.warning('Antiguo'); service.clear();
    service.success('Nuevo');
    jest.advanceTimersByTime(3300);
    expect(service.messages()).toHaveLength(0);
  });

  it('releases a stale pointer hold when the last notice is dismissed', () => {
    const service = new FeedbackService();
    service.info('Persistente', { duration: 0 }); service.pause('pointer');
    service.dismiss(service.messages()[0].id);
    expect(service.paused()).toBe(false);
    service.success('Posterior'); jest.advanceTimersByTime(3300);
    expect(service.messages()).toHaveLength(0);
  });
});
