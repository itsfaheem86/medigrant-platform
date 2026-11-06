package com.medigrant.payments.auth;

import com.medigrant.payments.config.PaymentsProperties;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

// Checks an HS256 token issued by the API: the signature, the algorithm, and the expiry. It does not check who the person
// is or what they may do; StaffAuth does that. Written out by hand so this service has no extra JWT library to keep current.
@Component
public class TokenVerifier {

    private final byte[] secret;
    private final ObjectMapper mapper;

    // Reads the shared JWT secret from the settings. A missing secret becomes an empty one.
    public TokenVerifier(PaymentsProperties props, ObjectMapper mapper) {
        String value = props.jwtSecret();
        this.secret = value == null ? new byte[0] : value.getBytes(StandardCharsets.UTF_8);
        this.mapper = mapper;
    }

    // Returns the claims. Throws InvalidTokenException for anything that is not a valid, unexpired HS256 token.
    public JsonNode verify(String token) {
        if (secret.length == 0) throw new InvalidTokenException("Sessions are not configured");
        String[] parts = token == null ? new String[0] : token.split("\\.", -1);
        if (parts.length != 3) throw new InvalidTokenException("Malformed token");

        JsonNode header = decode(parts[0]);
        if (!"HS256".equals(header.path("alg").asText())) throw new InvalidTokenException("Unsupported algorithm");

        byte[] expected = sign(parts[0] + "." + parts[1]);
        byte[] given;
        try {
            given = Base64.getUrlDecoder().decode(parts[2]);
        } catch (IllegalArgumentException e) {
            throw new InvalidTokenException("Malformed signature");
        }
        if (!MessageDigest.isEqual(expected, given)) throw new InvalidTokenException("Bad signature");

        JsonNode claims = decode(parts[1]);
        long exp = claims.path("exp").asLong(0);
        if (exp == 0 || Instant.now().getEpochSecond() >= exp) throw new InvalidTokenException("Expired");
        return claims;
    }

    // Decodes one Base64 part of the token into JSON.
    private JsonNode decode(String segment) {
        try {
            return mapper.readTree(Base64.getUrlDecoder().decode(segment));
        } catch (RuntimeException e) {
            throw new InvalidTokenException("Malformed token");
        }
    }

    // Computes the token's HMAC-SHA256 signature with the shared secret.
    private byte[] sign(String signingInput) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return mac.doFinal(signingInput.getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            throw new IllegalStateException("HMAC is not available", e);
        }
    }

    // Thrown when a token is malformed or fails a check.
    public static class InvalidTokenException extends RuntimeException {
        // Creates the exception with the reason the token was refused.
        public InvalidTokenException(String message) {
            super(message);
        }
    }
}
