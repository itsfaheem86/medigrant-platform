package com.medigrant.payments.api;

import com.medigrant.payments.auth.StaffAuth;
import com.medigrant.payments.auth.StaffAuth.Principal;
import com.medigrant.payments.bookings.BookingPaymentService;
import com.medigrant.payments.bookings.BookingPaymentStore;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

// Paying for bookings. The patient's checkout needs no session: the payment token the API signed proves the booking and
// fixes the amount. Staff routes need a session at the booking's hospital.
@RestController
public class BookingPaymentController {

    // The body of a request that carries a booking's payment token.
    public record TokenRequest(String paymentToken) {}

    private final StaffAuth auth;
    private final BookingPaymentService bookingPayments;
    private final BookingPaymentStore store;
    private final String appUrl;

    public BookingPaymentController(StaffAuth auth, BookingPaymentService bookingPayments, BookingPaymentStore store,
                                    @Value("${payments.app-public-url}") String appUrl) {
        this.auth = auth;
        this.bookingPayments = bookingPayments;
        this.store = store;
        this.appUrl = appUrl;
    }

    // The patient's card checkout, from the patient site or the chat widget on a hospital's own site.
    @PostMapping("/api/payments/bookings/checkout")
    public Map<String, Object> checkout(@RequestBody TokenRequest request) {
        return bookingPayments.checkout(auth.requireBookingPayment(token(request)));
    }

    // The patient is back from Stripe. The session id in the return link is checked with Stripe itself.
    public record ConfirmRequest(String sessionId) {}

    // The patient's return from Stripe: checks the session and records the payment without waiting for the webhook.
    @PostMapping("/api/payments/bookings/confirm")
    public Map<String, Object> confirm(@RequestBody ConfirmRequest request) {
        return bookingPayments.confirmReturn(request == null ? null : request.sessionId());
    }

    // Front desk: the patient paid in cash.
    @PostMapping("/api/payments/hospital/bookings/cash")
    public Map<String, Object> cash(HttpServletRequest http, @RequestBody TokenRequest request) {
        Principal staff = auth.require(http, StaffAuth.HOSPITAL_ADMIN, StaffAuth.MANAGER, StaffAuth.FRONT_DESK);
        return bookingPayments.recordCash(auth.requireBookingPayment(token(request)), staff);
    }

    // Front desk: a card link for the patient to pay a booking that already stands.
    @PostMapping("/api/payments/hospital/bookings/card-link")
    public Map<String, Object> cardLink(HttpServletRequest http, @RequestBody TokenRequest request) {
        Principal staff = auth.require(http, StaffAuth.HOSPITAL_ADMIN, StaffAuth.MANAGER, StaffAuth.FRONT_DESK);
        return bookingPayments.cardLink(auth.requireBookingPayment(token(request)), staff);
    }

    // The hospital's booking payments, newest first, with the platform's fee on each.
    @GetMapping("/api/payments/hospital/booking-payments")
    public List<BookingPaymentStore.BookingPayment> list(HttpServletRequest http) {
        Principal staff = auth.require(http, StaffAuth.HOSPITAL_ADMIN, StaffAuth.MANAGER);
        return store.forHospital(staff.hospitalId(), 100);
    }

    // Whether the hospital can take cards, and the platform's fee on its plan.
    @GetMapping("/api/payments/hospital/connect")
    public Map<String, Object> connect(HttpServletRequest http) {
        Principal staff = auth.require(http, StaffAuth.HOSPITAL_ADMIN, StaffAuth.MANAGER);
        return bookingPayments.connectStatus(staff.hospitalId());
    }

    // Stripe's onboarding page for the hospital's own account. Admins only: it decides where the money goes.
    @PostMapping("/api/payments/hospital/connect/onboard")
    public Map<String, String> onboard(HttpServletRequest http) {
        Principal staff = auth.require(http, StaffAuth.HOSPITAL_ADMIN);
        return bookingPayments.onboardingLink(staff.hospitalId(), appUrl);
    }

    // Reads the payment token from the body, and answers 400 if it is missing.
    private static String token(TokenRequest request) {
        if (request == null || request.paymentToken() == null || request.paymentToken().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "paymentToken is required");
        }
        return request.paymentToken();
    }
}
