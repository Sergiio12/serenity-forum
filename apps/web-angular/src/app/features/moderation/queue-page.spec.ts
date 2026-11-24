import { queueRecoveryPage } from './queue-page';

describe('queueRecoveryPage', () => {
  it('salta directamente a la última página existente', () => {
    expect(queueRecoveryPage({ items: [], totalPages: 3 }, 8)).toBe(2);
    expect(queueRecoveryPage({ items: [], totalPages: 1 }, 3)).toBe(0);
  });

  it('vuelve a cero si la cola se vació por completo', () => {
    expect(queueRecoveryPage({ items: [], totalPages: 0 }, 4)).toBe(0);
    expect(queueRecoveryPage({ items: [], totalPages: 0 }, 0)).toBeNull();
  });

  it('no vuelve a pedir una página válida o una respuesta con elementos', () => {
    expect(queueRecoveryPage({ items: [], totalPages: 3 }, 2)).toBeNull();
    expect(queueRecoveryPage({ items: ['todavía existe'], totalPages: 1 }, 2)).toBeNull();
  });
});
