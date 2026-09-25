/** Icon of each board by slug, shared by the index, the board page and the editor. */
const BOARD_ICONS: Record<string, string> = {
  news: 'megaphone',
  changes: 'gear',
  ansiedad: 'heart',
  animo: 'heart',
  autoestima: 'heart',
  habitos: 'heart',
  desahogo: 'heart',
  relaciones: 'heart',
  estudios: 'book',
  presentaciones: 'users',
  'off-topic': 'message',
  juegos: 'message',
  creatividad: 'message',
  guias: 'book',
  sugerencias: 'star',
  normas: 'shield',
};

/** The icon of a board; boards without one get the heart of the community. */
export function boardIcon(slug: string | null | undefined): string {
  return (slug && BOARD_ICONS[slug]) || 'heart';
}
