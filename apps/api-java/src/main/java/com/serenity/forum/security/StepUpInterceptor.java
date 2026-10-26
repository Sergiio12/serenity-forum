package com.serenity.forum.security;

import java.time.Instant;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * Refuses a {@link StepUp} handler when the credentials behind the session
 * were proven longer ago than {@link StepUp#WINDOW}. Runs after the security
 * chain, so an anonymous request never reaches it (401 first); the rejection
 * is a problem document with {@code type step-up-required}.
 */
@Component
public class StepUpInterceptor implements HandlerInterceptor {

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!(handler instanceof HandlerMethod method) || !method.hasMethodAnnotation(StepUp.class)) {
            return true;
        }
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            return true;
        }
        if (!isFresh(request.getAttribute(StepUp.ISSUED_AT_ATTRIBUTE))) {
            throw new StepUpRequiredException();
        }
        return true;
    }

    /** A token issued within the window; anything else —or nothing— is stale. */
    static boolean isFresh(Object issuedAt) {
        return issuedAt instanceof Instant instant
                && !instant.isBefore(Instant.now().minus(StepUp.WINDOW));
    }
}
