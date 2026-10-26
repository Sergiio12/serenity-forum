package com.serenity.forum.security;

import jakarta.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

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
     * The network of an address, for records that outlive the address itself
     * (S-90). The login history forgets an address after ninety days and the
     * erasure of an account removes it; the security trail keeps its rows for
     * good, so what it stores is the {@code /24} of an IPv4 address or the
     * {@code /48} of an IPv6 one: enough to tell "the same network as this
     * other account" apart, not enough to point at one household. Parsed by
     * hand —never resolved— so a header that is not an address literal cannot
     * trigger a lookup; anything unparseable answers a placeholder.
     */
    public static String network(String address) {
        String candidate = address == null ? "" : address.trim();
        if (candidate.matches(IPV4_LITERAL)) {
            return candidate.substring(0, candidate.lastIndexOf('.')) + ".0/24";
        }
        int[] groups = candidate.contains(":") ? ipv6Groups(candidate) : null;
        if (groups == null) {
            return "?";
        }
        if (groups[0] == 0 && groups[1] == 0 && groups[2] == 0 && groups[3] == 0 && groups[4] == 0
                && groups[5] == 0xffff) {
            // IPv4 mapped into IPv6 (::ffff:a.b.c.d): back to the /24.
            return (groups[6] >> 8) + "." + (groups[6] & 0xff) + "." + (groups[7] >> 8) + ".0/24";
        }
        return String.format(Locale.ROOT, "%x:%x:%x::/48", groups[0], groups[1], groups[2]);
    }

    /** The eight 16-bit groups of an IPv6 literal (with {@code ::} and an embedded IPv4 tail), or null. */
    private static int[] ipv6Groups(String literal) {
        String text = literal;
        int dot = text.lastIndexOf('.');
        if (dot >= 0) {
            int tailStart = text.lastIndexOf(':') + 1;
            String tail = text.substring(tailStart);
            if (!tail.matches(IPV4_LITERAL)) {
                return null;
            }
            String[] octets = tail.split("\\.");
            int[] o = new int[4];
            for (int i = 0; i < 4; i++) {
                o[i] = Integer.parseInt(octets[i]);
                if (o[i] > 255) {
                    return null;
                }
            }
            text = text.substring(0, tailStart) + Integer.toHexString((o[0] << 8) | o[1]) + ":"
                    + Integer.toHexString((o[2] << 8) | o[3]);
        }
        String[] halves = text.split("::", -1);
        if (halves.length > 2) {
            return null;
        }
        List<Integer> head = hexGroups(halves[0]);
        List<Integer> tail = halves.length == 2 ? hexGroups(halves[1]) : List.of();
        if (head == null || tail == null || head.size() + tail.size() > 8
                || (halves.length == 1 && head.size() != 8)) {
            return null;
        }
        int[] groups = new int[8];
        for (int i = 0; i < head.size(); i++) {
            groups[i] = head.get(i);
        }
        for (int i = 0; i < tail.size(); i++) {
            groups[8 - tail.size() + i] = tail.get(i);
        }
        return groups;
    }

    private static List<Integer> hexGroups(String part) {
        if (part.isEmpty()) {
            return List.of();
        }
        List<Integer> groups = new ArrayList<>();
        for (String group : part.split(":", -1)) {
            if (group.isEmpty() || group.length() > 4 || !group.matches("[0-9A-Fa-f]+")) {
                return null;
            }
            groups.add(Integer.parseInt(group, 16));
        }
        return groups;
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
