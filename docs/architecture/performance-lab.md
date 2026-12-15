# Performance lab

## Krótka próba

Zaloguj się jako **Admin**, otwórz **Performance** i wybierz **Crossroads → Run replay**. Zielone znaczniki potwierdzają testy ruchu, widoczności i zapisu. Powtórz próbę, żeby porównać p95 z poprzednim udanym wykonaniem tego samego scenariusza. **Stop replay** przerywa bieżącą próbę. Ostatnie dziesięć wyników jest dostępnych do zamknięcia procesu panelu.

| Scenariusz | Gracze | Stacjonarni NPC | Przedmioty | Rundy pomiarowe | Kroki |
|---|---:|---:|---:|---:|---:|
| Crossroads | 16 | 64 | 512 | 64 | 1 024 |
| Market day | 64 | 200 | 1 536 | 80 | 5 120 |
| Lantern parade | 160 | 440 | 3 072 | 96 | 15 360 |

Każda runda obejmuje zmianę położenia jednego przedmiotu i ruch wszystkich postaci graczy. Połowa klientów negocjuje zasięg 18, pozostali 24. Serwer przyjmuje zwykłe pakiety `0xC8` i `0x02`. Zegar symulacji przesuwa się o 400 ms w każdej rundzie. Co dwanaście kroków gracze osobno skręcają. Cztery rundy rozgrzewki poprzedzają pomiar.

## Jak czytać wynik

**Save baseline** zapisuje w tej przeglądarce jeden punkt odniesienia dla danego scenariusza. Wpisz nazwę kompilacji, np. krótki identyfikator z Git. Po restarcie i ponownym pomiarze zobaczysz zmianę kroków na sekundę, p95 i informację o zgodności skrótu świata. Zestawiaj próby na tej samej maszynie przy podobnym obciążeniu. Wynik innego scenariusza pozostaje osobny.

**Script callbacks & AI** pokazuje osiem najbardziej kosztownych grup według sumy czasu od rozpoczęcia pomiaru. Osobna lista wskazuje błędy, zgłoszone przekroczenia i wywołania dłuższe niż 16,67 ms. To próg sygnalizacyjny panelu. Obowiązujące limity wykonania pozostają w runtime skryptów.

W kliencie wybierz **Resource diagnostics → Export bundle**. W **Client frame times** wybierz jeden plik JSON lub dwa do porównania. Panel odczyta ostatnie 600 klatek i wartości percentyli. Odczyt odbywa się w przeglądarce, bez przesyłania nagrania na serwer. Rozmiar pojedynczego pliku może wynosić do 12 MiB.

Osobny mikropomiar `pnpm audit:equipment-window` porównuje grupowanie całego wyposażenia z odczytem widocznych właścicieli po indeksie. W obu wariantach weryfikuje identyczność wyników dla 50 widocznych postaci przy 100 tysiącach noszonych przedmiotów. Mierzy samą budowę danych wyposażenia przed wysyłką.

- **Steps / s** podaje przemieszczenia na sekundę czasu procesowania rund. W tym czasie powstają też odpowiedzi UO, aktualizacje widoczności, spadki wytrzymałości i pakiety dla obserwatorów.
- **Pulse p50 / p95 / Peak** pokazuje czas całej rundy w milisekundach. Wykres przedstawia jej kolejne próbki. Czas uruchomienia wątku, przygotowanie świata, niezależne kontrole widoczności oraz zapis i odczyt są poza tym pomiarem.
- **Visibility checks** porównuje zbiory numerów seryjnych przedmiotów i postaci każdego gracza z niezależnym pełnym przeglądem świata po zakończeniu biegu. Dodatkowe kontrole obejmują cztery okna graczy co osiem rund.
- **State digest** jest skrótem pozycji, identyfikatorów, grafiki, życia, wytrzymałości, ilości i relacji nadrzędnych. Jest porównywany po serializacji do JSON i odtworzeniu świata w pamięci. Przed zapisem i po odtworzeniu działa również kontrola integralności.
- Rozwiń liczbę pakietów, aby sprawdzić rozkład według kodów UO. Rozmiary dotyczą pakietów przed kompresją. Test nie mierzy ruchu TCP, logowania, renderowania, bazy danych, AI ani właściwości prawdziwego terenu. Służy do wykrywania regresji na tej samej maszynie. Wynik nie wyznacza limitu graczy serwera.

Panel **Live shard** pokazuje osobno rzeczywiste statystyki. Obejmuje p99 opóźnień i czasy obsługi ze [zdefiniowanych okien pomiarowych](performance-slo.md), pamięć procesu, do 90 próbek sterty, wykorzystanie pętli zdarzeń, pauzy GC, kolejki i sześć najwolniejszych systemów według p99. Aktualizuje się w otwartej karcie co około pięć sekund. Puste pomiary oznaczają brak próbek. Liczba graczy pochodzi z indeksu aktywnych połączeń.

## Izolacja i automatyzacja

Wątek dostaje wyłącznie nazwę scenariusza z listy. Tworzy własny świat, płaski teren, generator pozycji i zegar. Nie uruchamia gniazd, nie wczytuje kont, zapisu ani skryptów użytkowników. Praca obciąża wspólne zasoby CPU i RAM. Duży scenariusz warto uruchamiać poza szczytem. Panel dopuszcza jeden wątek naraz i kończy próbę po 30 sekundach. Limity starej i młodej generacji sterty V8 to odpowiednio 192 MiB i 32 MiB. Zamknięcie panelu HTTP kończy aktywną próbę. Wyjście z karty zatrzymuje odpytywanie, a wynik pozostaje dostępny po powrocie.

Z katalogu głównego projektu wykonaj dowolne z poleceń.

```sh
node tools/audit/performance-lab.mjs
node tools/audit/performance-lab.mjs market market market --json
node tools/audit/performance-lab.mjs --all
node tools/audit/performance-lab-browser.mjs
```

Wielokrotne podanie tej samej nazwy w jednym wywołaniu sprawdza powtarzalność skrótu stanu. Kod zakończenia jest niezerowy po błędzie kontroli. Test przeglądarkowy uruchamia lokalny panel z tymczasowymi kontami, sprawdza uprawnienia, anulowanie, zgodność dwóch wyników i układ na szerokościach 1440 oraz 390 pikseli. Zapisuje podglądy w `artifacts/performance-lab`. Domyślną przeglądarką jest Edge, kanał wybiera zmienna `BROWSER_CHANNEL`.

Administrator korzysta z `GET /api/performance-lab/status` oraz `POST /api/performance-lab/control` z danymi `{"action":"start","profile":"market"}` lub `{"action":"cancel","id":1}`. Anulowanie wymaga identyfikatora bieżącego zadania.
