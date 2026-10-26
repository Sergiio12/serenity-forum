package com.serenity.forum.security;

import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;

/**
 * Tells whether a resolved address belongs to the network behind the API
 * rather than to the public Internet. Used before any outbound request whose
 * target a member chose (today only the Web Push endpoint): the server would
 * otherwise become a blind probe of loopback, private, link-local and cloud
 * metadata ranges.
 *
 * <p>The JDK flags cover RFC 1918, loopback, link-local and multicast, but
 * {@link InetAddress#isSiteLocalAddress()} only knows the deprecated
 * {@code fec0::/10}: unique-local IPv6 ({@code fc00::/7}, used by container
 * networks and by the IPv6 instance metadata of some clouds), carrier-grade
 * NAT ({@code 100.64.0.0/10}), the benchmark block ({@code 198.18.0.0/15}),
 * {@code 192.0.0.0/24}, {@code 0.0.0.0/8} and the IPv4-embedding prefixes
 * ({@code 64:ff9b::/96}, {@code 2002::/16}) are checked here (S-77).
 */
public final class PrivateNetwork {

    private PrivateNetwork() {
    }

    /** True when sending to this address would reach something that is not public. */
    public static boolean isInternal(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
                || address.isSiteLocalAddress() || address.isMulticastAddress()) {
            return true;
        }
        byte[] raw = address.getAddress();
        if (address instanceof Inet4Address) {
            return isInternalV4(raw);
        }
        if (address instanceof Inet6Address) {
            int first = raw[0] & 0xff;
            if ((first & 0xfe) == 0xfc) {
                return true; // fc00::/7 unique local
            }
            if (first == 0x20 && (raw[1] & 0xff) == 0x02) {
                return isInternalV4(new byte[] {raw[2], raw[3], raw[4], raw[5]}); // 2002::/16 (6to4)
            }
            if (first == 0x00 && (raw[1] & 0xff) == 0x64 && (raw[2] & 0xff) == 0xff && (raw[3] & 0xff) == 0x9b
                    && allZero(raw, 4, 12)) {
                return isInternalV4(new byte[] {raw[12], raw[13], raw[14], raw[15]}); // 64:ff9b::/96 (NAT64)
            }
        }
        return false;
    }

    private static boolean isInternalV4(byte[] raw) {
        int a = raw[0] & 0xff;
        int b = raw[1] & 0xff;
        int c = raw[2] & 0xff;
        return a == 0 // 0.0.0.0/8 "this network"
                || a == 10 || a == 127
                || (a == 100 && b >= 64 && b <= 127) // 100.64.0.0/10 carrier-grade NAT
                || (a == 169 && b == 254)
                || (a == 172 && b >= 16 && b <= 31)
                || (a == 192 && b == 168)
                || (a == 192 && b == 0 && c == 0) // 192.0.0.0/24 IETF protocol assignments
                || (a == 198 && (b == 18 || b == 19)) // 198.18.0.0/15 benchmarking
                || a >= 224; // multicast and reserved
    }

    private static boolean allZero(byte[] raw, int from, int to) {
        for (int i = from; i < to; i++) {
            if (raw[i] != 0) {
                return false;
            }
        }
        return true;
    }
}
