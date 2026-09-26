package com.yourname.messenger.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Thread execution configuration.
 * Provides managed ExecutorService instances for background socket listener threads
 * and scheduled tasks, ensuring clean lifecycle management and graceful shutdown.
 */
@Configuration
public class AsyncConfig {

    @Bean(name = "networkListenerExecutor", destroyMethod = "shutdown")
    public ExecutorService networkListenerExecutor() {
        return Executors.newCachedThreadPool(new CustomThreadFactory("lan-net-listener-"));
    }

    @Bean(name = "messagingTaskExecutor", destroyMethod = "shutdown")
    public ExecutorService messagingTaskExecutor() {
        return Executors.newFixedThreadPool(10, new CustomThreadFactory("lan-tcp-worker-"));
    }

    @Bean(name = "scheduledNetworkExecutor", destroyMethod = "shutdown")
    public ScheduledExecutorService scheduledNetworkExecutor() {
        return Executors.newScheduledThreadPool(2, new CustomThreadFactory("lan-timer-"));
    }

    private static class CustomThreadFactory implements ThreadFactory {
        private final String prefix;
        private final AtomicInteger threadNumber = new AtomicInteger(1);

        public CustomThreadFactory(String prefix) {
            this.prefix = prefix;
        }

        @Override
        public Thread newThread(Runnable r) {
            Thread t = new Thread(r, prefix + threadNumber.getAndIncrement());
            t.setDaemon(true);
            return t;
        }
    }
}
