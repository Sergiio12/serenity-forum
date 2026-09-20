package com.serenity.forum.security;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Resolves the origin address of a request.
 *
 * <p>{@code X-Forwarded-For} is written by whoever sends the request, so it can
 * only be believed when the deployment states how many reverse proxies sit in
 * front of the application. With none declared the header is ignored and the
 * address is the TCP peer; with N declared, the entry counted from the right —
 * the one the outermost trusted proxy appended — is the client. Reading the
 * leftmost entry instead, which a client writes freely, made every limit keyed
 * by address bypassable by rotating one header, and let anybody choose the
 * address the security trail and the login history would record.</p>
 *
 * <p>The policy is applied once at startup from
 * {@code serenity.security.trusted-proxy-hops} and stays write-once: the
 * resolver is also reached from static contexts —
 * {@link com.serenity.forum.observability.ObservabilityContext} — where no bean can be
 * injected.</p>
 */
public final class ClientIp {

    /** Widest address that can be stored: an IPv6 literal with its zone. */
    private static final int MAX_ADDRESS_LENGTH = 45;

    private static final String IPV4_LITERAL = "^([0-9]{1,3}\\.){3}[0-9]{1,3}$";
    private static final String IPV6_LITERAL = "^[0-9A-Fa-f:.]+$";

    /** Reverse proxies in front of the application that the deployment trusts. */
    private static volatile int trustedHops;

    private ClientIp() {
        // Static helper.
    }

    /**
     * Declares how many reverse proxies the deployment trusts. Anything below
     * zero means none, and with none the forwarded header is never read.
     */
    public static void trustProxyHops(int hops) {
        trustedHops = Math.max(0, hops);
    }

    /** How many proxies the resolver currently trusts. */
    public static int trustedProxyHops() {
        return trustedHops;
    }

    /**
     * The address behind the request: the TCP peer, or the address a trusted
     * proxy recorded when the deployment declares proxies in front.
     */
    public static String of(HttpServletRequest request) {
        String peer = request.getRemoteAddr();
        int hops = trustedHops;
        if (hops <= 0) {
            return peer;
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded == null || forwarded.isBlank()) {
            return peer;
        }
        String[] recorded = forwarded.split(",");
        if (recorded.length < hops) {
            // Fewer hops than the declared chain: the header cannot be the
            // product of our own proxies, so nothing in it is trusted.
            return peer;
        }
        String candidate = recorded[recorded.length - hops].trim();
        return isAddressLiteral(candidate) ? candidate : peer;
    }

    /**
     * Address literals only. The resolved value ends up in the security trail,
     * in the login history and in the keys of the rate limits, so it carries no
     * spaces, commas or line breaks however the header was written.
     */
    private static boolean isAddressLiteral(String candidate) {
        if (candidate.isEmpty() || candidate.length() > MAX_ADDRESS_LENGTH) {
            return false;
        }
        return candidate.matches(IPV4_LITERAL) || candidate.matches(IPV6_LITERAL);
    }
}
