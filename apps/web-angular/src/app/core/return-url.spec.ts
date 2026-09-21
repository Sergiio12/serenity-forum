import { afterLoginUrl, safeReturnUrl } from './return-url';

/**
 * The login page is the one place a crafted link could bounce a member to a
 * foreign site right after typing their password. Only in-app paths pass.
 */
describe('safeReturnUrl — vuelta segura tras entrar', () => {
  it('acepta rutas internas con consulta y fragmento', () => {
    expect(safeReturnUrl('/t/abc?page=2#post-xyz')).toBe('/t/abc?page=2#post-xyz');
    expect(safeReturnUrl('/vigilados')).toBe('/vigilados');
    expect(safeReturnUrl('  /mensajes/9  ')).toBe('/mensajes/9');
  });

  it('rechaza destinos externos y trucos de redirección abierta', () => {
    expect(safeReturnUrl('https://evil.example/')).toBeNull();
    expect(safeReturnUrl('//evil.example/')).toBeNull();
    expect(safeReturnUrl('/\\evil.example')).toBeNull();
    expect(safeReturnUrl('javascript:alert(1)')).toBeNull();
    expect(safeReturnUrl('/t/abc\nSet-Cookie: x')).toBeNull();
    expect(safeReturnUrl('vigilados')).toBeNull();
  });

  it('no vuelve a las páginas de acceso: evitaría un bucle', () => {
    expect(safeReturnUrl('/login')).toBeNull();
    expect(safeReturnUrl('/login?returnUrl=/x')).toBeNull();
    expect(safeReturnUrl('/register/')).toBeNull();
    expect(safeReturnUrl('/loginera')).toBe('/loginera');
  });

  it('sin destino, o con uno inválido, se va a la portada', () => {
    expect(afterLoginUrl(null)).toBe('/');
    expect(afterLoginUrl(undefined)).toBe('/');
    expect(afterLoginUrl('')).toBe('/');
    expect(afterLoginUrl('https://evil.example/')).toBe('/');
    expect(afterLoginUrl('/perfil')).toBe('/perfil');
  });
});
