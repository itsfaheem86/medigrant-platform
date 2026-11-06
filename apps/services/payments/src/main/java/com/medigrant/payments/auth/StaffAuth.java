package com.medigrant.payments.auth;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.Arrays;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

// Decides who is calling a staff route. The session cookie is read here, then the token is checked and the person is
// looked up in the access records. A session is refused when:
//   - the token is not a valid, unexpired session from the API,
//   - the person's access was removed or their password changed after the token was issued,
//   - the person's role is not one this route allows,
//   - the hospital is suspended (the platform owner is not tied to a hospital, so it is not checked).
@Component
public class StaffAuth {

    public static final String COOKIE = "access_token";
    public static final String OWNER = "owner";
    public static final String HOSPITAL_ADMIN = "hospital_admin";
    public static final String MANAGER = "manager";
    public static final String FRONT_DESK = "front_desk";

    private final TokenVerifier tokens;
    private final AccessStore access;

    // Spring passes in the token checker and the stored access changes.
    public StaffAuth(TokenVerifier tokens, AccessStore access) {
        this.tokens = tokens;
        this.access = access;
    }

    // The signed-in staff member, as read from a checked session token.
    public record Principal(String staffId, String role, String hospitalId) {}

    // Checks the session cookie and the staff member's role, and returns who is signed in. Refuses the request otherwise.
    public Principal require(HttpServletRequest request, String... allowedRoles) {
        String token = cookie(request);
        if (token == null) throw unauthorized();

        JsonNode claims;
        try {
            claims = tokens.verify(token);
        } catch (TokenVerifier.InvalidTokenException e) {
            throw unauthorized();
        }

        String staffId = claims.path("sub").asText(null);
        String role = claims.path("role").asText(null);
        String hospitalId = claims.hasNonNull("hospitalId") ? claims.get("hospitalId").asText() : null;
        if (staffId == null || role == null) throw unauthorized();
        if (!Arrays.asList(allowedRoles).contains(role)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Your role cannot do this");
        }

        long issuedAt = claims.path("iat").asLong(0);
        Optional<Instant> notBefore = access.notBefore(staffId);
        // At or before the moment of the change: a session issued in the same second as the removal is refused too.
        if (notBefore.isPresent() && issuedAt <= notBefore.get().getEpochSecond()) throw unauthorized();

        if (!OWNER.equals(role)) {
            if (hospitalId == null) throw unauthorized();
            Optional<String> status = access.hospitalStatus(hospitalId);
            if (status.isPresent() && !"active".equals(status.get())) throw unauthorized();
        }
        return new Principal(staffId, role, hospitalId);
    }

    // The setup token from sign-up. It is signed the same way as a session, but its purpose claim says what it is for.
    public SetupClaims requireSetup(String token) {
        JsonNode claims;
        try {
            claims = tokens.verify(token);
        } catch (TokenVerifier.InvalidTokenException e) {
            throw unauthorized();
        }
        if (!"hospital-setup".equals(claims.path("purpose").asText())) throw unauthorized();
        String hospitalId = claims.path("hospitalId").asText(null);
        String adminEmail = claims.path("adminEmail").asText(null);
        if (hospitalId == null || adminEmail == null) throw unauthorized();
        return new SetupClaims(hospitalId, adminEmail);
    }

    // What a valid setup token says: the hospital being set up and its admin's email.
    public record SetupClaims(String hospitalId, String adminEmail) {}

    // The payment token for one booking, signed by the API. The amount, the hospital and the return links come from it,
    // never from the request, so whoever carries the token cannot change them.
    public BookingPaymentClaims requireBookingPayment(String token) {
        JsonNode claims;
        try {
            claims = tokens.verify(token);
        } catch (TokenVerifier.InvalidTokenException e) {
            throw new ResponseStatusException(HttpStatus.GONE, "This payment link has expired. Start the booking again.");
        }
        if (!"booking-payment".equals(claims.path("purpose").asText())) throw unauthorized();
        String bookingId = claims.path("bookingId").asText(null);
        String hospitalId = claims.path("hospitalId").asText(null);
        long amount = claims.path("amountCents").asLong(0);
        String currency = claims.path("currency").asText(null);
        if (bookingId == null || hospitalId == null || currency == null || amount <= 0 || amount > Integer.MAX_VALUE) {
            throw unauthorized();
        }
        return new BookingPaymentClaims(
                bookingId,
                hospitalId,
                (int) amount,
                currency.toLowerCase(),
                claims.path("description").asText("Consultation"),
                claims.hasNonNull("patientEmail") ? claims.get("patientEmail").asText() : null,
                claims.path("successUrl").asText(null),
                claims.path("cancelUrl").asText(null),
                claims.path("hold").asBoolean(false),
                Instant.ofEpochSecond(claims.path("exp").asLong()));
    }

    // What a valid booking payment token says. These values come from the API, not from the browser.
    public record BookingPaymentClaims(String bookingId, String hospitalId, int amountCents, String currency,
                                       String description, String patientEmail, String successUrl, String cancelUrl,
                                       boolean hold, Instant expiresAt) {}

    // Reads the session token from the request's cookies, or null if there is none.
    private static String cookie(HttpServletRequest request) {
        if (request.getCookies() == null) return null;
        for (var cookie : request.getCookies()) {
            if (COOKIE.equals(cookie.getName())) return cookie.getValue();
        }
        return null;
    }

    // The 401 answer used when the session is missing or not valid.
    private static ResponseStatusException unauthorized() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Please sign in again");
    }
}
