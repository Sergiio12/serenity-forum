package com.serenity.forum.config;

import com.serenity.forum.auth.JwtAuthenticationFilter;
import com.serenity.forum.observability.CorrelationIdFilter;
import com.serenity.forum.security.PrivateModeFilter;
import com.serenity.forum.security.PublicReadEtagFilter;
import com.serenity.forum.security.SecurityRejectionHandler;
import com.serenity.forum.security.SecurityHeadersFilter;
import jakarta.servlet.http.HttpServletResponse;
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
    private final PublicReadEtagFilter publicReadEtagFilter;
    private final AppProperties properties;
    private final CorrelationIdFilter correlationIdFilter;
    private final SecurityRejectionHandler rejections;

    public SecurityConfig(JwtAuthenticationFilter jwtAuthenticationFilter,
            SecurityHeadersFilter securityHeadersFilter, PrivateModeFilter privateModeFilter,
            AppProperties properties, CorrelationIdFilter correlationIdFilter,
            SecurityRejectionHandler rejections, PublicReadEtagFilter publicReadEtagFilter) {
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
        this.securityHeadersFilter = securityHeadersFilter;
        this.privateModeFilter = privateModeFilter;
        this.publicReadEtagFilter = publicReadEtagFilter;
        this.properties = properties;
        this.correlationIdFilter = correlationIdFilter;
        this.rejections = rejections;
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
                        // The member prefix is public, but the routes about *me*
                        // are not: they read the signed-in account, so an
                        // anonymous request has to be refused here, by the entry
                        // point, instead of reaching a controller that
                        // dereferences a principal that does not exist (a 500
                        // caused by the caller, and a leak of which routes exist).
                        // Order matters: this must come before the permitAll below.
                        .requestMatchers("/api/members/me", "/api/members/me/**", "/api/tags/watched")
                        .authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/categories/**", "/api/threads/**", "/api/members/**",
                                "/api/search", "/api/whats-new", "/api/trophies/**", "/api/stats", "/api/health",
                                "/api/health/ready", "/api/prefixes", "/api/tags/**", "/api/presence/**",
                                "/api/feed/**", "/api/events/**", "/api/site",
                                // A permalink is followed, and the reactions of a message
                                // read, by anyone the thread is public to; both answers
                                // apply the same visibility as the thread.
                                "/api/posts/*/location", "/api/posts/*/reactions")
                        .permitAll()
                        .requestMatchers("/api/auth/register", "/api/auth/login", "/api/auth/login/verify",
                                "/api/auth/username-available", "/api/notifications/stream",
                                "/api/search/quick")
                        .permitAll()
                        // There is no /api/system/** any more. Technical observability
                        // moved to the external audit service, which has its own
                        // operators and does not share credentials with this
                        // application: an administrator here is not an operator there.
                        // Those paths now fall through to the 404 every unknown route
                        // gets, which is what "the endpoint no longer exists" should
                        // look like from the outside.
                        .anyRequest()
                        .authenticated())
                .exceptionHandling(handling -> handling
                        .authenticationEntryPoint((request, response, ex) -> rejections.reject(request, response,
                                HttpServletResponse.SC_UNAUTHORIZED, SecurityRejectionHandler.UNAUTHENTICATED, ex))
                        .accessDeniedHandler((request, response, ex) -> rejections.reject(request, response,
                                HttpServletResponse.SC_FORBIDDEN, SecurityRejectionHandler.FORBIDDEN, ex)))
                .addFilterBefore(correlationIdFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterAfter(privateModeFilter, JwtAuthenticationFilter.class)
                .addFilterBefore(securityHeadersFilter, PrivateModeFilter.class)
                // After the private-mode gate: a board that answers 403 to guests
                // must not hand them a tag first. It wraps the response from here
                // on, so everything downstream —authorization included— is what
                // gets hashed.
                .addFilterAfter(publicReadEtagFilter, PrivateModeFilter.class);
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
    public FilterRegistrationBean<CorrelationIdFilter> correlationIdRegistration(CorrelationIdFilter filter) {
        FilterRegistrationBean<CorrelationIdFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    @Bean
    public FilterRegistrationBean<PublicReadEtagFilter> publicReadEtagRegistration(PublicReadEtagFilter filter) {
        FilterRegistrationBean<PublicReadEtagFilter> registration = new FilterRegistrationBean<>(filter);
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


}
