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
 * Web Configuration: Dynamic, universal CORS configuration for all REST and system endpoints.
 * Reflects back ANY origin that makes a request (LAN IP addresses, mobile hotspots, localhost,
 * file://, null, custom dev ports, etc.), with Access-Control-Allow-Credentials: false.
 *
 * Ensures this decentralized LAN messenger operates seamlessly across dynamic IP networks,
 * Wi-Fi changes, iPhone personal hotspots, and multihomed interfaces without CORS rejections.
 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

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
                // Reflect back the exact incoming Origin header value, or "*" if none was provided
                String allowedOrigin = (origin != null && !origin.trim().isEmpty()) ? origin.trim() : "*";

                response.setHeader("Access-Control-Allow-Origin", allowedOrigin);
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

                // Wrap response to deduplicate downstream CORS headers and preserve allowedOrigin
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
                        if ("Access-Control-Allow-Origin".equalsIgnoreCase(name)) {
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
