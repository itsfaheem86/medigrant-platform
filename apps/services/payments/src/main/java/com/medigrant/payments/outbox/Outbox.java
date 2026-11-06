package com.medigrant.payments.outbox;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

// Adds one message to the outbox. Call it inside the transaction that makes the change, so the message exists only if the
// change was saved. OutboxRelay publishes it after the commit.
@Component
public class Outbox {

    private final JdbcClient jdbc;
    private final ObjectMapper mapper;

    // Spring passes in the database client and the JSON writer.
    public Outbox(JdbcClient jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    // Returns the message id. It is also the id inside the body, so a consumer can skip a message it has already handled.
    public String enqueue(Destination destination, Map<String, Object> body) {
        String id = UUID.randomUUID().toString();
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("id", id);
        message.putAll(body);
        jdbc.sql("INSERT INTO outbox (id, destination, body) VALUES (:id, :destination, CAST(:body AS jsonb))")
                .param("id", id)
                .param("destination", destination.name().toLowerCase())
                .param("body", json(message))
                .update();
        return id;
    }

    // Turns a message into JSON. A failure here stops the caller's transaction.
    private String json(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (JacksonException e) {
            throw new IllegalStateException("Could not encode an outbox message", e);
        }
    }

    // The queue a message goes to.
    public enum Destination {
        NOTIFICATIONS,
        BILLING
    }
}
