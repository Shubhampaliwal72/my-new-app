package com.yourname.messenger.config;

import jakarta.servlet.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpServletResponseWrapper;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.io.IOException;
import java.util.EnumSet;

/**
 * Web Configuration: Authoritative CORS configuration for all REST and system endpoints.
 * Handles both regular requests and preflight OPTIONS requests across:
 * - "null" (Electron file:// renderer)
 * - "file://"
 * - "app://"
 * - "http://localhost:*"
 * - "http://127.0.0.1:*"
 *
 * Guarantees no duplicate Access-Control-Allow-Origin headers and disables credentials.
 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    /**
     * Single authoritative CORS filter registered at HIGHEST_PRECEDENCE across
     * all servlet dispatcher types (REQUEST, FORWARD, ERROR, ASYNC).
     * Eliminates Spring MVC DefaultCorsProcessor conflicts and guarantees
     * valid CORS headers on all endpoints (/api/health, /api/profile, /api/peers, /api/peers/all, etc.).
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
                String allowedOrigin = resolveAllowedOrigin(origin);

                if (allowedOrigin != null) {
                    response.setHeader("Access-Control-Allow-Origin", allowedOrigin);
                } else if (origin == null) {
                    response.setHeader("Access-Control-Allow-Origin", "*");
                }

                response.setHeader("Access-Control-Allow-Credentials", "false");
                response.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH, HEAD");
                response.setHeader("Access-Control-Allow-Headers", "*");
                response.setHeader("Access-Control-Expose-Headers", "*");
                response.setHeader("Access-Control-Max-Age", "3600");

                // Immediately return 200 OK for preflight OPTIONS requests
                if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
                    response.setStatus(HttpServletResponse.SC_OK);
                    response.setContentLength(0);
                    return;
                }

                // Wrap response to deduplicate any downstream CORS headers and preserve allowedOrigin
                HttpServletResponseWrapper wrapper = new HttpServletResponseWrapper(response) {
                    @Override
                    public void addHeader(String name, String value) {
                        if (isCorsHeader(name)) {
                            super.setHeader(name, value);
                            return;
                        }
                        super.addHeader(name, value);
                    }

                    @Override
                    public void setHeader(String name, String value) {
                        if ("Access-Control-Allow-Origin".equalsIgnoreCase(name) && allowedOrigin != null) {
                            super.setHeader(name, allowedOrigin);
                            return;
                        }
                        super.setHeader(name, value);
                    }

                    private boolean isCorsHeader(String name) {
                        return name != null && name.toLowerCase().startsWith("access-control-");
                    }
                };

                chain.doFilter(req, wrapper);
            }

            private String resolveAllowedOrigin(String origin) {
                if (origin == null || origin.trim().isEmpty()) {
                    return "*";
                }
                String clean = origin.trim();
                if ("null".equalsIgnoreCase(clean)) {
                    return "null";
                }
                if (clean.startsWith("file:") || clean.startsWith("app:")) {
                    return clean;
                }
                if (clean.startsWith("http://localhost") || clean.startsWith("http://127.0.0.1") ||
                    clean.startsWith("https://localhost") || clean.startsWith("https://127.0.0.1") ||
                    clean.startsWith("vscode-webview:") || clean.startsWith("devtools:")) {
                    return clean;
                }
                return null;
            }
        });

        registrationBean.setOrder(Ordered.HIGHEST_PRECEDENCE);
        registrationBean.addUrlPatterns("/*");
        registrationBean.setDispatcherTypes(EnumSet.of(
                DispatcherType.REQUEST,
                DispatcherType.FORWARD,
                DispatcherType.ERROR,
                DispatcherType.ASYNC
        ));
        return registrationBean;
    }
}
