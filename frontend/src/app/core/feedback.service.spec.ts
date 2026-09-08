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

  it('runs the action of a card and closes it', () => {
    const service = new FeedbackService();
    let clicked = false;
    service.info('Sesión expirada', { actions: [{ label: 'Iniciar sesión', run: () => (clicked = true) }] });

    const card = service.messages()[0];
    service.act(card.id, card.actions[0]);

    expect(clicked).toBe(true);
    expect(service.messages()).toHaveLength(0);
  });
});
