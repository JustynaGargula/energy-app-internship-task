# `common`

Pakiet zawiera współdzielone elementy odpowiedzi HTTP, obsługi błędów API i konfiguracji dostępu z frontendu.

- `ApiErrorResponse.java` — wspólny format JSON dla odpowiedzi błędów.
- `ApiExceptionHandler.java` — mapuje wyjątki backendu na statusy HTTP i wspólny format błędu.
- `WebCorsConfiguration.java` — pozwala frontendowi z originów wymienionych w `CORS_ALLOWED_ORIGINS` wywoływać endpointy `/api/**`.
