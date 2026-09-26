package com.serenity.forum.config;

import com.serenity.forum.security.SanctionWriteInterceptor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Wiring of the web layer that belongs after routing, not inside the security
 * chain: an interceptor sees the mapped handler, runs once the session is
 * resolved and its rejections come out through the same handler as any other
 * domain exception, with the same problem document.
 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final SanctionWriteInterceptor sanctions;

    public WebConfig(SanctionWriteInterceptor sanctions) {
        this.sanctions = sanctions;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(sanctions).addPathPatterns("/api/**");
    }
}
