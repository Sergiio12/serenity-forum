//! El lienzo: una rejilla de celdas sobre la que se dibuja la interfaz.
//!
//! # Por qué un lienzo y no `print!`
//!
//! Una interfaz que escribe directamente a la salida no se puede probar: para
//! saber si pintó bien hay que mirarla. Un lienzo separa las dos mitades —decidir
//! qué celda lleva qué carácter es una función pura, y volcarlo al terminal es un
//! paso aparte—, así que el dibujo se comprueba celda a celda en las pruebas y lo
//! único que queda sin cubrir es el volcado, que es mecánico.
//!
//! # Sobre el ancho de los caracteres
//!
//! [`display_width`] cuenta el ancho en columnas de terminal. Cubre bien lo que
//! esta interfaz dibuja —ASCII y castellano con acentos precompuestos— y trata
//! las marcas combinantes como ancho cero. **No** cubre los glifos de ancho doble
//! (chino, japonés, coreano) ni los emojis: se contarían como una columna cuando
//! ocupan dos y el texto se desbordaría. Se deja así a conciencia, porque
//! implementar la tabla completa de anchos de Unicode sin dependencias externas
//! sería más código del que merece un caso que esta consola no produce.

/// Negro ANSI.
pub const BLACK: u8 = 0;
/// Rojo ANSI.
pub const RED: u8 = 1;
/// Verde ANSI.
pub const GREEN: u8 = 2;
/// Amarillo ANSI.
pub const YELLOW: u8 = 3;
/// Azul ANSI.
pub const BLUE: u8 = 4;
/// Magenta ANSI.
pub const RED_PURPLE: u8 = 5;
/// Cian ANSI.
pub const CYAN: u8 = 6;
/// Blanco ANSI (gris claro en la mayoría de terminales).
pub const WHITE: u8 = 7;
/// Negro brillante: el gris con el que se dibujan los elementos secundarios.
pub const BRIGHT_BLACK: u8 = 8;
/// Rojo brillante.
pub const BRIGHT_RED: u8 = 9;
/// Verde brillante.
pub const BRIGHT_GREEN: u8 = 10;
/// Amarillo brillante.
pub const BRIGHT_YELLOW: u8 = 11;
/// Azul brillante.
pub const BRIGHT_BLUE: u8 = 12;
/// Magenta brillante.
pub const BRIGHT_RED_PURPLE: u8 = 13;
/// Cian brillante.
pub const BRIGHT_CYAN: u8 = 14;
/// Blanco brillante.
pub const BRIGHT_WHITE: u8 = 15;

/// Un color de primer o segundo plano.
///
/// Se limita a lo que cualquier terminal entiende: los dieciséis colores con
/// nombre y la paleta de 256. Nada de color verdadero de 24 bits, porque un
/// terminal que no lo soporte mostraría basura y no hay forma de preguntarle sin
/// escribirle secuencias y leer su respuesta.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Color {
    /// El color por defecto del terminal. Se respeta a propósito: quien usa un
    /// tema claro no quiere una consola que le imponga fondo negro.
    #[default]
    Default,
    /// Uno de los dieciséis colores ANSI con nombre, numerados del 0 al 15.
    Ansi(u8),
    /// La paleta extendida de 256 colores.
    Indexed(u8),
}

impl Color {
    /// El color por su número ANSI, acotado a los dieciséis con nombre.
    #[must_use]
    pub const fn ansi(number: u8) -> Self {
        Self::Ansi(number & 0x0F)
    }
}

/// Cómo se pinta una celda: colores y atributos.
// Los cuatro atributos son booleanos y no un enum a propósito: son independientes
// entre sí. Una celda puede estar en negrita Y subrayada Y atenuada a la vez, que
// es justo lo que un enum de variantes no puede expresar. El lint que avisa de
// «demasiados booleanos» busca estados mutuamente excluyentes mal modelados, y
// aquí no los hay.
#[allow(clippy::struct_excessive_bools)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Style {
    /// Color del carácter.
    pub fg: Color,
    /// Color del fondo.
    pub bg: Color,
    /// Negrita.
    pub bold: bool,
    /// Atenuado.
    pub dim: bool,
    /// Invertido: se usa para la fila seleccionada, que así se ve en cualquier tema.
    pub reverse: bool,
    /// Subrayado.
    pub underline: bool,
}

impl Style {
    /// El estilo sin nada: color por defecto y ningún atributo.
    pub const PLAIN: Self = Self {
        fg: Color::Default,
        bg: Color::Default,
        bold: false,
        dim: false,
        reverse: false,
        underline: false,
    };

    /// Copia con otro color de primer plano.
    #[must_use]
    pub const fn fg(self, color: Color) -> Self {
        Self { fg: color, ..self }
    }

    /// Copia con otro color de fondo.
    #[must_use]
    pub const fn bg(self, color: Color) -> Self {
        Self { bg: color, ..self }
    }

    /// Copia en negrita.
    #[must_use]
    pub const fn bold(self) -> Self {
        Self { bold: true, ..self }
    }

    /// Copia atenuada.
    #[must_use]
    pub const fn dim(self) -> Self {
        Self { dim: true, ..self }
    }

    /// Copia invertida.
    #[must_use]
    pub const fn reverse(self) -> Self {
        Self {
            reverse: true,
            ..self
        }
    }

    /// Copia subrayada.
    #[must_use]
    pub const fn underline(self) -> Self {
        Self {
            underline: true,
            ..self
        }
    }
}

/// Una celda del lienzo.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Cell {
    /// El carácter. Un espacio cuando la celda está vacía.
    pub ch: char,
    /// Cómo se pinta.
    pub style: Style,
}

impl Default for Cell {
    fn default() -> Self {
        Self {
            ch: ' ',
            style: Style::PLAIN,
        }
    }
}

/// Un rectángulo del lienzo, en coordenadas absolutas.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Rect {
    /// Columna de la izquierda.
    pub x: usize,
    /// Fila de arriba.
    pub y: usize,
    /// Ancho en columnas.
    pub w: usize,
    /// Alto en filas.
    pub h: usize,
}

impl Rect {
    /// Un rectángulo en el origen con estas dimensiones.
    #[must_use]
    pub const fn new(w: usize, h: usize) -> Self {
        Self { x: 0, y: 0, w, h }
    }

    /// Un rectángulo en esta posición con estas dimensiones.
    #[must_use]
    pub const fn at(x: usize, y: usize, w: usize, h: usize) -> Self {
        Self { x, y, w, h }
    }

    /// La parte interior, quitando un borde de una celda. Devuelve un rectángulo
    /// vacío si no cabe nada dentro.
    #[must_use]
    pub fn inner(self) -> Self {
        Self {
            x: self.x + 1,
            y: self.y + 1,
            w: self.w.saturating_sub(2),
            h: self.h.saturating_sub(2),
        }
    }

    /// El rectángulo partido en dos, apilados. El de arriba se lleva `top` filas
    /// y el de abajo el resto; si no hay sitio, el de abajo queda vacío.
    #[must_use]
    pub fn split_rows(self, top: usize) -> (Self, Self) {
        let top = top.min(self.h);
        (
            Self { h: top, ..self },
            Self {
                x: self.x,
                y: self.y + top,
                w: self.w,
                h: self.h - top,
            },
        )
    }

    /// El rectángulo partido en dos, en columnas. La de la izquierda se lleva
    /// `left` columnas y la de la derecha el resto.
    #[must_use]
    pub fn split_cols(self, left: usize) -> (Self, Self) {
        let left = left.min(self.w);
        (
            Self { w: left, ..self },
            Self {
                x: self.x + left,
                y: self.y,
                w: self.w - left,
                h: self.h,
            },
        )
    }

    /// Verdadero si el punto cae dentro.
    #[must_use]
    pub const fn contains(self, x: usize, y: usize) -> bool {
        x >= self.x && x < self.x + self.w && y >= self.y && y < self.y + self.h
    }
}

/// Las cuatro esquinas y los cuatro lados de un recuadro.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Border {
    /// Esquina superior izquierda.
    pub top_left: char,
    /// Esquina superior derecha.
    pub top_right: char,
    /// Esquina inferior izquierda.
    pub bottom_left: char,
    /// Esquina inferior derecha.
    pub bottom_right: char,
    /// Lado horizontal.
    pub horizontal: char,
    /// Lado vertical.
    pub vertical: char,
}

impl Border {
    /// Líneas sencillas: las que se ven en cualquier terminal, incluso en los que
    /// no tienen una fuente con los trazos dobles.
    pub const SIMPLE: Self = Self {
        top_left: '┌',
        top_right: '┐',
        bottom_left: '└',
        bottom_right: '┘',
        horizontal: '─',
        vertical: '│',
    };

    /// Líneas gruesas: para el recuadro que enmarca la selección.
    pub const HEAVY: Self = Self {
        top_left: '┏',
        top_right: '┓',
        bottom_left: '┗',
        bottom_right: '┛',
        horizontal: '━',
        vertical: '┃',
    };

    /// Líneas redondeadas: para los paneles, que así no parecen de los años noventa.
    pub const ROUNDED: Self = Self {
        top_left: '╭',
        top_right: '╮',
        bottom_left: '╰',
        bottom_right: '╯',
        horizontal: '─',
        vertical: '│',
    };
}

/// La rejilla de celdas que se dibuja y luego se vuelca al terminal.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Screen {
    width: usize,
    height: usize,
    cells: Vec<Cell>,
    /// Columna más a la derecha que se ha tocado, para no volcar el lienzo entero
    /// cuando la ventana es grande y el contenido no.
    dirty_cols: usize,
    /// Fila más abajo que se ha tocado.
    dirty_rows: usize,
}

impl Screen {
    /// Un lienzo vacío de estas dimensiones.
    ///
    /// Las dimensiones se acotan a un mínimo de 1×1: un terminal puede informar
    /// de cero columnas durante un redimensionado, y un lienzo de ancho cero
    /// convertiría cada cálculo de posición en una resta con desbordamiento.
    #[must_use]
    pub fn new(width: usize, height: usize) -> Self {
        let width = width.max(1);
        let height = height.max(1);
        Self {
            width,
            height,
            cells: vec![Cell::default(); width * height],
            dirty_cols: 0,
            dirty_rows: 0,
        }
    }

    /// Ancho en columnas.
    #[must_use]
    pub const fn width(&self) -> usize {
        self.width
    }

    /// Alto en filas.
    #[must_use]
    pub const fn height(&self) -> usize {
        self.height
    }

    /// Todo el lienzo como rectángulo.
    #[must_use]
    pub const fn bounds(&self) -> Rect {
        Rect {
            x: 0,
            y: 0,
            w: self.width,
            h: self.height,
        }
    }

    /// Borra el lienzo y lo deja con este estilo de fondo.
    pub fn clear(&mut self, style: Style) {
        for cell in &mut self.cells {
            *cell = Cell { ch: ' ', style };
        }
        self.dirty_cols = self.width;
        self.dirty_rows = self.height;
    }

    /// La celda en esta posición, o `None` si cae fuera.
    #[must_use]
    pub fn get(&self, x: usize, y: usize) -> Option<&Cell> {
        if x >= self.width || y >= self.height {
            return None;
        }
        self.cells.get(y * self.width + x)
    }

    /// El carácter en esta posición, o un espacio si cae fuera.
    ///
    /// Devolver un espacio en vez de `None` simplifica las pruebas, que casi
    /// siempre quieren comparar texto y no le importa si leyeron dentro o fuera.
    #[must_use]
    pub fn char_at(&self, x: usize, y: usize) -> char {
        self.get(x, y).map_or(' ', |cell| cell.ch)
    }

    /// Pinta un carácter. Fuera del lienzo no hace nada: recortar es decisión del
    /// que dibuja, y un panel que se sale por un redimensionado no debe romper
    /// nada más que su propio aspecto.
    pub fn put(&mut self, x: usize, y: usize, ch: char, style: Style) {
        if x >= self.width || y >= self.height {
            return;
        }
        if let Some(cell) = self.cells.get_mut(y * self.width + x) {
            *cell = Cell { ch, style };
        }
        self.dirty_cols = self.dirty_cols.max(x + 1);
        self.dirty_rows = self.dirty_rows.max(y + 1);
    }

    /// Escribe un texto, recortándolo si no cabe.
    ///
    /// Cuando hay que recortar y queda sitio para el marcador, la última columna
    /// útil lleva `…` en vez de cortar a mitad de palabra sin avisar: quien lee
    /// debe poder distinguir «el mensaje es corto» de «el mensaje sigue».
    pub fn text(&mut self, x: usize, y: usize, text: &str, style: Style) {
        self.text_in(Rect::at(x, y, self.width.saturating_sub(x), 1), text, style);
    }

    /// Escribe un texto dentro de un rectángulo, recortándolo con `…` si no cabe.
    ///
    /// Solo se usa la primera línea del texto: los saltos de línea se convierten
    /// en un espacio. Un panel que quisiera varias líneas debe llamar varias
    /// veces, porque solo él sabe dónde quiere partirlas.
    pub fn text_in(&mut self, area: Rect, text: &str, style: Style) {
        if area.w == 0 || area.h == 0 {
            return;
        }
        let flat: String = text
            .chars()
            .map(|ch| {
                if ch == '\n' || ch == '\r' || ch == '\t' {
                    ' '
                } else {
                    ch
                }
            })
            .collect();
        let fits = Self::fit(&flat, area.w);
        for (offset, ch) in fits.chars().enumerate() {
            self.put(area.x + offset, area.y, ch, style);
        }
    }

    /// El texto recortado al ancho disponible, con `…` si hubo que cortar.
    ///
    /// Público porque las cabeceras de columna y las etiquetas de los ejes
    /// necesitan saber de antemano cuánto van a ocupar.
    #[must_use]
    pub fn fit(text: &str, width: usize) -> String {
        if width == 0 {
            return String::new();
        }
        let mut out = String::with_capacity(text.len().min(width * 4));
        let mut used = 0;
        for ch in text.chars() {
            let w = display_width(ch);
            if used + w > width {
                break;
            }
            out.push(ch);
            used += w;
        }
        if used == display_width_of(text) {
            return out;
        }
        // Hubo que cortar: se reserva la última columna para el marcador, salvo
        // que no quepa ni eso, en cuyo caso se corta sin más.
        if width == 1 {
            return "…".to_owned();
        }
        let mut out = String::with_capacity(text.len().min(width * 4));
        let mut used = 0;
        for ch in text.chars() {
            let w = display_width(ch);
            if used + w > width - 1 {
                break;
            }
            out.push(ch);
            used += w;
        }
        out.push('…');
        out
    }

    /// Rellena un rectángulo con espacios de este estilo.
    pub fn fill(&mut self, area: Rect, style: Style) {
        for y in area.y..(area.y + area.h).min(self.height) {
            for x in area.x..(area.x + area.w).min(self.width) {
                self.put(x, y, ' ', style);
            }
        }
    }

    /// Dibuja el borde de un rectángulo.
    pub fn border(&mut self, area: Rect, border: Border, style: Style) {
        if area.w == 0 || area.h == 0 {
            return;
        }
        let right = area.x + area.w - 1;
        let bottom = area.y + area.h - 1;
        for x in area.x..=right {
            self.put(x, area.y, border.horizontal, style);
            self.put(x, bottom, border.horizontal, style);
        }
        for y in area.y..=bottom {
            self.put(area.x, y, border.vertical, style);
            self.put(right, y, border.vertical, style);
        }
        self.put(area.x, area.y, border.top_left, style);
        self.put(right, area.y, border.top_right, style);
        self.put(area.x, bottom, border.bottom_left, style);
        self.put(right, bottom, border.bottom_right, style);
    }

    /// Dibuja el borde con un título incrustado en el lado de arriba.
    ///
    /// El título se rodea de un espacio a cada lado y se recorta si el recuadro
    /// es más estrecho que él, porque un título que se come la esquina deja de
    /// parecer un título.
    pub fn titled_border(&mut self, area: Rect, title: &str, border: Border, style: Style) {
        self.border(area, border, style);
        if area.w < 4 || area.h == 0 {
            return;
        }
        // Se limpia el interior del lado de arriba antes de escribir. Sin esto,
        // el título se incrusta sobre los guiones y queda pegado a la esquina
        // izquierda: `┌Incidencias─┐`, que parece un fallo de dibujo.
        let room = area.w - 2;
        for offset in 1..area.w - 1 {
            self.put(area.x + offset, area.y, ' ', style);
        }
        let label = Self::fit(&format!(" {title} "), room);
        let mut x = area.x + 1;
        for ch in label.chars() {
            self.put(x, area.y, ch, style.bold());
            x += 1;
        }
    }

    /// Una línea horizontal.
    pub fn hline(&mut self, x: usize, y: usize, length: usize, ch: char, style: Style) {
        for offset in 0..length {
            self.put(x + offset, y, ch, style);
        }
    }

    /// Una línea vertical.
    pub fn vline(&mut self, x: usize, y: usize, length: usize, ch: char, style: Style) {
        for offset in 0..length {
            self.put(x, y + offset, ch, style);
        }
    }

    /// Columnas que se han tocado, para volcar solo lo dibujado.
    #[must_use]
    pub const fn dirty_cols(&self) -> usize {
        self.dirty_cols
    }

    /// Filas que se han tocado.
    #[must_use]
    pub const fn dirty_rows(&self) -> usize {
        self.dirty_rows
    }

    /// El contenido como texto plano, una fila por línea.
    ///
    /// Existe para las pruebas: comparar el texto de una fila es mucho más legible
    /// que recorrer celdas, y es exactamente lo que un terminal mostraría si todo
    /// tuviera el mismo estilo.
    #[must_use]
    pub fn to_text(&self) -> String {
        let mut out = String::with_capacity(self.width * self.height + self.height);
        for y in 0..self.height {
            for x in 0..self.width {
                out.push(self.char_at(x, y));
            }
            if y + 1 < self.height {
                out.push('\n');
            }
        }
        out
    }

    /// La fila `y` como texto, sin saltos.
    #[must_use]
    pub fn row_text(&self, y: usize) -> String {
        (0..self.width).map(|x| self.char_at(x, y)).collect()
    }
}

/// Cuántas columnas de terminal ocupa un carácter.
///
/// Ver la nota del módulo sobre lo que esto no cubre.
#[must_use]
pub fn display_width(ch: char) -> usize {
    let code = ch as u32;
    //   U+0300..U+036F  marcas combinantes (el acento que se pone encima)
    //   U+20D0..U+20FF  marcas combinantes para símbolos
    let combining = (0x0300..=0x036F).contains(&code) || (0x20D0..=0x20FF).contains(&code);
    if combining {
        return 0;
    }
    1
}

/// Cuántas columnas ocupa un texto entero.
#[must_use]
pub fn display_width_of(text: &str) -> usize {
    text.chars().map(display_width).sum()
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    const PLAIN: Style = Style::PLAIN;

    /// El lienzo de las pruebas: pequeño a propósito para que las aserciones se
    /// puedan leer de un vistazo.
    fn screen() -> Screen {
        Screen::new(20, 5)
    }

    #[test]
    fn un_lienzo_nuevo_esta_en_blanco() {
        let canvas = screen();
        assert_eq!(canvas.width(), 20);
        assert_eq!(canvas.height(), 5);
        assert_eq!(canvas.to_text(), vec![" ".repeat(20); 5].join("\n"));
    }

    #[test]
    fn las_dimensiones_cero_se_acotan_a_uno() {
        // Un terminal puede informar de cero columnas a mitad de un
        // redimensionado. Sin el acotado, cada cálculo de posición de más abajo
        // sería una resta con desbordamiento.
        let canvas = Screen::new(0, 0);
        assert_eq!(canvas.width(), 1);
        assert_eq!(canvas.height(), 1);
        assert_eq!(canvas.row_text(0), " ");
    }

    #[test]
    fn lo_que_cae_fuera_del_lienzo_no_rompe_nada() {
        let mut canvas = screen();
        canvas.put(19, 4, 'x', PLAIN);
        canvas.put(20, 4, 'y', PLAIN);
        canvas.put(0, 5, 'z', PLAIN);
        assert_eq!(canvas.char_at(19, 4), 'x');
        assert_eq!(canvas.char_at(20, 4), ' ');
        assert_eq!(canvas.char_at(0, 5), ' ');
    }

    #[test]
    fn el_texto_se_recorta_con_puntos_suspensivos() {
        let mut canvas = Screen::new(10, 1);
        canvas.text(0, 0, "incidente larguísimo", PLAIN);
        // Nueve caracteres y el marcador: quien lee distingue «es corto» de «sigue».
        assert_eq!(canvas.row_text(0), "incidente…");
    }

    #[test]
    fn un_texto_que_cabe_no_lleva_marcador() {
        let mut canvas = Screen::new(10, 1);
        canvas.text(0, 0, "corto", PLAIN);
        assert_eq!(canvas.row_text(0), "corto     ");
    }

    #[test]
    fn el_marcador_no_se_come_el_texto_cuando_solo_cabe_una_columna() {
        // Si al reservar sitio para los puntos suspensivos no quedara nada, el
        // panel mostraría solo el marcador y parecería que hay contenido donde no
        // lo hay. Con una columna se muestra el marcador y ya está.
        assert_eq!(Screen::fit("texto", 1), "…");
        assert_eq!(Screen::fit("texto", 0), "");
    }

    #[test]
    fn los_saltos_de_linea_se_aplanan_a_espacios() {
        // Un mensaje de excepción trae saltos. Si se dibujaran tal cual, el resto
        // del panel se desplazaría y la tabla dejaría de ser una tabla.
        let mut canvas = Screen::new(20, 1);
        canvas.text(0, 0, "uno\ndos", PLAIN);
        assert_eq!(canvas.row_text(0), "uno dos             ");
    }

    #[test]
    fn el_borde_cierra_el_rectangulo() {
        let mut canvas = Screen::new(6, 3);
        canvas.border(Rect::new(6, 3), Border::SIMPLE, PLAIN);
        assert_eq!(canvas.row_text(0), "┌────┐");
        assert_eq!(canvas.row_text(1), "│    │");
        assert_eq!(canvas.row_text(2), "└────┘");
    }

    #[test]
    fn el_titulo_queda_incrustado_en_el_borde() {
        let mut canvas = Screen::new(15, 3);
        canvas.titled_border(Rect::new(15, 3), "Incidencias", Border::ROUNDED, PLAIN);
        assert_eq!(canvas.row_text(0), "╭ Incidencias ╮");
        assert_eq!(canvas.row_text(2), "╰─────────────╯");
    }

    #[test]
    fn un_titulo_mas_ancho_que_el_recuadro_se_recorta() {
        let mut canvas = Screen::new(8, 3);
        canvas.titled_border(
            Rect::new(8, 3),
            "Incidencias sin resolver",
            Border::SIMPLE,
            PLAIN,
        );
        // Seis columnas útiles: el espacio, cuatro de texto y el marcador. Las dos
        // esquinas siguen en su sitio, que es lo que importa.
        assert_eq!(canvas.row_text(0), "┌ Inci…┐");
    }

    #[test]
    fn partir_filas_reparte_el_alto_sin_perder_nada() {
        let area = Rect::at(0, 0, 10, 10);
        let (top, bottom) = area.split_rows(3);
        assert_eq!((top.y, top.h), (0, 3));
        assert_eq!((bottom.y, bottom.h), (3, 7));
        assert_eq!(top.h + bottom.h, area.h);
    }

    #[test]
    fn partir_mas_alla_del_alto_deja_el_segundo_vacio_en_lugar_de_desbordar() {
        let area = Rect::at(0, 0, 10, 4);
        let (top, bottom) = area.split_rows(9);
        assert_eq!(top.h, 4);
        assert_eq!(bottom.h, 0);
    }

    #[test]
    fn partir_columnas_reparte_el_ancho() {
        let area = Rect::at(2, 1, 10, 5);
        let (left, right) = area.split_cols(4);
        assert_eq!((left.x, left.w), (2, 4));
        assert_eq!((right.x, right.w), (6, 6));
    }

    #[test]
    fn el_interior_de_un_recuadro_deja_fuera_el_borde() {
        let inner = Rect::at(1, 1, 8, 5).inner();
        assert_eq!(inner, Rect::at(2, 2, 6, 3));
        // Un recuadro demasiado pequeño para tener interior no desborda.
        assert_eq!(Rect::new(1, 1).inner(), Rect::at(1, 1, 0, 0));
    }

    #[test]
    fn contains_distingue_dentro_de_fuera() {
        let area = Rect::at(2, 3, 4, 2);
        assert!(area.contains(2, 3));
        assert!(area.contains(5, 4));
        assert!(!area.contains(6, 3), "el borde derecho es exclusivo");
        assert!(!area.contains(1, 3));
    }

    #[test]
    fn el_ancho_de_las_marcas_combinantes_es_cero() {
        // «a» seguida de un acento combinante ocupa una columna, no dos.
        assert_eq!(display_width('a'), 1);
        assert_eq!(display_width('\u{0301}'), 0);
        assert_eq!(display_width_of("a\u{0301}b"), 2);
        // Los acentos precompuestos del castellano, que son los que se usan aquí.
        assert_eq!(display_width_of("Árbol"), 5);
    }

    #[test]
    fn lo_tocado_se_cuenta_para_no_volcar_de_mas() {
        let mut canvas = Screen::new(40, 20);
        assert_eq!(canvas.dirty_cols(), 0);
        canvas.text(0, 0, "hola", PLAIN);
        assert_eq!(canvas.dirty_cols(), 4);
        assert_eq!(canvas.dirty_rows(), 1);
        canvas.put(10, 7, 'x', PLAIN);
        assert_eq!(canvas.dirty_cols(), 11);
        assert_eq!(canvas.dirty_rows(), 8);
        canvas.clear(PLAIN);
        assert_eq!(canvas.dirty_cols(), 40);
        assert_eq!(canvas.dirty_rows(), 20);
    }

    #[test]
    fn el_estilo_no_se_pierde_al_escribir() {
        let mut canvas = Screen::new(10, 1);
        let style = Style::PLAIN.fg(Color::Ansi(RED)).bold();
        canvas.text(0, 0, "ERROR", style);
        let cell = canvas.get(0, 0).unwrap();
        assert_eq!(cell.ch, 'E');
        assert_eq!(cell.style.fg, Color::Ansi(RED));
        assert!(cell.style.bold);
    }

    #[test]
    fn los_constructores_de_estilo_no_pisan_los_otros_atributos() {
        let style = Style::PLAIN.fg(Color::Ansi(RED)).bold().reverse();
        assert_eq!(style.fg, Color::Ansi(RED));
        assert!(style.bold);
        assert!(style.reverse);
        assert!(!style.dim, "encadenar no debe activar lo que no se pidió");
    }

    #[test]
    fn fill_solo_afecta_al_rectangulo_pedido() {
        let mut canvas = Screen::new(6, 2);
        canvas.fill(Rect::at(1, 0, 2, 1), PLAIN.bg(Color::Ansi(BLUE)));
        assert_eq!(canvas.get(0, 0).unwrap().style.bg, Color::Default);
        assert_eq!(canvas.get(1, 0).unwrap().style.bg, Color::Ansi(BLUE));
        assert_eq!(canvas.get(3, 0).unwrap().style.bg, Color::Default);
    }
}
