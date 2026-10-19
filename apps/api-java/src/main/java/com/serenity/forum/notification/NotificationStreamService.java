package com.serenity.forum.notification;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;

/**
 * Server-sent events for live notifications: one emitter per open tab,
 * heartbeat comments to keep proxies and browsers from timing out, and
 * instant pushes whenever the bell data changes. No external broker.
 */
@Service
public class NotificationStreamService {

    private static final Logger log = LoggerFactory.getLogger(NotificationStreamService.class);

    /** Open streams one account may hold at once; beyond it the oldest is closed. */
    static final int MAX_TABS_PER_MEMBER = 8;

    private final Map<String, List<SseEmitter>> emitters = new ConcurrentHashMap<>();

    private final ScheduledExecutorService heartbeat = Executors.newSingleThreadScheduledExecutor(runnable -> {
        Thread thread = new Thread(runnable, "sse-heartbeat");
        thread.setDaemon(true);
        return thread;
    });

    @PostConstruct
    void startHeartbeat() {
        heartbeat.scheduleAtFixedRate(this::beat, 25, 25, TimeUnit.SECONDS);
    }

    @PreDestroy
    void stop() {
        heartbeat.shutdownNow();
        emitters.values().forEach(list -> list.forEach(SseEmitter::complete));
        emitters.clear();
    }

    /**
     * Registers one tab. A timeout of 0 means "until the client disconnects".
     * A member keeps at most {@link #MAX_TABS_PER_MEMBER} streams: opening
     * another closes the oldest, so a script holding thousands of connections
     * with one token cannot pin that many container slots (S-25).
     */
    public SseEmitter subscribe(String username) {
        SseEmitter emitter = new SseEmitter(0L);
        List<SseEmitter> list = emitters.computeIfAbsent(username, ignored -> new CopyOnWriteArrayList<>());
        while (list.size() >= MAX_TABS_PER_MEMBER) {
            SseEmitter oldest;
            try {
                oldest = list.remove(0);
            } catch (IndexOutOfBoundsException raced) {
                break;
            }
            try {
                oldest.complete();
            } catch (RuntimeException alreadyClosed) {
                // The tab had gone away on its own; nothing left to release.
            }
        }
        list.add(emitter);
        Runnable drop = () -> list.remove(emitter);
        emitter.onCompletion(drop);
        emitter.onTimeout(drop);
        emitter.onError(ignored -> drop.run());
        return emitter;
    }

    /**
     * Closes every stream of a member, now: the sessions were revoked and a
     * channel that was opened with one of them must not outlive it (S-37).
     * The browser's EventSource will try to reconnect and get a 401 for its
     * old ticket; a tab that is still signed in asks for a new one.
     */
    public void disconnect(String username) {
        List<SseEmitter> list = emitters.remove(username);
        if (list == null) {
            return;
        }
        for (SseEmitter emitter : list) {
            try {
                emitter.complete();
            } catch (RuntimeException alreadyClosed) {
                // The tab had gone away on its own; nothing left to release.
            }
        }
    }

    /** Streams currently open for one member, for the tests of the ceiling. */
    public int openStreams(String username) {
        List<SseEmitter> list = emitters.get(username);
        return list == null ? 0 : list.size();
    }

    /** Pushes one event to every open tab of the member; silent if none. */
    public void push(String username, String eventName, Object payload) {
        List<SseEmitter> list = emitters.get(username);
        if (list == null || list.isEmpty()) {
            return;
        }
        for (SseEmitter emitter : list) {
            try {
                emitter.send(SseEmitter.event().name(eventName).data(payload));
            } catch (IOException | IllegalStateException broken) {
                list.remove(emitter);
            }
        }
        if (list.isEmpty()) {
            emitters.remove(username, list);
        }
    }

    /** Comment-only frame so intermediaries never close an idle stream. */
    private void beat() {
        for (Map.Entry<String, List<SseEmitter>> entry : emitters.entrySet()) {
            for (SseEmitter emitter : entry.getValue()) {
                try {
                    emitter.send(SseEmitter.event().comment("heartbeat"));
                } catch (IOException | IllegalStateException broken) {
                    entry.getValue().remove(emitter);
                }
            }
        }
        emitters.entrySet().removeIf(item -> item.getValue().isEmpty());
        log.debug("SSE heartbeat for {} tab(s)", emitters.size());
    }
}
