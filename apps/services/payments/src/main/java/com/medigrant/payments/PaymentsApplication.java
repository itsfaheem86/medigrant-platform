package com.medigrant.payments;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

// The payments service: owns Stripe, subscriptions, invoices and booking payments.
@SpringBootApplication
public class PaymentsApplication {

	// Starts the Spring Boot application.
	public static void main(String[] args) {
		SpringApplication.run(PaymentsApplication.class, args);
	}

}
