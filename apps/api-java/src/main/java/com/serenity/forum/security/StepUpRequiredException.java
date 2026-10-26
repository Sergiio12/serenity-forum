package com.serenity.forum.security;

import com.serenity.forum.common.ApiException;
import org.springframework.http.HttpStatus;

/**
 * The session is valid but too old for this action: the client re-proves the
 * credentials ({@code POST /api/auth/reauth}) and repeats the call. The
 * {@code type} lets the SPA do that in place instead of showing an error.
 */
public class StepUpRequiredException extends ApiException {

    public static final String TYPE = "step-up-required";

    public StepUpRequiredException() {
        super(HttpStatus.FORBIDDEN, "Para continuar, confirma que eres tú: vuelve a escribir tu contraseña o usa "
                + "tu llave de acceso.");
    }

    @Override
    public String getProblemType() {
        return TYPE;
    }
}
