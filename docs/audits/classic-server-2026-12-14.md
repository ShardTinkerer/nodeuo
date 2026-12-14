# Serwer klasyczny UO i Script Studio

Audyt z 14 grudnia 2026 obejmuje klasyczny protokół, wybrane mechaniki serwera, rejestrację skryptów, narzędzia administratora oraz dane świata. Punktem odniesienia były lokalne drzewa ServUO i ClassicUO. Pracowaliśmy na kopiach testowych, światach w pamięci i w katalogach tymczasowych. Nie uruchamialiśmy zapisu graczy ani niezależnego serwera ServUO.

[Uzupełnienie zadań i XML](quest-world-2026-12-14.md) zamyka trzy braki wskazane po drugim etapie. Zawiera instrukcję dla istniejącego świata i współrzędne przeciwników.

[Drugi etap audytu](classic-followup-2026-12-14.md) obejmuje dodatkowe poprawki i krótką weryfikację 744 testami. Tabela pełnej weryfikacji poniżej dotyczy pierwszego etapu.

## Ocena

Podstawowa sesja i główne mechanizmy przechodzą testy. Do deklaracji pełnej zgodności nadal brakuje prób z zewnętrznymi programami i przejścia zawartości świata. Rozpoznanie kodu pakietu, znalezienie odpowiadającej klasy i poprawny start skryptu potwierdzają różne etapy działania.

| Obszar | Wynik |
| --- | --- |
| [Pakiety i klient](classic-wire-2026-12-14.md) | 80 typów ramek z ServUO w dwóch wariantach długości. Pozostało 12 kodów bez aktywnej obsługi. Dodano klasyczne menu, porady i część funkcji Mahjong. Naprawiono m.in. książki, menu, profile, czat, logowanie i aktualizacje widoczności. Przyciski zadań, gildii i sklepu otwierają standardowe okna także bez rozszerzeń NodeUO. |
| [Rozgrywka i dane świata](classic-gameplay-2026-12-14.md) | Poprawki dotyczą m.in. kosztów czarów, rzemiosła, sprzedawców, leczenia, nagród i importowania obiektów XML. Sprawdzono struktury 155 zaklęć i 412 receptur. Importer obsługuje 32 grupy przedmiotów i 2 dodatkowe pule w grupach mieszanych, a czasy odrodzenia przetrwały restart. Powtórne wczytanie nie dodało duplikatów w próbie. |
| [Pozostałe mechaniki](classic-coverage-2026-12-14.md) | Porównanie 12 obszarów z ServUO. Poprawiono ujemną karmę, wygasanie zaproszeń do drużyny i zamianę punktów umiejętności przy limicie. Odtworzenie po zapisie SQLite obejmuje stajnie i przedmioty z przerwanej wymiany. |
| [API i przeładowywanie](script-api-2026-12-14.md) | Indeks ma 3326 wpisów w 181 grupach, w tym 1720 przykładów. Zmiana modułu wspólnego lub efektu czaru uwzględnia skrypty korzystające z niego. Składnia edytowanej wersji jest sprawdzana bez wykonania jej kodu. |
| [Instrukcja Script Studio](../scripting/script-studio.md) | Kod, podpowiedzi i dokumentacja API, edytor blokowy, symulator, formularz parametrów, otwarte karty, wyszukiwanie w treści, graf importów, lokalne szkice, porównanie zmian, historia i archiwum. |

## Kontrola katalogu i edytora

Eksplorator administratora otworzył i przeanalizował wszystkie **680 plików JavaScript**. Rozróżnia 399 skryptów wejściowych, 37 modułów pomocniczych oraz 244 moduły wczytywanych osobno. Indeks rozpoznał 20 676 edytowalnych wartości i 1362 powiązania pomiędzy plikami JS. Wykryte wartości obejmują również szczegóły implementacji. Przed zmianą trzeba sprawdzić kontekst w kodzie. Zachowano ścieżki wymagane przez istniejące importy i konfigurację. Nowe skrypty z kreatorów trafiają do podfolderów `authored/`.

Bez statycznie wykrytego odbiorcy pozostają `_script.js`, `_systems.js`, `spells/mysticism/mystic-transformation.js`, `spells/spellweaving/arcane-form.js` i `spells/spellweaving/arcane-summon.js`. Nie usunięto ich. Rejestracje dynamiczne i zewnętrzne skrypty mogą omijać analizę statyczną.

W panelu **Admin → Script Studio → Open visual builder** tworzy regułę z warunkami i dwiema gałęziami. Symulator pozwala zmieniać godzinę, stan postaci, mapę, gildię i zawartość plecaka. Kod po ręcznej zmianie pozostaje zwykłym JavaScriptem, bez automatycznego przepisywania go na bloki. W **API reference** dostępne są sygnatury, źródła i przykłady. **Scriptbook → Script Studio** zawiera instrukcję.

Próba w Chromium używa prawdziwego panelu HTTP, runtime skryptów i rejestru komend w katalogu tymczasowym. Obejmuje utworzenie i wykonanie komendy, przywracanie archiwum, edycję wspólnego modułu przez parametry, odtworzenie wersji, porównanie konfliktu dwóch zapisów, odtworzenie szkicu po przeładowaniu, autouzupełnienie i wskazanie błędnej linii. Kod HTTP 409 przy celowym konflikcie jest oczekiwany.

## Pełna weryfikacja przed drugim etapem

| Zestaw | Testy zakończone powodzeniem |
| --- | ---: |
| Serwer | 1887 |
| Klient webowy | 382 |
| Protokół UO | 118 |
| Rozszerzenia NodeUO | 14 |
| Bridge | 12 |
| Panel sterowania | 19 |
| Ekstraktor | 46 |
| **Łącznie** | **2478** |

Powtórne testy wybranych obszarów nie zwiększają sumy. Osobno sprawdzono produkcyjny build klienta, 64 miejsca wysyłania gumpów i testy przeglądarkowe. Start serwera z tymczasowym katalogiem zapisu załadował 392 skrypty, pominął 36 modułów bez głównej funkcji i zgłosił zero błędów. Zamknięcie potwierdziło końcowy zapis SQLite. Klient testowy wszedł do świata przez WebSocket, wykonał ruch potwierdzony przez serwer, pobrał mapę i użył stronicowania oraz teleportu do Britain.

Kontrole z katalogu głównego projektu można odtworzyć poleceniami poniżej.

```powershell
pnpm run audit:script-studio
node tools/audit/protocol-differential.mjs
node tools/audit/server-startup-smoke.mjs
node tools/audit/createworld-integrity.mjs
node tools/audit/server-gump-catalog.mjs
pnpm --filter @uo/server exec vitest run --maxWorkers=4
pnpm --filter @uo/client exec vitest run --maxWorkers=3
pnpm -r --workspace-concurrency=1 --filter @uo/protocol --filter @uo/nodeuo-protocol --filter @uo/bridge --filter @uo/control-panel --filter @uo/extractor run test
pnpm --filter @uo/client run build
node tools/audit/client-server-browser-e2e.mjs --travel
node tools/audit/admin-browser-e2e.mjs
```

## Najważniejsze otwarte prace

1. **Świat i zadania.** Kontrola nie zgłasza już zablokowanych łańcuchów, brakujących typów przeciwników ani pominiętych grup XML. Pozostaje przejście pozostałych zadań na docelowej konfiguracji świata. Historyczne polecenie XML `SET` z numerem seryjnym z innej instalacji pozostawiono nieaktywne.
2. **Protokoły i klienci.** Przeprowadzić dwukierunkową próbę z uruchomionymi klientem ClassicUO i serwerem ServUO. Potwierdzić szyfrowanie, wersje, domy, czat i interfejsy przy kilku graczach. Próby ramek i lokalny test TCP nie obejmują wszystkich konfiguracji emulatorów.
3. **Zapis i dłuższa gra.** Na odizolowanej kopii docelowego świata sprawdzić stajnie, zrywany handel, rozkład domów, niestandardowe regiony, odtworzenie postaci oraz zadania złożone. Uzgodnić odrębnie różnice zasad balansu względem ServUO.
4. **Publikowanie kodu.** Edycja skryptów jest operacją administratora. Analiza statyczna i symulacja nie wywołują zmian świata. Aktywacja i import podczas runtime dry-run mogą uruchomić kod modułu. Przywrócenie pliku nie cofa dowolnych skutków działania skryptu.
