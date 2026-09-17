package com.serenity.forum.common;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

/**
 * Paginación con techo: el tamaño de página lo elige el cliente de la API y
 * sin tope es la forma más barata de martillear la base de datos para todos.
 * Toda petición paginada de la API pasa por aquí, así que el tamaño queda
 * acotado al techo duro y el número de página a cero o más.
 */
public final class Pagination {

    /** Ningún listado sirve más filas que estas de una vez. */
    public static final int MAX_PAGE_SIZE = 100;

    private Pagination() {
        // Utility holder.
    }

    /** Página 0-based sin negativos, tamaño entre 1 y el techo. */
    public static Pageable limited(int page, int size) {
        return PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), MAX_PAGE_SIZE));
    }

    /** Mismo recorte conservando el orden pedido internamente. */
    public static Pageable limited(int page, int size, Sort sort) {
        return PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), MAX_PAGE_SIZE), sort);
    }
}
