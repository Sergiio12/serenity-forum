package com.serenity.audit.desktop;

import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import javax.swing.SwingUtilities;

/**
 * Trabajo de red fuera del hilo de pintado.
 *
 * <p>Un solo hilo de fondo: las peticiones al servicio salen en orden y ninguna bloquea la
 * interfaz. El resultado —o el error— vuelve al hilo de Swing, donde se toca la ventana.
 */
public final class Async {

    private static final ExecutorService POOL = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "audit-desktop-red");
        thread.setDaemon(true);
        return thread;
    });

    private Async() {
    }

    /**
     * Ejecuta {@code work} en el fondo y entrega el resultado en el hilo de Swing.
     *
     * @param work lo que hay que hacer
     * @param onDone recibe el resultado
     * @param onError recibe la excepción
     * @param <T> tipo del resultado
     */
    public static <T> void run(Callable<T> work, Consumer<T> onDone, Consumer<Exception> onError) {
        POOL.execute(() -> {
            T result;
            try {
                result = work.call();
            } catch (Exception e) {
                SwingUtilities.invokeLater(() -> onError.accept(e));
                return;
            }
            SwingUtilities.invokeLater(() -> onDone.accept(result));
        });
    }
}
