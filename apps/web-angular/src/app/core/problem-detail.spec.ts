import { problemMessage, problemOf, problemStatus } from './problem-detail';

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

  it('expone el documento y el estado HTTP para quien necesite decidir por código', () => {
    const error = httpError(404, { detail: 'Foro no encontrado: nada' });
    expect(problemOf(error)).toEqual({ detail: 'Foro no encontrado: nada' });
    expect(problemStatus(error)).toBe(404);
    expect(problemOf(new Error('x'))).toBeNull();
    expect(problemStatus(new Error('x'))).toBe(0);
  });
});
