package com.serenity.demo;

/**
 * Fichero de ejemplo deliberadamente largo: supera el techo de líneas que fija
 * el `.guard` del fixture, así que la regla de tamaño tiene que señalarlo.
 *
 * El cuerpo se repite para llegar al techo sin inventar código raro.
 */
public final class Larguisimo {

    private Larguisimo() {
    }

    /** Primer bloque de relleno. */
    public static int uno() {
        int total = 0;
        total += 1;
        total += 2;
        total += 3;
        return total;
    }

    /** Segundo bloque de relleno. */
    public static int dos() {
        int total = 0;
        total += 4;
        total += 5;
        total += 6;
        return total;
    }

    /** Tercer bloque de relleno. */
    public static int tres() {
        int total = 0;
        total += 7;
        total += 8;
        total += 9;
        return total;
    }

    /** Cuarto bloque de relleno. */
    public static int cuatro() {
        int total = 0;
        total += 10;
        total += 11;
        total += 12;
        return total;
    }
}
