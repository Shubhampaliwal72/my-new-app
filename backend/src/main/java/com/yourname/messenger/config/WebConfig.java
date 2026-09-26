package com.yourname.messenger.config;

import jakarta.servlet.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.io.IOException;
import java.util.Set;

/**
 * Web Configuration: Configures CORS with an explicit allowlist and no credentials.
 * Secures the local-only backend by restricting origins to:
 * - "null" (Electron file:// renderer)
 * - "file://"
 * - "app://"
 * - "http://localhost:*"
 * - "http://127.0.0.1:*"
 *
 * Disables Access-Control-Allow-Credentials (set to false) since local REST
 * endpoints do not use cookie/session credentials.
 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    private static final Set<String> STATIC_ALLOWED_ORIGINS = Set.of(
            "null",
            "file://",
            "app://"
    );

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/**")
                .allowedOriginPatterns(
                        "null",
                        "file://*",
                        "app://*",
                        "http://localhost:*",
                        "http://127.0.0.1:*"
                )
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH")
                .allowedHeaders("*")
                .exposedHeaders("*")
                .allowCredentials(false)
                .maxAge(3600);
    }

    /**
     * Highest-precedence CORS filter explicitly checking against the allowlist,
     * answering preflight OPTIONS requests immediately, and keeping allowCredentials=false.
     */
    @Bean
    public FilterRegistrationBean<Filter> customCorsFilter() {
        FilterRegistrationBean<Filter> registrationBean = new FilterRegistrationBean<>();
        registrationBean.setFilter(new Filter() {
            @Override
            public void doFilter(ServletRequest req, ServletResponse res, FilterChain chain)
                    throws IOException, ServletException {
                HttpServletRequest request = (HttpServletRequest) req;
                HttpServletResponse response = (HttpServletResponse) res;

                String origin = request.getHeader("Origin");
                if (origin != null && isOriginAllowed(origin)) {
                    response.setHeader("Access-Control-Allow-Origin", origin);
                } else if (origin == null) {
                    // Direct local non-browser calls
                    response.setHeader("Access-Control-Allow-Origin", "*");
                }

                // Explicitly disable credentials for local security hardening
                response.setHeader("Access-Control-Allow-Credentials", "false");
                response.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH");
                response.setHeader("Access-Control-Allow-Headers", "*");
                response.setHeader("Access-Control-Expose-Headers", "*");
                response.setHeader("Access-Control-Max-Age", "3600");

                if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
                    response.setStatus(HttpServletResponse.SC_OK);
                    return;
                }

                chain.doFilter(req, res);
            }

            private boolean isOriginAllowed(String origin) {
                if (STATIC_ALLOWED_ORIGINS.contains(origin)) {
                    return true;
                }
                return origin.startsWith("http://localhost:") ||
                       origin.startsWith("http://127.0.0.1:") ||
                       origin.startsWith("file://") ||
                       origin.startsWith("app://");
            }
        });

        registrationBean.setOrder(Ordered.HIGHEST_PRECEDENCE);
        registrationBean.addUrlPatterns("/*");
        return registrationBean;
    }
}
