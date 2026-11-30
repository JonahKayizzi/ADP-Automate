package ug.caa.adpautomate.web;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

  @ExceptionHandler(ApiException.class)
  public ResponseEntity<ProblemDetail> handleApi(ApiException ex) {
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(ex.getStatus(), ex.getMessage());
    problem.setTitle(ex.getStatus().getReasonPhrase());
    problem.setType(URI.create("https://aisdoc.caa.internal/problems/" + ex.getType()));
    if (ex.getField() != null) {
      problem.setProperty("errors", List.of(Map.of("field", ex.getField(), "message", ex.getMessage())));
    }
    return ResponseEntity.status(ex.getStatus()).body(problem);
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  public ResponseEntity<ProblemDetail> handleValidation(MethodArgumentNotValidException ex) {
    List<Map<String, String>> errors = ex.getBindingResult().getFieldErrors().stream()
        .map(this::toError)
        .toList();
    String detail = errors.isEmpty()
        ? "Validation failed"
        : errors.get(0).get("message");
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, detail);
    problem.setTitle("Validation failed");
    problem.setType(URI.create("https://aisdoc.caa.internal/problems/validation"));
    problem.setProperty("errors", errors);
    return ResponseEntity.badRequest().body(problem);
  }

  private Map<String, String> toError(FieldError error) {
    Map<String, String> map = new LinkedHashMap<>();
    String field = error.getField();
    map.put("field", field);
    String raw = error.getDefaultMessage();
    String message;
    if (raw == null || raw.isBlank() || "must not be blank".equalsIgnoreCase(raw) || "must not be empty".equalsIgnoreCase(raw)) {
      message = humanField(field) + " is required.";
    } else {
      message = raw;
    }
    map.put("message", message);
    return map;
  }

  private static String humanField(String field) {
    if (field == null || field.isBlank()) {
      return "Field";
    }
    String spaced = field.replaceAll("([a-z])([A-Z])", "$1 $2").replace('_', ' ');
    return Character.toUpperCase(spaced.charAt(0)) + spaced.substring(1);
  }
}
