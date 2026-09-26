package com.serenity.forum.config;

import com.serenity.forum.security.ClientIp;
import org.springframework.stereotype.Component;

/**
 * Hands the deployment's reverse-proxy topology to the address resolver at
 * startup.
 *
 * <p>The value comes from {@code serenity.security.trusted-proxy-hops}: how many
 * trusted proxies sit in front of the application. Left at zero —the default—
 * the forwarded headers are ignored altogether and the address of every request
 * is its TCP peer, which is the only safe assumption when the process is exposed
 * directly. A deployment behind one reverse proxy sets one; behind a CDN and a
 * proxy, two.</p>
 */
@Component
public class ClientAddressPolicy {

    public ClientAddressPolicy(AppProperties properties) {
        ClientIp.trustProxyHops(properties.security().trustedProxyHops());
    }
}
