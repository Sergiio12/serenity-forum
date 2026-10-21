import { problemMessage, problemOf, problemStatus, retryAfterSeconds } from './problem-detail';

const httpError = (status: number, body: unknown) => ({ status, error: body });

describe('problem-detail — lectura de errores RFC 7807 del API', () => {
  it('prefiere la primera entrada de errors[] al detail genérico de validación', () => {
    const error = httpError(400, {
      detail: 'La petición contiene campos inválidos.',
      errors: ['title: el título debe tener entre 5 y 150 caracteres', 'content: el mensaje debe tener entre 10 y 20000 caracteres'],
    });
    expect(problemMessage(error, 'No se pudo publicar.')).toBe('El título debe tener entre 5 y 150 caracteres.');
  });

  it('conserva el campo cuando el mensaje por defecto de Bean Validation no lo nombra', () => {
    const error = httpError(400, { detail: 'La petición contiene campos inválidos.', errors: ['poll.options[1]: no debe estar vacío'] });
    expect(problemMessage(error, 'x')).toBe('No debe estar vacío (poll.options[1]).');
  });

  it('usa detail cuando no hay errores de campo y respeta su puntuación', () => {
    expect(problemMessage(httpError(400, { detail: 'Un hilo admite como máximo 5 etiquetas.' }), 'x'))
      .toBe('Un hilo admite como máximo 5 etiquetas.');
    expect(problemMessage(httpError(404, { detail: 'Foro no encontrado: nada' }), 'x')).toBe('Foro no encontrado: nada');
  });

  it('cae al texto de reserva sin cuerpo, con cuerpo de texto o con listas vacías', () => {
    expect(problemMessage(new Error('boom'), 'Sin conexión.')).toBe('Sin conexión.');
    expect(problemMessage(httpError(502, '<html>Bad gateway</html>'), 'Sin conexión.')).toBe('Sin conexión.');
    expect(problemMessage(httpError(400, { detail: '  ', errors: ['', '  '] }), 'Sin conexión.')).toBe('Sin conexión.');
    expect(problemMessage(null, 'Sin conexión.')).toBe('Sin conexión.');
  });

  it('un 429 con Retry-After dice cuándo volver a intentarlo, en la escala que toque', () => {
    const limited = (seconds: string | null, status = 429) => ({
      status,
      error: { status, detail: 'Estás escribiendo demasiado deprisa' },
      headers: { get: (name: string) => (name === 'Retry-After' ? seconds : null) },
    });
    expect(problemMessage(limited('45'), 'x')).toBe(
      'Estás escribiendo demasiado deprisa. Podrás volver a intentarlo en 45 segundos.',
    );
    expect(problemMessage(limited('60'), 'x')).toContain('en un minuto.');
    expect(problemMessage(limited('150'), 'x')).toContain('en unos 3 minutos.');
    expect(problemMessage(limited('3600'), 'x')).toContain('en una hora.');
    expect(problemMessage(limited('7000'), 'x')).toContain('en unas 2 horas.');
    expect(problemMessage(limited('86400'), 'x')).toContain('mañana.');
    // No header, a date instead of seconds, or another status: the sentence stays as the API wrote it.
    expect(problemMessage(limited(null), 'x')).toBe('Estás escribiendo demasiado deprisa');
    expect(problemMessage(limited('Wed, 21 Oct 2026 07:28:00 GMT'), 'x')).toBe('Estás escribiendo demasiado deprisa');
    expect(problemMessage(limited('45', 400), 'x')).toBe('Estás escribiendo demasiado deprisa');
    expect(retryAfterSeconds(limited('45'))).toBe(45);
    expect(retryAfterSeconds({ status: 429 })).toBe(0);
  });

  it('expone el documento y el estado HTTP para quien necesite decidir por código', () => {
    const error = httpError(404, { detail: 'Foro no encontrado: nada' });
    expect(problemOf(error)).toEqual({ detail: 'Foro no encontrado: nada' });
    expect(problemStatus(error)).toBe(404);
    expect(problemOf(new Error('x'))).toBeNull();
    expect(problemStatus(new Error('x'))).toBe(0);
  });
});
