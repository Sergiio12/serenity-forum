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

    /**
     * Techo de los listados sin paginar de la consola del equipo (avisos,
     * aislamientos, cola de cuarentena): crecen con la vida del foro —o con
     * una oleada de cuentas recién creadas, en el caso de la cola— y antes
     * se servían enteros en una sola respuesta (S-109).
     */
    public static final int STAFF_LIST_LIMIT = 200;

    /**
     * Último número de página admitido. El desplazamiento que Spring Data
     * calcula es {@code page * size} en un {@code long} que después exige que
     * quepa en un {@code int}: con {@code page=2147483647} cualquier tamaño
     * lo desborda y el listado respondía 500. Un número de página por encima
     * de este techo se recorta a él, que a efectos prácticos es una página
     * vacía más allá del final, como cualquier otra página inexistente.
     */
    static final int MAX_PAGE = Integer.MAX_VALUE / MAX_PAGE_SIZE - 1;

    private Pagination() {
        // Utility holder.
    }

    /** Página 0-based sin negativos ni desbordamiento, tamaño entre 1 y el techo. */
    public static Pageable limited(int page, int size) {
        return PageRequest.of(pageNumber(page), pageSize(size));
    }

    /** Mismo recorte conservando el orden pedido internamente. */
    public static Pageable limited(int page, int size, Sort sort) {
        return PageRequest.of(pageNumber(page), pageSize(size), sort);
    }

    /**
     * Las primeras {@code limit} filas con orden propio de la consulta, para
     * los listados sin paginar (nube de etiquetas, conectados, sugerencias):
     * un límite negativo o cero era una {@code IllegalArgumentException} de
     * Spring Data y, por tanto, un 500.
     */
    public static Pageable firstRows(int limit) {
        return PageRequest.of(0, pageSize(limit));
    }

    /** Las primeras {@link #STAFF_LIST_LIMIT} filas de un listado de la consola del equipo. */
    public static Pageable staffList() {
        return PageRequest.of(0, STAFF_LIST_LIMIT);
    }

    /** Número de página entre 0 y {@link #MAX_PAGE}. */
    public static int pageNumber(int page) {
        return Math.min(Math.max(page, 0), MAX_PAGE);
    }

    /** Tamaño entre 1 y {@link #MAX_PAGE_SIZE}. */
    public static int pageSize(int size) {
        return Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
    }
}
