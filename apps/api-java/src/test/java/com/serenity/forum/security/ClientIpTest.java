package com.serenity.forum.security;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Every rate limit, every row of the security trail and the login history are
 * keyed by this address, so what counts as the client is a security decision:
 * the TCP peer, unless the deployment declares the reverse proxies in front of
 * it and the header is then read from the trusted side.
 */
class ClientIpTest {

    private static final String PEER = "192.0.2.10";

    @AfterEach
    void restoresTheDefaultPolicy() {
        ClientIp.trustProxyHops(0);
    }

    @Test
    void withoutDeclaredProxiesTheForwardedHeaderIsNeverRead() {
        ClientIp.trustProxyHops(0);

        assertThat(ClientIp.of(request("203.0.113.9, 10.0.0.9"))).isEqualTo(PEER);
    }

    @Test
    void oneProxyTakesTheAddressItAppended() {
        ClientIp.trustProxyHops(1);

        assertThat(ClientIp.of(request("203.0.113.9, 10.0.0.9"))).isEqualTo("10.0.0.9");
    }

    @Test
    void twoProxiesTakeTheAddressTheOuterOneRecorded() {
        ClientIp.trustProxyHops(2);

        assertThat(ClientIp.of(request("203.0.113.9, 10.0.0.9, 10.0.0.1"))).isEqualTo("10.0.0.9");
    }

    @Test
    void fewerHopsThanDeclaredFallsBackToThePeer() {
        ClientIp.trustProxyHops(3);

        // A single entry cannot be the product of three trusted proxies.
        assertThat(ClientIp.of(request("203.0.113.9"))).isEqualTo(PEER);
    }

    @Test
    void withoutHeaderThePeerWins() {
        ClientIp.trustProxyHops(2);
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
        request.setRemoteAddr(PEER);

        assertThat(ClientIp.of(request)).isEqualTo(PEER);
    }

    @Test
    void anythingThatIsNotAnAddressFallsBackToThePeer() {
        ClientIp.trustProxyHops(1);

        assertThat(ClientIp.of(request("no soy una dirección"))).isEqualTo(PEER);
    }

    @Test
    void theResolvedAddressCannotCarryABreakOrASeparator() {
        ClientIp.trustProxyHops(1);

        // The value is written into the trail as "ip=<address> · <method> …":
        // a break or a middle dot inside it would forge a whole entry.
        String resolved = ClientIp.of(request("203.0.113.9\nip=falsa · DELETE /api/admin/users/nube"));

        assertThat(resolved).isEqualTo(PEER);
        assertThat(resolved).doesNotContain("\n").doesNotContain("·");
    }

    @Test
    void anIpv6LiteralIsAccepted() {
        ClientIp.trustProxyHops(1);

        assertThat(ClientIp.of(request("2001:db8::9"))).isEqualTo("2001:db8::9");
    }

    private static MockHttpServletRequest request(String forwarded) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
        request.setRemoteAddr(PEER);
        request.addHeader("X-Forwarded-For", forwarded);
        return request;
    }
    @Test
    void theNetworkKeepsTheBlockAndDropsTheHost() {
        assertThat(ClientIp.network("203.0.113.9")).isEqualTo("203.0.113.0/24");
        assertThat(ClientIp.network("2001:db8:85a3:8d3:1319:8a2e:370:7348")).isEqualTo("2001:db8:85a3::/48");
        assertThat(ClientIp.network("2001:db8::1")).isEqualTo("2001:db8:0::/48");
        assertThat(ClientIp.network("::1")).isEqualTo("0:0:0::/48");
        assertThat(ClientIp.network("::ffff:198.51.100.77")).isEqualTo("198.51.100.0/24");
        assertThat(ClientIp.network("2001:db8::1:2:3:4:5:6:7")).as("too many groups").isEqualTo("?");
        assertThat(ClientIp.network("2001:db8")).as("too few groups without ::").isEqualTo("?");
        assertThat(ClientIp.network("::ffff:300.1.1.1")).isEqualTo("?");
        assertThat(ClientIp.network("a:b::c::d")).isEqualTo("?");
        assertThat(ClientIp.network("localhost")).isEqualTo("?");
        assertThat(ClientIp.network(null)).isEqualTo("?");
    }
}
