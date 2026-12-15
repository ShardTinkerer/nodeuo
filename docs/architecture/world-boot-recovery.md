# Uruchamianie serwera po awarii zapisu

Główny serwer i GM Land wczytują świat przed uruchomieniem dziennika zmian, autosave i obsługi połączeń. Gdy odczyt się nie powiedzie, start kończy się błędem `Startup aborted before autosave`. W logu widać katalog zapisu i pierwotną przyczynę.

| Stan katalogu zapisu | Działanie serwera |
|---|---|
| Pierwszy start w pustym katalogu | Utworzenie pustego świata SQLite. Zaludnienie nadal wymaga `[createworld`. |
| Istnieje zapis SQLite, także celowo pusty | Odczyt w jednej transakcji tylko do odczytu, z uwzględnieniem zatwierdzonych zmian WAL. Starsze pliki graczy nie zastąpią świata. |
| Pierwsza migracja ze starszego formatu | Import graczy i ich przedmiotów. Kolejność prób to `players.json.gz`, `players.json`, `players.json.gz.bak`, `players.json.bak`. Flaga migracji jest zapisywana po udanym zapisie świata. |
| Błąd odczytu, nieobsługiwany format, uszkodzony rekord, pozostały WAL bez bazy lub brak czytelnej kopii graczy | Start zatrzymany. Serwer nie zapisze częściowo załadowanego świata. |

Przy błędzie zatrzymaj automatyczne restarty. Zachowaj kopię całego katalogu, w tym `world.sqlite-wal` i `world.sqlite-shm`, jeśli istnieją. Sprawdź przyczynę z logu i dostęp do katalogu. Kopię zapasową sprawdzaj w osobnym katalogu. Usunięcie bazy w celu wymuszenia pierwszego startu grozi utratą postępu.

Testy używają wyłącznie tymczasowych katalogów i obejmują rzeczywisty proces serwera. Uruchom je z `apps/server` poleceniem `pnpm exec vitest run test/world-boot-recovery.test.js`.
