# Spis treści

- [Opis aplikacji](#opis-aplikacji)
- [Funkcjonalności](#funkcjonalności)
- [Użyte technologie](#użyte-technologie)
- [Decyzje projektowe](#decyzje-projektowe)
- [Dodatki](#dodatki)
- [Korzystanie z aplikacji](#korzystanie-z-aplikacji)
- [Testy](#testy)

## Opis aplikacji

Aplikacja webowa dla użytkowników samochodów elektrycznych. Umożliwi sprawdzenie udziału źródeł energii w miksie energetycznym Wielkiej Brytanii, znalezienie najkorzystniejszego czasu na ładowanie samochodu oraz rezerwowanie terminów przy wybranych ładowarkach.

## Funkcjonalności

- Wyświetlanie średniego udziału poszczególnych źródeł energii oraz łącznego udziału czystej energii dla dziś, jutro i pojutrze.
- Prezentowanie danych o miksie energetycznym na podstawie publicznego API, z uwzględnieniem dostępności danych w interwałach półgodzinnych.
- Wyszukiwanie najczystszego okna ładowania o długości od 1 do 6 pełnych godzin, na podstawie prognoz na dwa kolejne dni.
- Wyświetlanie daty i godzin rozpoczęcia oraz zakończenia najlepszego okna, a także średniego udziału czystej energii w tym czasie.
- Prezentowanie danych na trzy dni w czytelnej formie, która ułatwia porównanie miksu i wskazanie najczystszego dnia.
- Wyświetlanie listy co najmniej trzech przykładowych ładowarek wraz z ich nazwą lub oznaczeniem i lokalizacją.
- Tworzenie rezerwacji dla wybranej ładowarki i terminu.
- Wyświetlanie rezerwacji użytkownika, możliwość ich anulowania oraz prezentowanie zajętych terminów w widoku kalendarza.
- Uniemożliwianie rezerwacji rozpoczynającej się w przeszłości oraz nakładania się rezerwacji tej samej ładowarki. Rezerwacje różnych ładowarek mogą odbywać się równocześnie.
- Trwałe zapisywanie rezerwacji w bazie danych.
- Informowanie użytkownika o błędach, w tym o zajętym terminie wybranej ładowarki.

## Użyte technologie

- Frontend: React i TypeScript, uruchamiane przez Vite.
- Backend: Spring Boot i Java.
- Baza danych: Neon
- Wdrożenie: Render
- Dane o miksie energetycznym: [Carbon intensity API](https://carbon-intensity.github.io/api-definitions/?shell#get-generation-from-to)
- Agent AI: Codex (użyty do generowania kodu w trakcie tworzenia aplikacji)

## Decyzje projektowe

1. Wybór technologii frontendowej padł na React i TypeScript, ponieważ są to popularne i dobrze wspierane technologie, które umożliwiają szybkie tworzenie interaktywnych aplikacji webowych. Vite został wybrany jako narzędzie do budowania projektu ze względu na jego szybkość i prostotę konfiguracji.
2. Wybór Spring Boot i Java na backend wynika z ich stabilności, bogatego ekosystemu oraz łatwości integracji z bazami danych i innymi usługami. Neon został wybrany jako baza danych ze względu na jego wydajność i skalowalność, a Render jako platforma wdrożeniowa ze względu na prostotę konfiguracji i automatyzację procesów CI/CD.
3. Wybrano wykres kołowy do prezentacji udziału źródeł energii, ponieważ jest to intuicyjna forma wizualizacji danych procentowych.
4. Z dodatkowych funkcjonalności zdecydowano się na skupienie się na responsywnym układzie aplikacji, ponieważ obecnie często korzysta się z urządzeń mobilnych, a responsywność zapewnia lepsze doświadczenie użytkownika. Stworzono także filtrowanie i sortowanie listy rezerwacji, co jest istotne przy większej liczbie rezerwacji, aby użytkownik mógł szybko znaleźć interesujące go informacje.

# Dodatki

- Filtrowanie i sortowanie listy rezerwacji według daty lub nazwy ładowarki.
- Layout, który dobrze wygląda na różnych szerokościach ekranu.

# Korzystanie z aplikacji

## Gotowe wdrożenie

Aplikacja jest wdrożona na platformie Render i dostępna pod adresem: [https://electric-car-app.onrender.com](https://electric-car-app.onrender.com). Przy dłuższym braku aktywności aplikacja może przejść w stan uśpienia, co spowoduje wydłużenie czasu pierwszego ładowania (szczególnie danych backendowych). W takim przypadku należy odczekać chwilę i odświeżyć stronę.

## Lokalnie

### Frontend

Uruchomienie: `cd frontend`, `npm install`, `npm run dev`.

### Backend

Uruchomienie z zainstalowanym Mavenem: `cd backend`, `mvn spring-boot:run`.

# Testy

Oprócz testów automatycznych (opisanych poniżej), aplikację testowano także ręcznie, aby upewnić się, że wszystkie funkcjonalności działają zgodnie z oczekiwaniami. Sprawdzono też wygląd aplikacji na różnych szerokościach ekranu.

## Backend

Stworzono testy integracyjne dla backendu, które sprawdzają poprawność działania poszczególnych komponentów, w tym pobierania danych o miksie energetycznym, wyszukiwania najczystszego okna ładowania oraz tworzenia i anulowania rezerwacji.

## Frontend

Stworzono testy integracyjne dla frontendowej części aplikacji, które sprawdzają poprawność wyświetlania danych, interakcji użytkownika oraz integracji z backendem. Testy te obejmują m.in. sprawdzenie poprawności wyświetlania wykresów, listy rezerwacji oraz formularza rezerwacji. Zrobiono testy samego frontendu na mockach danych, aby sprawdzić poprawność działania komponentów i interakcji użytkownika bez konieczności uruchamiania backendu, a także testy integracyjne z backendem, aby sprawdzić poprawność komunikacji między frontendem a backendem oraz poprawność wyświetlania danych pobranych z backendu.
