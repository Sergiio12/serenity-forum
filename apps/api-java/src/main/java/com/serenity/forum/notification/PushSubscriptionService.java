package com.serenity.forum.notification;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.config.AppProperties;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Registers and revokes browser push endpoints. Validation happens before any
 * row is written: a malformed endpoint or key must never reach the delivery
 * worker, where it would otherwise fail much later and repeatedly.
 */
@Service
public class PushSubscriptionService {

    private static final int P256DH_BYTES = 65;
    private static final int AUTH_BYTES = 16;
    private static final int MAX_ENDPOINT_LENGTH = 2048;

    /**
     * Devices one account may keep subscribed. Every notification becomes one
     * HTTPS request per row, so without a ceiling a member could point
     * thousands of «endpoints» at a host of their choosing and have the forum
     * flood it on each mention (S-76). Beyond the ceiling the oldest device
     * gives way: browsers rotate endpoints, the newest ones are the live ones.
     */
    static final int MAX_PER_USER = 8;

    private final PushSubscriptionRepository subscriptions;
    private final UserRepository users;
    private final AppProperties properties;

    public PushSubscriptionService(PushSubscriptionRepository subscriptions, UserRepository users,
            AppProperties properties) {
        this.subscriptions = subscriptions;
        this.users = users;
        this.properties = properties;
    }

    /** Returns whether push is configured and whether this member has an endpoint. */
    @Transactional(readOnly = true)
    public PushConfigDto config(String username) {
        ForumUser user = requireUser(username);
        AppProperties.Push push = pushProperties();
        return new PushConfigDto(push.enabled() && hasVapidKeys(push),
                publicKeyOrNull(push), subscriptions.existsByUserId(user.getId()));
    }

    /**
     * Stores or refreshes the endpoint. Browsers can rotate their keys while
     * keeping the endpoint, so an existing row is updated rather than copied.
     */
    @Transactional
    public PushConfigDto subscribe(String username, PushSubscriptionRequest request) {
        AppProperties.Push push = pushProperties();
        if (!push.enabled() || !hasVapidKeys(push)) {
            throw new BadRequestException("Las notificaciones push no están configuradas en este foro.");
        }
        if (request == null || request.keys() == null) {
            throw new BadRequestException("Faltan las credenciales del dispositivo.");
        }
        String endpoint = normalizedEndpoint(request.endpoint());
        validateKey("p256dh", request.keys().p256dh(), P256DH_BYTES);
        validateKey("auth", request.keys().auth(), AUTH_BYTES);
        ForumUser user = requireUser(username);
        PushSubscription subscription = subscriptions.findIncludingDeletedByEndpoint(endpoint)
                .orElseGet(PushSubscription::new);
        if (subscription.getId() != null && !subscription.isDeleted()
                && !subscription.getUser().getId().equals(user.getId())
                && !sameBrowserKeys(subscription, request)) {
            throw new ConflictException("Ese dispositivo ya está vinculado a otra cuenta.");
        }
        if (subscription.getId() == null || subscription.isDeleted()) {
            retireOldestBeyondCeiling(user);
        }
        subscription.setUser(user);
        subscription.setEndpoint(endpoint);
        subscription.setP256dh(request.keys().p256dh().trim());
        subscription.setAuth(request.keys().auth().trim());
        if (subscription.isDeleted()) {
            subscription.markRestored();
        }
        subscriptions.save(subscription);
        return config(username);
    }

    /**
     * Answers for one exact browser endpoint without exposing which other
     * account may own it.
     */
    @Transactional(readOnly = true)
    public boolean isSubscribed(String username, String endpoint) {
        if (endpoint == null || endpoint.isBlank()) {
            return false;
        }
        PushSubscription subscription = subscriptions.findByEndpoint(endpoint.trim()).orElse(null);
        return subscription != null && subscription.getUser().getUsername().equals(username);
    }

    /** Revokes one endpoint without exposing whether another member owns it. */
    @Transactional
    public void unsubscribe(String username, String endpoint) {
        if (endpoint == null || endpoint.isBlank()) {
            throw new BadRequestException("Falta el endpoint del dispositivo.");
        }
        PushSubscription subscription = subscriptions.findByEndpoint(endpoint.trim()).orElse(null);
        if (subscription == null || !subscription.getUser().getUsername().equals(username)) {
            return;
        }
        subscription.markDeleted(subscription.getUser().getId());
        subscriptions.save(subscription);
    }

    private AppProperties.Push pushProperties() {
        return properties.push() == null ? AppProperties.Push.disabled() : properties.push();
    }

    private static boolean hasVapidKeys(AppProperties.Push push) {
        return push.publicKey() != null && !push.publicKey().isBlank()
                && push.privateKey() != null && !push.privateKey().isBlank()
                && push.subject() != null && !push.subject().isBlank()
                && WebPushCrypto.isValidVapid(push.publicKey(), push.privateKey());
    }

    private static String publicKeyOrNull(AppProperties.Push push) {
        return push.enabled() && hasVapidKeys(push) ? push.publicKey().trim() : null;
    }

    private static boolean sameBrowserKeys(PushSubscription subscription, PushSubscriptionRequest request) {
        try {
            byte[] storedP256dh = Base64.getUrlDecoder().decode(subscription.getP256dh());
            byte[] submittedP256dh = Base64.getUrlDecoder().decode(request.keys().p256dh().trim());
            byte[] storedAuth = Base64.getUrlDecoder().decode(subscription.getAuth());
            byte[] submittedAuth = Base64.getUrlDecoder().decode(request.keys().auth().trim());
            return MessageDigest.isEqual(storedP256dh, submittedP256dh)
                    && MessageDigest.isEqual(storedAuth, submittedAuth);
        } catch (IllegalArgumentException malformedStoredCredentials) {
            // A legacy/corrupt row must not turn a new registration into a 500.
            // Treat it as owned by the other account until an operator removes it.
            return false;
        }
    }

    /** Keeps the account under {@link #MAX_PER_USER} rows before a new one joins. */
    private void retireOldestBeyondCeiling(ForumUser user) {
        List<PushSubscription> active = subscriptions.findByUserUsername(user.getUsername()).stream()
                .sorted(Comparator.comparing(PushSubscription::getCreatedAt))
                .toList();
        for (int i = 0; i <= active.size() - MAX_PER_USER; i++) {
            PushSubscription oldest = active.get(i);
            oldest.markDeleted(user.getId());
            subscriptions.save(oldest);
        }
    }

    private static String normalizedEndpoint(String raw) {
        if (raw == null || raw.isBlank() || raw.trim().length() > MAX_ENDPOINT_LENGTH) {
            throw new BadRequestException("El endpoint push supera los 2048 caracteres o está vacío.");
        }
        String endpoint = raw.trim();
        validateEndpoint(endpoint);
        return endpoint;
    }

    private static void validateEndpoint(String raw) {
        try {
            URI endpoint = URI.create(raw);
            if (!"https".equalsIgnoreCase(endpoint.getScheme()) || endpoint.getHost() == null
                    || endpoint.getUserInfo() != null
                    || (endpoint.getPort() != -1 && endpoint.getPort() != 443)
                    || !isPublicHostName(endpoint.getHost())) {
                throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("El endpoint push no es una URL HTTPS válida.");
        }
    }

    /**
     * Whether the host looks like a public push service and not something
     * inside the deployment. The server later POSTs to this address on the
     * member's word, so a loopback, private or link-local literal, a bare name
     * without a dot or an internal suffix would turn the push delivery into a
     * probe of the network behind the API. Browsers only hand out public
     * names (Google, Mozilla, Apple, Microsoft), so nothing legitimate is lost.
     */
    static boolean isPublicHostName(String host) {
        String name = host.toLowerCase(Locale.ROOT);
        if (name.startsWith("[") || name.indexOf(':') >= 0) {
            // IPv6 literal: never a browser push service.
            return false;
        }
        if (name.matches("\\d{1,3}(\\.\\d{1,3}){3}")) {
            // IPv4 literal, public or not: push services are named hosts.
            return false;
        }
        if (name.indexOf('.') < 0 || name.endsWith(".")) {
            return false;
        }
        return !(name.equals("localhost") || name.endsWith(".localhost") || name.endsWith(".local")
                || name.endsWith(".internal") || name.endsWith(".arpa") || name.endsWith(".home.arpa"));
    }

    private static void validateKey(String label, String raw, int expectedBytes) {
        try {
            if (raw == null || raw.isBlank()) {
                throw new IllegalArgumentException();
            }
            byte[] decoded = Base64.getUrlDecoder().decode(raw.trim());
            if (decoded.length != expectedBytes) {
                throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("La clave push {0} no tiene el formato esperado.", label);
        }
    }

    private ForumUser requireUser(String username) {
        return users.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }
}
