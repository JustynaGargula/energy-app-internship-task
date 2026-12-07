package app.common;

import app.chargingwindow.ChargingWindowException;
import app.chargers.ChargerApiException;
import app.energydata.CarbonIntensityApiException;
import app.reservations.ReservationApiException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class ApiExceptionHandler {
    @ExceptionHandler(CarbonIntensityApiException.class)
    public ResponseEntity<ApiErrorResponse> handleCarbonIntensityError(CarbonIntensityApiException exception) {
        return ResponseEntity.status(exception.status())
                .body(new ApiErrorResponse(exception.code(), exception.getMessage()));
    }

    @ExceptionHandler(ChargingWindowException.class)
    public ResponseEntity<ApiErrorResponse> handleChargingWindowError(ChargingWindowException exception) {
        return ResponseEntity.status(exception.status())
                .body(new ApiErrorResponse(exception.code(), exception.getMessage()));
    }

    @ExceptionHandler(ChargerApiException.class)
    public ResponseEntity<ApiErrorResponse> handleChargerError(ChargerApiException exception) {
        return ResponseEntity.status(exception.status())
                .body(new ApiErrorResponse(exception.code(), exception.getMessage()));
    }

    @ExceptionHandler(ReservationApiException.class)
    public ResponseEntity<ApiErrorResponse> handleReservationError(ReservationApiException exception) {
        return ResponseEntity.status(exception.status())
                .body(new ApiErrorResponse(exception.code(), exception.getMessage()));
    }
}
