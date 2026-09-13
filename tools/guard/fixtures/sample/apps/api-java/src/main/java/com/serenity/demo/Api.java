package com.serenity.demo;

/** Fichero de ejemplo con los defectos que el auditor debe encontrar. */
public class Api {

    // La regla de credenciales literales señala esta línea.
    private static final String PASSWORD = "secreto-de-verdad";

    // Y la de secretos, esta otra.
    private static final String ACCESS_KEY = "AKIA3QZ7PQRSTUVWXY5";

    public void ruido() {
        System.out.println("depurando a la vista de todos");
    }

    public void permitido() {
        System.out.println("aviso de arranque"); // guard:allow debug-output — es la salida del programa
    }

    public void volcado(Exception ex) {
        ex.printStackTrace();
    }

    public void bien() {
        int total = 1 + 1;
    }
}
