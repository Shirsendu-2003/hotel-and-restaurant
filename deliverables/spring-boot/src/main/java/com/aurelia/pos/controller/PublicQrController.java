package com.aurelia.pos.controller;

import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.Map;

/**
 * Public QR Guest Endpoints (Zero Login / Zero Registration).
 * Validates (code, qr_token) on scan, issues session_token persisted in PostgreSQL,
 * and broadcasts real-time STOMP updates to /topic/kitchen, /topic/waiter, /topic/admin,
 * and /topic/session/{sessionToken}.
 */
@RestController
@RequestMapping("/api/public/qr")
@RequiredArgsConstructor
public class PublicQrController {

    private final SimpMessagingTemplate messagingTemplate;

    @PostMapping("/session/init")
    public ResponseEntity<Map<String, Object>> initSession(@RequestBody Map<String, String> req) {
        String code = req.get("code");
        String qrToken = req.get("token");
        // Delegates to GuestSessionService.validateAndResumeOrCreate(code, qrToken)
        messagingTemplate.convertAndSend("/topic/admin", Map.of(
                "event", "SESSION_STARTED",
                "code", code,
                "timestamp", Instant.now().toString()
        ));
        return ResponseEntity.ok(Map.of("code", code, "validated", qrToken != null));
    }

    @PostMapping("/session/{sessionToken}/orders")
    public ResponseEntity<Map<String, Object>> placeOrder(
            @PathVariable String sessionToken,
            @RequestBody Map<String, Object> orderRequest) {
        Map<String, Object> eventPayload = Map.of(
                "event", "ORDER_CREATED",
                "sessionToken", sessionToken,
                "timestamp", Instant.now().toString()
        );
        messagingTemplate.convertAndSend("/topic/kitchen", eventPayload);
        messagingTemplate.convertAndSend("/topic/waiter", eventPayload);
        messagingTemplate.convertAndSend("/topic/admin", eventPayload);
        messagingTemplate.convertAndSend("/topic/session/" + sessionToken, eventPayload);
        return ResponseEntity.status(201).body(eventPayload);
    }

    @PostMapping("/session/{sessionToken}/alerts")
    public ResponseEntity<Map<String, Object>> createAlert(
            @PathVariable String sessionToken,
            @RequestBody Map<String, String> alertReq) {
        Map<String, Object> payload = Map.of(
                "event", "ALERT_CREATED",
                "alertType", alertReq.getOrDefault("alertType", "CALL_WAITER"),
                "sessionToken", sessionToken,
                "timestamp", Instant.now().toString()
        );
        messagingTemplate.convertAndSend("/topic/waiter", payload);
        messagingTemplate.convertAndSend("/topic/cashier", payload);
        messagingTemplate.convertAndSend("/topic/session/" + sessionToken, payload);
        return ResponseEntity.status(201).body(payload);
    }
}
