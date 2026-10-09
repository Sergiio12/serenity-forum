package com.serenity.forum.notification;

import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import jakarta.annotation.PreDestroy;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * Optional asynchronous Web Push delivery. It runs after the notification
 * transaction commits and has a bounded queue: a provider outage can never
 * hold up posting or turn a burst of replies into unbounded heap growth.
 */
@Service
public class PushDeliveryService {

    private final PushSubscriptionRepository subscriptions;
    private final WebPushSender sender;
    private final ExecutorService worker = new ThreadPoolExecutor(2, 2, 0L, TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<>(256), runnable -> {
                Thread thread = new Thread(runnable, "web-push-delivery");
                thread.setDaemon(true);
                return thread;
            }, new ThreadPoolExecutor.DiscardPolicy());

    public PushDeliveryService(PushSubscriptionRepository subscriptions, WebPushSender sender) {
        this.subscriptions = subscriptions;
        this.sender = sender;
    }

    /** Enqueues delivery only after the current database transaction commits. */
    public void enqueue(String username, Payload payload) {
        if (!sender.enabled()) {
            return;
        }
        Runnable delivery = () -> deliver(username, payload);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    worker.execute(delivery);
                }
            });
        } else {
            worker.execute(delivery);
        }
    }

    /** Stops the optional worker during a graceful API shutdown. */
    @PreDestroy
    void stop() {
        worker.shutdownNow();
    }

    private void deliver(String username, Payload payload) {
        for (PushSubscription subscription : subscriptions.findByUserUsername(username)) {
            WebPushSender.DeliveryResult result = sender.send(subscription, payload);
            if (result == WebPushSender.DeliveryResult.EXPIRED) {
                // Provider 404/410 means the browser removed the endpoint. Do
                // not retry it forever; retain the row as an audit trail.
                subscription.markDeleted(null);
                subscriptions.save(subscription);
            }
        }
    }

    /** JSON payload understood by the service worker's push handler. */
    public record Payload(String title, String body, String url, String tag) {
    }
}
