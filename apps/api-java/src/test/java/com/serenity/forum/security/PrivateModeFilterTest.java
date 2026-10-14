package com.serenity.forum.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.siteconfig.SiteConfigService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * The closed board: what an anonymous visitor may still reach while the
 * administration has switched the access mode to PRIVATE, and how the refusal
 * reads.
 */
class PrivateModeFilterTest {

    private final SiteConfigService siteConfig = mock(SiteConfigService.class);
    private final PrivateModeFilter filter = new PrivateModeFilter(siteConfig, new ObjectMapper(),
            new ServerMessages(new ObjectMapper()));

    @AfterEach
    void cleanContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void anOpenBoardLetsEverybodyThrough() throws Exception {
        when(siteConfig.isPrivate()).thenReturn(false);
        assertThat(run(anonymous(), "GET", "/api/threads/1").getStatus()).isEqualTo(200);
    }

    @Test
    void aClosedBoardOnlyShowsTheBootstrap() throws Exception {
        when(siteConfig.isPrivate()).thenReturn(true);
        assertThat(run(anonymous(), "POST", "/api/auth/login").getStatus()).isEqualTo(200);
        assertThat(run(anonymous(), "GET", "/api/site").getStatus()).isEqualTo(200);
        assertThat(run(anonymous(), "GET", "/api/health").getStatus()).isEqualTo(200);
        assertThat(run(anonymous(), "GET", "/api/health/ready").getStatus()).isEqualTo(200);
        assertThat(run(anonymous(), "GET", "/api/threads/1").getStatus()).isEqualTo(401);
    }

    @Test
    void theRefusalIsTheSameProblemDocumentAsEverywhereElse() throws Exception {
        when(siteConfig.isPrivate()).thenReturn(true);
        MockHttpServletResponse response = run(anonymous(), "GET", "/api/threads/1");

        assertThat(response.getContentType()).contains("application/problem+json");
        assertThat(response.getContentAsString())
                .contains("Foro privado")
                .contains("inicia sesión")
                .contains("/api/threads/1");
    }

    @Test
    void aPathThatMerelyStartsLikeTheBootstrapStaysClosed() throws Exception {
        when(siteConfig.isPrivate()).thenReturn(true);
        assertThat(run(anonymous(), "GET", "/api/site-settings").getStatus())
                .as("empieza como /api/site y no por eso hereda su puerta")
                .isEqualTo(401);
        assertThat(run(anonymous(), "GET", "/api/health-report").getStatus()).isEqualTo(401);
        assertThat(run(anonymous(), "GET", "/api/auth").getStatus())
                .as("el prefijo del arranque lleva su barra")
                .isEqualTo(401);
    }

    @Test
    void anAnonymousTokenIsNotASession() throws Exception {
        when(siteConfig.isPrivate()).thenReturn(true);
        assertThat(run(anonymous(), "GET", "/api/threads/1").getStatus()).isEqualTo(401);
    }

    @Test
    void aSignedInMemberWalksStraightThrough() throws Exception {
        when(siteConfig.isPrivate()).thenReturn(true);
        Authentication session = new UsernamePasswordAuthenticationToken(
                "nube_tinta", null, List.of(new SimpleGrantedAuthority("ROLE_MEMBER")));
        assertThat(run(session, "GET", "/api/threads/1").getStatus()).isEqualTo(200);
    }

    @Test
    void theCorsPreflightIsNeverBlocked() throws Exception {
        when(siteConfig.isPrivate()).thenReturn(true);
        assertThat(run(anonymous(), "OPTIONS", "/api/threads/1").getStatus()).isEqualTo(200);
    }

    private static AnonymousAuthenticationToken anonymous() {
        return new AnonymousAuthenticationToken("clave", "anonimo",
                List.of(new SimpleGrantedAuthority("ROLE_ANONYMOUS")));
    }

    private MockHttpServletResponse run(Authentication session, String method, String path) throws Exception {
        SecurityContextHolder.clearContext();
        if (session != null) {
            SecurityContextHolder.getContext().setAuthentication(session);
        }
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(new MockHttpServletRequest(method, path), response, new MockFilterChain());
        return response;
    }
}
