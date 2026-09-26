//! El volcado del lienzo a secuencias ANSI.
//!
//! Es la única parte de la interfaz que no es una función pura de datos a
//! píxeles: aquí se decide qué bytes salen. Por eso es pequeño y no sabe nada de
//! paneles ni de incidentes —recibe un [`Screen`](super::screen::Screen) y
//! devuelve texto—, y por eso las pruebas pueden comparar la cadena exacta.
//!
//! # Dos decisiones que importan
//!
//! **Solo se emite un cambio de estilo cuando el estilo cambia.** Pintar el
//! atributo en cada celda multiplicaría por cuatro o cinco el tamaño de cada
//! repintado, y en un terminal por SSH eso se nota como parpadeo.
//!
//! **Se resetea al final de cada fila y no al final del lienzo.** Si el proceso
//! muere a mitad de un repintado —un `kill -9`, un fallo del servicio que se
//! está observando— el terminal del operador no se queda con los colores
//! cambiados para siempre. Es la misma razón por la que el lienzo se vuelca fila
//! a fila.

use std::fmt::Write as _;

use super::screen::{Color, Screen, Style};

/// Secuencia que lleva el cursor al origen sin borrar: `\x1b[H`.
pub const CURSOR_HOME: &str = "\x1b[H";

/// Secuencia que oculta el cursor: `\x1b[?25l`.
///
/// Se oculta durante el repintado porque un cursor parpadeando encima de la fila
/// seleccionada distrae más de lo que informa.
pub const HIDE_CURSOR: &str = "\x1b[?25l";

/// Secuencia que vuelve a mostrar el cursor: `\x1b[?25h`.
pub const SHOW_CURSOR: &str = "\x1b[?25h";

/// Secuencia que borra la pantalla: `\x1b[2J`.
pub const CLEAR_SCREEN: &str = "\x1b[2J";

/// Secuencia que restaura los colores del terminal: `\x1b[0m`.
pub const RESET: &str = "\x1b[0m";

/// Secuencia que entra en el modo de pantalla alternativa: `\x1b[?1049h`.
///
/// La interfaz se dibuja en una pantalla aparte para que, al salir, el operador
/// recupere exactamente lo que tenía en el scrollback. Sin esto, la consola de
/// auditoría se quedaría encima del historial del shell.
pub const ENTER_ALT_SCREEN: &str = "\x1b[?1049h";

/// Secuencia que sale del modo de pantalla alternativa: `\x1b[?1049l`.
pub const LEAVE_ALT_SCREEN: &str = "\x1b[?1049l";

/// Convierte el lienzo en la cadena que hay que escribir en el terminal.
///
/// Cada fila termina con un reseteo de atributos y un retorno de carro, sin salto
/// de línea en la última: el cursor debe quedar al final del contenido, no una
/// fila más abajo, o el lienzo subiría una línea en cada repintado.
#[must_use]
pub fn render(screen: &Screen) -> String {
    let height = screen.dirty_rows().max(1);
    let width = screen.dirty_cols().max(1);
    let mut out = String::with_capacity(height * (width * 2 + 12));
    out.push_str(CURSOR_HOME);

    let mut current = Style::PLAIN;
    out.push_str(RESET);

    for y in 0..height {
        for x in 0..width {
            let style = screen.get(x, y).map_or(Style::PLAIN, |cell| cell.style);
            if style != current {
                push_style(&mut out, style);
                current = style;
            }
            out.push(screen.get(x, y).map_or(' ', |cell| cell.ch));
        }
        out.push_str(RESET);
        current = Style::PLAIN;
        if y + 1 < height {
            out.push('\n');
        }
    }
    out
}

/// Añade la secuencia de atributos de un estilo.
fn push_style(out: &mut String, style: Style) {
    out.push_str(RESET);
    if style.bold {
        out.push_str("\x1b[1m");
    }
    if style.dim {
        out.push_str("\x1b[2m");
    }
    if style.underline {
        out.push_str("\x1b[4m");
    }
    if style.reverse {
        out.push_str("\x1b[7m");
    }
    push_color(out, style.fg, false);
    push_color(out, style.bg, true);
}

/// Añade la secuencia de un color de primer o segundo plano.
///
/// El color por defecto se emite explícitamente (`39`/`49`) en vez de omitirse:
/// después de un reseteo el terminal vuelve a su color propio, pero si se viene
/// de un color concreto hay que pedir la vuelta, y la única forma de no tener que
/// recordar de dónde se viene es pedirla siempre.
fn push_color(out: &mut String, color: Color, background: bool) {
    let base = if background { 40 } else { 30 };
    match color {
        Color::Default => {
            let code = if background { 49 } else { 39 };
            let _ = write!(out, "\x1b[{code}m");
        }
        Color::Ansi(number) => {
            // Los ocho primeros son los colores normales; del 8 al 15 son sus
            // versiones brillantes, que van en otra franja de códigos.
            let code = if number < 8 {
                base + u16::from(number)
            } else {
                base + 60 + u16::from(number - 8)
            };
            let _ = write!(out, "\x1b[{code}m");
        }
        Color::Indexed(number) => {
            let select = if background { 48 } else { 38 };
            let _ = write!(out, "\x1b[{select};5;{number}m");
        }
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;
    use crate::ui::screen::{BLUE, RED, Rect};

    #[test]
    fn un_lienzo_en_blanco_no_lleva_ningun_color() {
        let mut canvas = Screen::new(4, 2);
        canvas.text(0, 0, "hola", Style::PLAIN);
        let out = render(&canvas);
        // Solo el origen, el reseteo inicial y los de fin de fila: ningún SGR de
        // color, porque pintar atributos donde no hacen falta es lo que convierte
        // un repintado en un parpadeo.
        assert!(!out.contains("[31m"), "{out:?}");
        assert!(out.starts_with(CURSOR_HOME));
        assert!(out.contains("hola"));
    }

    #[test]
    fn el_color_se_emite_una_sola_vez_por_tramo() {
        let mut canvas = Screen::new(6, 1);
        let red = Style::PLAIN.fg(Color::Ansi(RED));
        canvas.text(0, 0, "aaabbb", red);
        let out = render(&canvas);
        // Tres celdas del mismo estilo no son tres secuencias.
        assert_eq!(out.matches("[31m").count(), 1, "{out:?}");
    }

    #[test]
    fn el_estilo_se_repite_al_cambiar_y_vuelve_al_final_de_fila() {
        let mut canvas = Screen::new(4, 1);
        canvas.put(0, 0, 'a', Style::PLAIN.fg(Color::Ansi(RED)));
        canvas.put(1, 0, 'b', Style::PLAIN.fg(Color::Ansi(BLUE)));
        canvas.put(2, 0, 'c', Style::PLAIN.fg(Color::Ansi(RED)));
        let out = render(&canvas);
        assert_eq!(out.matches("[31m").count(), 2, "{out:?}");
        assert_eq!(out.matches("[34m").count(), 1, "{out:?}");
        assert!(
            out.ends_with(RESET),
            "el terminal no debe quedarse tintado: {out:?}"
        );
    }

    #[test]
    fn la_ultima_fila_no_termina_en_salto_de_linea() {
        // Si terminara en salto, el cursor quedaría una fila más abajo y el
        // lienzo subiría una línea en cada repintado hasta salirse de la pantalla.
        let mut canvas = Screen::new(3, 3);
        canvas.text(0, 2, "fin", Style::PLAIN);
        let out = render(&canvas);
        assert!(!out.ends_with('\n'), "{out:?}");
        assert!(out.ends_with(RESET));
    }

    #[test]
    fn los_atributos_se_emiten_en_su_codigo() {
        let mut canvas = Screen::new(1, 1);
        canvas.put(0, 0, 'x', Style::PLAIN.bold().dim().underline().reverse());
        let out = render(&canvas);
        for code in ["[1m", "[2m", "[4m", "[7m"] {
            assert!(out.contains(code), "falta {code} en {out:?}");
        }
    }

    #[test]
    fn los_colores_brillantes_van_en_su_franja_de_codigos() {
        // Del 0 al 7 van en 30-37; del 8 al 15 en 90-97. Confundir las dos franjas
        // pintaría el gris de los elementos secundarios como un negro ilegible.
        let mut canvas = Screen::new(1, 1);
        canvas.put(0, 0, 'x', Style::PLAIN.fg(Color::Ansi(8)));
        assert!(render(&canvas).contains("[90m"));
        canvas.put(0, 0, 'x', Style::PLAIN.fg(Color::Ansi(1)));
        assert!(render(&canvas).contains("[31m"));
    }

    #[test]
    fn el_fondo_y_el_primer_plano_no_se_confunden() {
        let mut canvas = Screen::new(1, 1);
        canvas.put(
            0,
            0,
            'x',
            Style::PLAIN.fg(Color::Ansi(RED)).bg(Color::Ansi(BLUE)),
        );
        let out = render(&canvas);
        assert!(out.contains("[31m"), "primer plano: {out:?}");
        assert!(out.contains("[44m"), "fondo: {out:?}");
    }

    #[test]
    fn la_paleta_de_256_usa_la_secuencia_extendida() {
        let mut canvas = Screen::new(1, 1);
        canvas.put(0, 0, 'x', Style::PLAIN.fg(Color::Indexed(208)));
        let out = render(&canvas);
        assert!(out.contains("[38;5;208m"), "{out:?}");
    }

    #[test]
    fn el_color_por_defecto_se_pide_explicitamente() {
        // Después de pintar rojo hay que pedir la vuelta al color del terminal;
        // omitirlo dejaría el resto de la fila en rojo.
        let mut canvas = Screen::new(2, 1);
        canvas.put(0, 0, 'a', Style::PLAIN.fg(Color::Ansi(RED)));
        canvas.put(1, 0, 'b', Style::PLAIN);
        let out = render(&canvas);
        assert!(out.contains("[39m"), "{out:?}");
    }

    #[test]
    fn solo_se_vuelca_lo_que_se_ha_tocado() {
        let mut canvas = Screen::new(80, 40);
        canvas.text(0, 0, "x", Style::PLAIN);
        let out = render(&canvas);
        // Una fila de una columna, no cuarenta filas de ochenta.
        assert!(!out.contains("x "), "se ha volcado de más: {out:?}");
        assert!(out.len() < 200, "{} bytes son demasiados", out.len());
    }

    #[test]
    fn el_vuelcado_es_determinista() {
        // Es lo que hace que la interfaz se pueda probar sin mirarla: dos
        // repintados del mismo estado producen los mismos bytes.
        let mut canvas = Screen::new(10, 3);
        canvas.border(
            Rect::new(10, 3),
            crate::ui::screen::Border::SIMPLE,
            Style::PLAIN,
        );
        canvas.text(1, 1, " ERROR ", Style::PLAIN.fg(Color::Ansi(RED)).bold());
        assert_eq!(render(&canvas), render(&canvas));
    }
}
