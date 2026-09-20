//! La paleta: qué significa cada color.
//!
//! Los colores se asignan por **significado** y no por adorno, y el mapa vive
//! aquí entero para que no haya dos sitios que decidan de qué color es un
//! `ERROR`. Cambiar el aspecto de la consola es editar este fichero y nada más.
//!
//! # El color no puede ser el único canal
//!
//! Un ocho por ciento de los hombres tiene alguna forma de daltonismo, y el par
//! rojo/verde es justamente el que peor se distingue. Por eso cada nivel lleva
//! también su **etiqueta textual** y su **símbolo**: el color refuerza, no
//! sustituye. Una consola donde «se ve por el color» es una consola que excluye.

use super::screen::{
    BLUE, BRIGHT_BLACK, BRIGHT_CYAN, BRIGHT_GREEN, BRIGHT_RED, BRIGHT_WHITE, BRIGHT_YELLOW, CYAN,
    Color, Style, WHITE,
};

/// El color de cada nivel de severidad.
///
/// Se ordena de menos a más grave, que es el orden en el que aparecen en las
/// cabeceras y en las leyendas de las gráficas.
///
/// No es `const` porque el nivel llega como texto desde la base de datos, y en
/// una función constante no se puede comparar cadenas.
#[must_use]
pub fn level_color(level: &str) -> Color {
    match level {
        "ERROR" => Color::Ansi(BRIGHT_RED),
        "WARN" => Color::Ansi(BRIGHT_YELLOW),
        "INFO" => Color::Ansi(CYAN),
        "DEBUG" => Color::Ansi(BRIGHT_BLACK),
        _ => Color::Ansi(WHITE),
    }
}

/// Una letra que identifica el nivel sin depender del color.
///
/// Es lo que permite leer una gráfica de barras o una columna estrecha cuando el
/// color no está disponible o no se distingue.
#[must_use]
pub fn level_glyph(level: &str) -> char {
    match level {
        "ERROR" => 'E',
        "WARN" => 'W',
        "INFO" => 'I',
        "DEBUG" => 'D',
        _ => '?',
    }
}

/// El título de un panel.
#[must_use]
pub const fn panel_title() -> Style {
    Style {
        fg: Color::Ansi(BRIGHT_CYAN),
        bg: Color::Default,
        bold: true,
        dim: false,
        reverse: false,
        underline: false,
    }
}

/// El borde de un panel.
#[must_use]
pub const fn panel_border() -> Style {
    Style {
        fg: Color::Ansi(BRIGHT_BLACK),
        bg: Color::Default,
        bold: false,
        dim: false,
        reverse: false,
        underline: false,
    }
}

/// El borde del panel que tiene el foco.
///
/// Sin esto no se sabe en qué panel va a actuar la tecla siguiente, que en una
/// interfaz sin ratón es la pregunta constante.
#[must_use]
pub const fn focused_border() -> Style {
    Style {
        fg: Color::Ansi(BRIGHT_CYAN),
        bg: Color::Default,
        bold: true,
        dim: false,
        reverse: false,
        underline: false,
    }
}

/// Texto secundario: unidades, pistas de teclado, contadores.
#[must_use]
pub const fn muted() -> Style {
    Style {
        fg: Color::Ansi(BRIGHT_BLACK),
        bg: Color::Default,
        bold: false,
        dim: false,
        reverse: false,
        underline: false,
    }
}

/// Texto normal.
#[must_use]
pub const fn text() -> Style {
    Style::PLAIN
}

/// Texto destacado dentro de un panel.
#[must_use]
pub const fn emphasis() -> Style {
    Style {
        fg: Color::Ansi(BRIGHT_WHITE),
        bg: Color::Default,
        bold: true,
        dim: false,
        reverse: false,
        underline: false,
    }
}

/// La fila seleccionada.
///
/// Invertida en vez de coloreada: un fondo fijo se vuelve ilegible en cuanto el
/// texto encima tiene su propio color, como pasa con los niveles.
#[must_use]
pub const fn selected() -> Style {
    Style {
        fg: Color::Default,
        bg: Color::Default,
        bold: false,
        dim: false,
        reverse: true,
        underline: false,
    }
}

/// Una cifra que va bien.
#[must_use]
pub const fn good() -> Style {
    Style {
        fg: Color::Ansi(BRIGHT_GREEN),
        bg: Color::Default,
        bold: true,
        dim: false,
        reverse: false,
        underline: false,
    }
}

/// Una cifra que pide atención.
#[must_use]
pub const fn warn() -> Style {
    Style {
        fg: Color::Ansi(BRIGHT_YELLOW),
        bg: Color::Default,
        bold: true,
        dim: false,
        reverse: false,
        underline: false,
    }
}

/// Una cifra que indica un problema.
#[must_use]
pub const fn bad() -> Style {
    Style {
        fg: Color::Ansi(BRIGHT_RED),
        bg: Color::Default,
        bold: true,
        dim: false,
        reverse: false,
        underline: false,
    }
}

/// El color de una cabecera de columna.
#[must_use]
pub const fn header() -> Style {
    Style {
        fg: Color::Ansi(BLUE),
        bg: Color::Default,
        bold: true,
        dim: false,
        reverse: false,
        underline: true,
    }
}

/// El estilo de un estado resuelto.
#[must_use]
pub const fn resolved() -> Style {
    muted()
}

/// El estilo de un estado abierto.
#[must_use]
pub const fn open() -> Style {
    warn()
}

/// Los bloques con los que se dibujan las barras y las series.
///
/// Van de menos a más lleno. Usar bloques en vez de un carácter por unidad es lo
/// que permite dibujar una serie temporal de sesenta puntos en veinte columnas
/// sin perder la forma: cada columna lleva ocho niveles de altura.
pub const BARS: [char; 8] = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];

/// Un bloque entero, para las barras horizontales.
pub const FULL_BLOCK: char = '█';

/// Un bloque ligero, para el fondo de una barra horizontal.
pub const LIGHT_SHADE: char = '░';

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    #[test]
    fn cada_nivel_tiene_su_color_y_son_todos_distintos() {
        let levels = ["DEBUG", "INFO", "WARN", "ERROR"];
        let colors: Vec<Color> = levels.iter().map(|level| level_color(level)).collect();
        for (index, color) in colors.iter().enumerate() {
            assert!(
                !colors[..index].contains(color),
                "{} repite el color de otro nivel",
                levels[index]
            );
        }
    }

    #[test]
    fn el_color_no_es_el_unico_canal() {
        // El requisito real: dos niveles deben distinguirse sin mirar el color,
        // porque hay quien no lo distingue.
        let glyphs: Vec<char> = ["DEBUG", "INFO", "WARN", "ERROR"]
            .iter()
            .map(|level| level_glyph(level))
            .collect();
        assert_eq!(glyphs, ['D', 'I', 'W', 'E']);
    }

    #[test]
    fn un_nivel_desconocido_no_revienta() {
        // Los niveles vienen de una base que también alimenta la aplicación: un
        // valor inesperado debe pintarse, no tumbar la consola.
        assert_eq!(level_color("TRACE"), Color::Ansi(WHITE));
        assert_eq!(level_glyph("TRACE"), '?');
        assert_eq!(level_color(""), Color::Ansi(WHITE));
    }

    #[test]
    fn el_error_es_mas_llamativo_que_el_aviso_y_este_que_la_informacion() {
        // No es estética: en una pantalla llena, el ojo debe ir solo a lo grave.
        assert_eq!(level_color("ERROR"), Color::Ansi(BRIGHT_RED));
        assert_eq!(level_color("WARN"), Color::Ansi(BRIGHT_YELLOW));
        assert_eq!(level_color("DEBUG"), Color::Ansi(BRIGHT_BLACK));
    }

    #[test]
    fn la_fila_seleccionada_no_impone_color_propio() {
        // Se invierte y ya está. Si llevara un fondo fijo, el color del nivel que
        // va encima dejaría de verse, que es justo la información que importa.
        let style = selected();
        assert!(style.reverse);
        assert_eq!(style.bg, Color::Default);
        assert_eq!(style.fg, Color::Default);
    }

    #[test]
    fn el_foco_se_distingue_del_borde_normal() {
        // En una interfaz sin ratón, no saber qué panel tiene el foco convierte
        // cada tecla en una apuesta.
        assert_ne!(focused_border().fg, panel_border().fg);
        assert!(focused_border().bold);
    }

    #[test]
    fn los_estilos_semanticos_no_se_solapan() {
        let styles = [
            ("bueno", good()),
            ("aviso", warn()),
            ("malo", bad()),
            ("tenue", muted()),
        ];
        for (index, (name, style)) in styles.iter().enumerate() {
            for (other, candidate) in styles.iter().take(index) {
                assert_ne!(style.fg, candidate.fg, "{name} y {other} se confunden");
            }
        }
    }

    #[test]
    fn los_bloques_estan_en_orden_de_altura() {
        // Si el orden estuviera mal, la gráfica dibujaría los valles como picos y
        // seguiría pareciendo correcta, que es la peor forma de estar mal.
        assert_eq!(BARS[0], '▁');
        assert_eq!(BARS[BARS.len() - 1], '█');
        assert_eq!(BARS.len(), 8);
        for pair in BARS.windows(2) {
            assert!(pair[0] < pair[1], "{pair:?} no está en orden");
        }
    }
}
