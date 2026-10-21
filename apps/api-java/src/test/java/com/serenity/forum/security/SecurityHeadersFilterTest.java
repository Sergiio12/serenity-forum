package com.serenity.forum.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * What every answer of the API says about itself: do not frame me, do not sniff
 * me, do not keep me —and the one header that only means anything when the
 * member's connection was encrypted.
 */
class SecurityHeadersFilterTest {

    private static final String HSTS = "max-age=31536000; includeSubDomains";

    private final SecurityHeadersFilter filter = new SecurityHeadersFilter();

    @Test
    void everyAnswerCarriesTheHardeningHeaders() throws Exception {
        MockHttpServletResponse response = run(new MockHttpServletRequest("GET", "/api/threads/1"));

        assertThat(response.getHeader("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(response.getHeader("X-Frame-Options")).isEqualTo("DENY");
        assertThat(response.getHeader("Referrer-Policy")).isEqualTo("no-referrer");
        assertThat(response.getHeader("Content-Security-Policy"))
                .isEqualTo("default-src 'none'; frame-ancestors 'none'");
        assertThat(response.getHeader("Permissions-Policy"))
                .isEqualTo("camera=(), microphone=(), geolocation=(), payment=(), usb=(), "
                        + "accelerometer=(), gyroscope=(), magnetometer=(), browsing-topics=()");
        assertThat(response.getHeader("Cross-Origin-Resource-Policy")).isEqualTo("same-origin");
        assertThat(response.getHeader("Cross-Origin-Opener-Policy")).isEqualTo("same-origin");
        assertThat(response.getHeader("X-Permitted-Cross-Domain-Policies")).isEqualTo("none");
    }

    @Test
    void theAuthenticationEndpointsAreNeverStored() throws Exception {
        assertThat(run(new MockHttpServletRequest("POST", "/api/auth/login")).getHeader("Cache-Control"))
                .isEqualTo("no-store");
        assertThat(run(new MockHttpServletRequest("GET", "/api/threads/1")).getHeader("Cache-Control"))
                .as("el resto de las rutas no tiene por qué prohibir la caché aquí")
                .isNull();
    }

    @Test
    void healthProbesAreNeverStoredByAnIntermediary() throws Exception {
        assertThat(run(new MockHttpServletRequest("GET", "/api/health")).getHeader("Cache-Control"))
                .isEqualTo("no-store");
        assertThat(run(new MockHttpServletRequest("GET", "/api/health/ready")).getHeader("Cache-Control"))
                .isEqualTo("no-store");
    }

    @Test
    void aBearerResponseIsNeverStoredEvenOnAnOtherwisePublicPath() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/site");
        request.addHeader("Authorization", "Bearer token");

        assertThat(run(request).getHeader("Cache-Control")).isEqualTo("no-store");
    }

    @Test
    void hstsTravelsOnlyWhenTheConnectionWasEncrypted() throws Exception {
        assertThat(run(new MockHttpServletRequest("GET", "/api/site")).getHeader("Strict-Transport-Security"))
                .as("por HTTP plano ningún navegador lo honraría")
                .isNull();

        MockHttpServletRequest secure = new MockHttpServletRequest("GET", "/api/site");
        secure.setSecure(true);
        assertThat(run(secure).getHeader("Strict-Transport-Security")).isEqualTo(HSTS);

        MockHttpServletRequest proxied = new MockHttpServletRequest("GET", "/api/site");
        proxied.addHeader("X-Forwarded-Proto", "HTTPS");
        assertThat(run(proxied).getHeader("Strict-Transport-Security"))
                .as("detrás del proxy que termina el TLS la petición llega como HTTP")
                .isEqualTo(HSTS);

        MockHttpServletRequest plainProxy = new MockHttpServletRequest("GET", "/api/site");
        plainProxy.addHeader("X-Forwarded-Proto", "http");
        assertThat(run(plainProxy).getHeader("Strict-Transport-Security"))
                .as("la palabra del proxy vale en los dos sentidos")
                .isNull();
    }

    @Test
    void theChainAlwaysRuns() throws Exception {
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(new MockHttpServletRequest("GET", "/api/site"), new MockHttpServletResponse(), chain);
        assertThat(chain.getRequest()).as("la petición sigue su camino").isNotNull();
    }

    private MockHttpServletResponse run(MockHttpServletRequest request) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response;
    }
}
