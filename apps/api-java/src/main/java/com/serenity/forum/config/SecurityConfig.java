package com.serenity.forum.config;

import com.serenity.forum.auth.JwtAuthenticationFilter;
import com.serenity.forum.observability.RequestContextFilter;
import com.serenity.forum.observability.SystemLogService;
import com.serenity.forum.security.AuthRejectionAuditor;
import com.serenity.forum.security.PrivateModeFilter;
import com.serenity.forum.security.SecurityHeadersFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

/**
 * Stateless security configuration: public reads, authenticated writes, JWT bearer tokens.
 */
@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final SecurityHeadersFilter securityHeadersFilter;
    private final PrivateModeFilter privateModeFilter;
    private final AppProperties properties;
    private final SystemLogService systemLogService;
    private final AuthRejectionAuditor rejectionAuditor;
    private final RequestContextFilter requestContextFilter;

    public SecurityConfig(JwtAuthenticationFilter jwtAuthenticationFilter,
            SecurityHeadersFilter securityHeadersFilter, PrivateModeFilter privateModeFilter,
            AppProperties properties, SystemLogService systemLogService,
            AuthRejectionAuditor rejectionAuditor, RequestContextFilter requestContextFilter) {
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
        this.securityHeadersFilter = securityHeadersFilter;
        this.privateModeFilter = privateModeFilter;
        this.properties = properties;
        this.systemLogService = systemLogService;
        this.rejectionAuditor = rejectionAuditor;
        this.requestContextFilter = requestContextFilter;
    }

    /**
     * Defines the HTTP security rules of the REST API.
     */
    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http.csrf(csrf -> csrf.disable())
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.GET, "/api/categories/**", "/api/threads/**", "/api/members/**",
                                "/api/search", "/api/whats-new", "/api/trophies/**", "/api/stats", "/api/health",
                                "/api/prefixes", "/api/tags/**", "/api/presence/**", "/api/feed/**", "/api/site")
                        .permitAll()
                        .requestMatchers("/api/auth/register", "/api/auth/login", "/api/auth/login/verify",
                                "/api/auth/username-available", "/api/notifications/stream",
                                "/api/search/quick")
                        .permitAll()
                        // The observability console is administrators only, and the
                        // refusal is signed here rather than in the service so that a
                        // denied signed-in account lands in both lanes of the journal
                        // —the incident and the audit row naming the actor— tied to the
                        // correlation of the very request that was refused.
                        .requestMatchers("/api/system/**")
                        .hasRole("ADMIN")
                        .anyRequest()
                        .authenticated())
                .exceptionHandling(handling -> handling
                        .authenticationEntryPoint(
                                (request, response, ex) -> reject(request, response, 401, "No autenticado.", ex))
                        .accessDeniedHandler(
                                (request, response, ex) -> reject(request, response, 403, "No tienes permisos.", ex)))
                .addFilterBefore(requestContextFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterAfter(privateModeFilter, JwtAuthenticationFilter.class)
                .addFilterBefore(securityHeadersFilter, PrivateModeFilter.class);
        return http.build();
    }

    /**
     * BCrypt password hashing.
     */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    /**
     * The hardening filters must only run inside the security chain, where the
     * JWT filter has already resolved the session; without this registration
     * Spring Boot would also run them before security, where nobody is
     * authenticated yet.
     */
    @Bean
    public FilterRegistrationBean<SecurityHeadersFilter> securityHeadersRegistration(
            SecurityHeadersFilter filter) {
        FilterRegistrationBean<SecurityHeadersFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    @Bean
    public FilterRegistrationBean<PrivateModeFilter> privateModeRegistration(PrivateModeFilter filter) {
        FilterRegistrationBean<PrivateModeFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    @Bean
    public FilterRegistrationBean<RequestContextFilter> requestContextRegistration(RequestContextFilter filter) {
        FilterRegistrationBean<RequestContextFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    private CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOriginPatterns(properties.cors().allowedOrigins());
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("Authorization", "Content-Type"));
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", configuration);
        return source;
    }

    /**
     * Records the rejection and writes the problem body.
     */
    /**
     * Records the rejection and writes the problem body. A request without a
     * session (401) also lands in the admin security trail with the client
     * address, per the anonymity requirement; a signed-in request lacking the
     * authority (403) carries an actor already and stays in the system log.
     */
    private void reject(HttpServletRequest request, HttpServletResponse response, int status,
            String detail, Exception ex) throws IOException {
        systemLogService.captureFilterReject(status, request.getRequestURI(), request.getMethod(),
                ex);
        if (status == HttpServletResponse.SC_UNAUTHORIZED) {
            rejectionAuditor.record(request);
        } else {
            rejectionAuditor.recordForbidden(request);
        }
        writeProblem(response, status, detail);
    }

    private static void writeProblem(HttpServletResponse response, int status, String detail) throws IOException {
        response.setStatus(status);
        response.setContentType("application/problem+json");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write("{\"title\":\"" + status + "\",\"status\":" + status
                + ",\"detail\":\"" + detail + "\"}");
    }
}
