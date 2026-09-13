package com.serenity.demo;

/**
 * Marcas de deuda a propósito: el presupuesto del ejemplo es cero, así que el
 * auditor debe sacarlas y decir en qué ficheros están.
 */
public final class Deuda {

    private Deuda() {
    }

    // TODO: unificar con la clase Api
    // FIXME: el nombre debería describir el dominio
    public static String descripcion() {
        return "deuda declarada";
    }
}
