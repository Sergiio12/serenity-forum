package com.serenity.forum.security;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.net.InetAddress;
import java.net.UnknownHostException;

import static org.assertj.core.api.Assertions.assertThat;

/** The outbound guard must know the ranges the JDK flags miss (S-77). */
class PrivateNetworkTest {

    @ParameterizedTest
    @ValueSource(strings = {
        "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.254", "192.168.1.1", "169.254.169.254",
        "0.0.0.0", "0.1.2.3", "100.64.0.1", "100.127.255.254", "198.18.0.1", "198.19.255.1", "192.0.0.8",
        "224.0.0.1", "255.255.255.255",
        "::1", "::", "fe80::1", "fec0::1", "fc00::1", "fd00:ec2::254", "fdff:ffff::1", "ff02::1",
        "::ffff:10.0.0.1", "::ffff:169.254.169.254", "64:ff9b::a00:1", "64:ff9b::a9fe:a9fe", "2002:0a00:0001::1"
    })
    void internalAddressesAreRefused(String literal) throws UnknownHostException {
        assertThat(PrivateNetwork.isInternal(InetAddress.getByName(literal))).as(literal).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "8.8.8.8", "1.1.1.1", "100.63.255.255", "100.128.0.1", "198.17.255.255", "198.20.0.1", "192.0.1.1",
        "192.0.2.1", "2001:4860:4860::8888", "2606:4700::1111", "fb00::1", "fe00::1", "64:ff9b::808:808",
        "2002:0808:0808::1", "2600::1"
    })
    void publicAddressesPass(String literal) throws UnknownHostException {
        assertThat(PrivateNetwork.isInternal(InetAddress.getByName(literal))).as(literal).isFalse();
    }

    @Test
    void theJdkFlagsStillApply() throws UnknownHostException {
        assertThat(PrivateNetwork.isInternal(InetAddress.getByName("239.255.255.250"))).isTrue();
    }
}
