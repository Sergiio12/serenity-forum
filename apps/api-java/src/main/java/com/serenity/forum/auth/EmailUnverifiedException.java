package com.serenity.forum.auth;

import com.serenity.forum.common.ApiException;
import org.springframework.http.HttpStatus;

/**
 * The credentials are right but the address was never confirmed (ADR 0035).
 * Only reachable by whoever knows the password, so saying so reveals nothing
 * to a stranger; the {@code type} lets the client offer "send the link again".
 */
public class EmailUnverifiedException extends ApiException {

    public static final String TYPE = "email-unverified";

    public EmailUnverifiedException() {
        super(HttpStatus.FORBIDDEN, "Confirma tu dirección de correo para entrar: te hemos enviado "
                + "un enlace nuevo. Si no lo ves, mira en la carpeta de correo no deseado.");
    }

    @Override
    public String getProblemType() {
        return TYPE;
    }
}
