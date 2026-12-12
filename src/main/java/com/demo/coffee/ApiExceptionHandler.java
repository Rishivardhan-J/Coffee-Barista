package com.demo.coffee;

import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler({IllegalArgumentException.class, HttpMessageNotReadableException.class})
    public ResponseEntity<Map<String, String>> badRequest(Exception e) {
        String msg = e instanceof IllegalArgumentException && e.getMessage() != null && !e.getMessage().startsWith("No enum")
                ? e.getMessage() : "That order didn't look right. Please check your choices and try again.";
        return body(HttpStatus.BAD_REQUEST, "bad_request", msg);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, String>> failure(Exception e) {
        log.error("Brew failed", e);
        StringBuilder chain = new StringBuilder();
        for (Throwable t = e; t != null; t = t.getCause()) chain.append(t.getMessage()).append(' ');
        String text = chain.toString().toLowerCase();
        if (text.contains("api key") || text.contains("api_key") || text.contains("401") || text.contains("403") || text.contains("permission")) {
            return body(HttpStatus.SERVICE_UNAVAILABLE, "unavailable",
                    "The barista can't reach the coffee brain right now (check the Gemini API key).");
        }
        return body(HttpStatus.BAD_GATEWAY, "upstream_error",
                "The barista fumbled this order. Please try brewing again.");
    }

    private static ResponseEntity<Map<String, String>> body(HttpStatus s, String code, String msg) {
        return ResponseEntity.status(s).body(Map.of("error", code, "message", msg));
    }
}
