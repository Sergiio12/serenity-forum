package com.serenity.forum.config;

import com.serenity.forum.auth.JwtAuthenticationFilter;
import com.serenity.forum.observability.CorrelationIdFilter;
import com.serenity.forum.security.PrivateModeFilter;
import com.serenity.forum.security.PublicReadEtagFilter;
import com.serenity.forum.security.RequestBodyLimitFilter;
import com.serenity.forum.security.SecurityRejectionHandler;
import com.serenity.forum.security.SecurityHeadersFilter;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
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
                        .requestMatchers(PublicRoutes.ALWAYS_AUTHENTICATED)
                        .authenticated()
                        // The staff consoles (PublicRoutes.STAFF_PREFIXES) have
                        // no role rule here on purpose: an administrator may
                        // delegate one permission to a member who is not staff
                        // (PermissionCatalog). Their perimeter is
                        // StaffConsoleInterceptor —role or any grant, before
                        // argument binding— and each handler's granular check
                        // (S-27).
                        // The lists live in PublicRoutes so the OpenAPI document
                        // can say which operations need no token without a second
                        // copy that drifts.
                        .requestMatchers(HttpMethod.GET, PublicRoutes.PUBLIC_GET)
                        .permitAll()
                        .requestMatchers(PublicRoutes.PUBLIC_ANY)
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
     * BCrypt password hashing, at the cost the deployment configures
     * ({@code serenity.security.password-cost}, 12 by default). The encoder
     * still verifies hashes made with any other cost, and
     * {@link PasswordEncoder#upgradeEncoding} tells the sign-in when one is
     * weaker than the current setting so it can be replaced.
     */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(properties.security().effectivePasswordCost());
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

    /**
     * The body ceiling runs first of all, outside the security chain: nothing
     * —not even the JSON of a sign-in— should be read before it has looked at
     * {@code Content-Length} (S-23).
     */
    @Bean
    public FilterRegistrationBean<RequestBodyLimitFilter> requestBodyLimitRegistration(
            RequestBodyLimitFilter filter) {
        FilterRegistrationBean<RequestBodyLimitFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
        registration.addUrlPatterns("/api/*");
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
        // A browser on another origin only sees the simple response headers;
        // the wait of a 429 and the validator of the public reads must be opted in.
        configuration.setExposedHeaders(List.of("Retry-After", "ETag"));
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", configuration);
        return source;
    }


}
