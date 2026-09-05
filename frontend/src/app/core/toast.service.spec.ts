import { ToastService } from './toast.service';

describe('ToastService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('stacks toasts and dismisses them after their timeout', () => {
    const service = new ToastService();

    service.info('Mensaje publicado');
    service.error('No se pudo publicar');

    expect(service.toasts()).toHaveLength(2);
    expect(service.toasts()[1].tone).toBe('error');

    jest.advanceTimersByTime(3600);
    expect(service.toasts()).toHaveLength(1);

    jest.advanceTimersByTime(3000);
    expect(service.toasts()).toHaveLength(0);
  });

  it('allows manual dismissal', () => {
    const service = new ToastService();
    service.info('Hola');
    const id = service.toasts()[0].id;

    service.dismiss(id);

    expect(service.toasts()).toHaveLength(0);
  });
});
