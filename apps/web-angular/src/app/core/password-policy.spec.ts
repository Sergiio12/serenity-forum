import { PASSWORD_IDENTITY_RULE, PASSWORD_RULE, passwordProblem } from './password-policy';

describe('passwordProblem — la regla compartida con la API', () => {
  it('acepta la forma de la regla', () => {
    expect(passwordProblem('Calma2026serena')).toBeNull();
  });

  it('dice la regla entera cuando la forma no llega', () => {
    expect(passwordProblem('cortA1')).toBe(PASSWORD_RULE);
    expect(passwordProblem('todominusculas1')).toBe(PASSWORD_RULE);
    expect(passwordProblem('TODOMAYUSCULAS1')).toBe(PASSWORD_RULE);
    expect(passwordProblem('SinNumerosAqui')).toBe(PASSWORD_RULE);
    expect(passwordProblem('A1' + 'x'.repeat(71))).toBe(PASSWORD_RULE);
  });

  it('rechaza la contraseña que lleva el nombre de la cuenta', () => {
    expect(passwordProblem('NubeTinta2026', { username: 'nube_tinta' })).toBe(PASSWORD_IDENTITY_RULE);
    expect(passwordProblem('nube_tinta2026X', { username: 'nube_tinta' })).toBe(PASSWORD_IDENTITY_RULE);
  });

  it('rechaza la que lleva el correo, con dominio y sin él', () => {
    expect(passwordProblem('Apuntesycafe2026X', { username: 'otra', email: 'apuntes_y_cafe@prueba.local' }))
      .toBe(PASSWORD_IDENTITY_RULE);
    expect(passwordProblem('Apuntesycafe2026X', { username: 'otra', email: 'apuntesycafe@prueba.local' }))
      .toBe(PASSWORD_IDENTITY_RULE);
  });

  it('los nombres de tres letras no son señal', () => {
    expect(passwordProblem('Banana2026serena', { username: 'ana', email: 'ana@prueba.local' })).toBeNull();
  });

  it('rechaza la contraseña construida con las piezas del correo', () => {
    expect(passwordProblem('Cafe2026apuntes', { username: 'otra', email: 'apuntesycafe@prueba.local' }))
      .toBe(PASSWORD_IDENTITY_RULE);
  });

  it('rechaza el nombre aunque el usuario lleve un dígito al final', () => {
    expect(passwordProblem('Anacardenal2026', { username: 'ana_cardenal_1' })).toBe(PASSWORD_IDENTITY_RULE);
  });

  it('cuatro letras que se cruzan por casualidad no son señal', () => {
    expect(passwordProblem('Navidad2026serena', { username: 'elena_navarro' })).toBeNull();
    expect(passwordProblem('Banana2026serena', { username: 'ana_luz' })).toBeNull();
  });

  it('sin identidad no hay nada que comparar', () => {
    expect(passwordProblem('Calma2026serena', {})).toBeNull();
    expect(passwordProblem('Calma2026serena', { username: null, email: null })).toBeNull();
  });
});
