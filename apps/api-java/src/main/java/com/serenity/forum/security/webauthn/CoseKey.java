package com.serenity.forum.security.webauthn;

import java.math.BigInteger;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.spec.ECFieldFp;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.RSAPublicKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Map;

/**
 * The two COSE key shapes (RFC 9053) passkeys use, turned into JCA keys:
 * ES256 (EC2 on P-256, COSE algorithm -7) and RS256 (RSA with SHA-256,
 * COSE algorithm -257). Everything else is refused at registration, so an
 * assertion never meets a key it cannot check.
 */
public final class CoseKey {

    public static final long ES256 = -7;
    public static final long RS256 = -257;

    private static final long KTY = 1;
    private static final long ALG = 3;
    private static final long CRV_OR_N = -1;
    private static final long X_OR_E = -2;
    private static final long Y = -3;
    private static final long KTY_EC2 = 2;
    private static final long KTY_RSA = 3;
    private static final long CRV_P256 = 1;
    private static final int P256_COORDINATE_BYTES = 32;
    private static final int MIN_RSA_BITS = 2048;

    private final PublicKey key;
    private final long algorithm;

    private CoseKey(PublicKey key, long algorithm) {
        this.key = key;
        this.algorithm = algorithm;
    }

    public PublicKey key() {
        return key;
    }

    public long algorithm() {
        return algorithm;
    }

    /** JCA signature algorithm that checks assertions made with this key. */
    public String signatureAlgorithm() {
        return algorithm == ES256 ? "SHA256withECDSA" : "SHA256withRSA";
    }

    static CoseKey parse(Object decoded) {
        if (!(decoded instanceof Map<?, ?> map)) {
            throw new WebAuthnException("clave COSE que no es un mapa");
        }
        long kty = integer(map, KTY, "kty");
        long alg = integer(map, ALG, "alg");
        try {
            if (kty == KTY_EC2 && alg == ES256) {
                return new CoseKey(ecKey(map), ES256);
            }
            if (kty == KTY_RSA && alg == RS256) {
                return new CoseKey(rsaKey(map), RS256);
            }
        } catch (GeneralSecurityException e) {
            throw new WebAuthnException("clave COSE que la JVM no acepta: " + e.getMessage());
        }
        throw new WebAuthnException("algoritmo COSE no admitido: kty=" + kty + " alg=" + alg);
    }

    /** Rebuilds a key stored as X.509 SubjectPublicKeyInfo next to its COSE algorithm. */
    public static CoseKey fromEncoded(byte[] encoded, long algorithm) {
        try {
            KeyFactory factory = KeyFactory.getInstance(algorithm == ES256 ? "EC" : "RSA");
            return new CoseKey(factory.generatePublic(new X509EncodedKeySpec(encoded)), algorithm);
        } catch (GeneralSecurityException e) {
            throw new WebAuthnException("clave almacenada ilegible: " + e.getMessage());
        }
    }

    private static PublicKey ecKey(Map<?, ?> map) throws GeneralSecurityException {
        if (integer(map, CRV_OR_N, "crv") != CRV_P256) {
            throw new WebAuthnException("curva COSE no admitida");
        }
        byte[] x = bytes(map, X_OR_E, "x");
        byte[] y = bytes(map, Y, "y");
        if (x.length != P256_COORDINATE_BYTES || y.length != P256_COORDINATE_BYTES) {
            throw new WebAuthnException("coordenadas P-256 de longitud incorrecta");
        }
        AlgorithmParameters parameters = AlgorithmParameters.getInstance("EC");
        parameters.init(new ECGenParameterSpec("secp256r1"));
        ECParameterSpec curve = parameters.getParameterSpec(ECParameterSpec.class);
        ECPoint point = new ECPoint(new BigInteger(1, x), new BigInteger(1, y));
        requireOnCurve(point, curve);
        return KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(point, curve));
    }

    /** y² ≡ x³ + ax + b (mod p): the JCA key factory does not check it, and a point off the curve is no key. */
    private static void requireOnCurve(ECPoint point, ECParameterSpec curve) {
        BigInteger p = ((ECFieldFp) curve.getCurve().getField()).getP();
        BigInteger x = point.getAffineX();
        BigInteger y = point.getAffineY();
        if (x.signum() < 0 || y.signum() < 0 || x.compareTo(p) >= 0 || y.compareTo(p) >= 0) {
            throw new WebAuthnException("punto fuera del cuerpo de la curva");
        }
        BigInteger left = y.modPow(BigInteger.TWO, p);
        BigInteger right = x.modPow(BigInteger.valueOf(3), p).add(curve.getCurve().getA().multiply(x))
                .add(curve.getCurve().getB()).mod(p);
        if (!left.equals(right)) {
            throw new WebAuthnException("punto que no está en la curva P-256");
        }
    }

    private static PublicKey rsaKey(Map<?, ?> map) throws GeneralSecurityException {
        BigInteger n = new BigInteger(1, bytes(map, CRV_OR_N, "n"));
        BigInteger e = new BigInteger(1, bytes(map, X_OR_E, "e"));
        if (n.bitLength() < MIN_RSA_BITS || e.compareTo(BigInteger.valueOf(65537)) < 0) {
            throw new WebAuthnException("clave RSA demasiado corta o exponente débil");
        }
        return KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(n, e));
    }

    private static long integer(Map<?, ?> map, long label, String name) {
        Object value = map.get(label);
        if (!(value instanceof Long number)) {
            throw new WebAuthnException("clave COSE sin " + name);
        }
        return number;
    }

    private static byte[] bytes(Map<?, ?> map, long label, String name) {
        Object value = map.get(label);
        if (!(value instanceof byte[] raw) || raw.length == 0) {
            throw new WebAuthnException("clave COSE sin " + name);
        }
        return raw;
    }
}
