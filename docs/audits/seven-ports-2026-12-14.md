# Siedem portów — weryfikacja z 14 grudnia 2026

Próby wykonano na lokalnych danych gry, w tymczasowych światach, w Chromium oraz na serwerze testowym. Wdrożenie na działającym świecie graczy pozostaje osobną operacją. [Przewodnik rozgrywki i polecenia testowe](../game-systems/seven-ports.md) opisuje sposób uruchomienia.

## Wyniki

| Obszar | Sprawdzone zachowanie |
|---|---|
| Pakiety | Porównanie rejestracji 80 obsług klienta klasycznego i 80 współczesnego z lokalnymi danymi ServUO. Przeszło 121 testów pakietów, test próbek ServUO i 11 testów rozdzielenia rozszerzeń, wersji i logowania. 12 rejestracji referencyjnych jest oznaczonych jako pomijane przez handler. Zgodność rejestracji nie dowodzi pełnej zgodności rozgrywki. |
| Standardowa sesja | Produkcyjny klient w Chromium, tymczasowy serwer bez sesji JSON. Postać weszła do świata, przeszła do kolejnej strony podróży i wróciła, dotarła do Britain, dołączyła do rady przez gump, poruszyła się po zatwierdzeniu kroku przez serwer i otrzymała fragmenty mapy. |
| Sesja NodeUO | Ten sam typ próby z wynegocjowanymi rozszerzeniami. Gracz opublikował czar, zapisał go na zwoju, nauczył się go i rzucił. Reguła domu zmieniła wyświetlaną grafikę, po zatrzymaniu wróciła oryginalna. Alt + Shift + F otworzył Folio. Lista poleceń rzeczywiście dotarła z serwera i gracz zapisał się do rady. |
| Funkcje serwera | 185 testów z 19 plików w zestawie Siedmiu Portów. Dodatkowe kontrole obejmowały m.in. SQLite, zapis lojalności i obywatelstwa, protokół domów, warunki przejścia po pieczęci i wersje dialogów. Zestawy częściowo się pokrywają. |
| Zadania | Sprawdzono 85 łańcuchów, 231 etapów, 95 wymaganych nagród i 30 źródeł przeciwników. Kontrola statyczna nie wykazała blokady ani nieznanego celu walki. W testach wyeksportowanych z panelu liczniki celów były symulowane. |
| Świat | 107 951 dekoracji, 834 szyldy, 1374 teleporty, 6788 grup XML, 889 grup handlowych, 24 917 odwołań. Pierwsze ładowanie w teście XML dało 6205 grup mobilnych, 670 skrzyń i 197 przedmiotów. Powtórne wczytanie nie utworzyło duplikatów. Brak pominiętych grup i brak błędów w 781 próbach tworzenia typów. |
| Edytory | Sprawdzono 3351 symboli API w 182 grupach, 691 plików skryptowych i 73 miejsca wysyłania okien serwerowych. Podglądy w Studio obejmują 108 układów klienta z 2059 widocznymi kontrolkami. Pełnoekranowe okno rozmowy NPC jest dynamicznym HTML i nie ma statycznego drzewa kontrolek Pixi. Director pozwala nadpisywać treść zarejestrowanych rozmów zadań. |
| Interfejs i multimedia | Sprawdzono położenie paska i skalowanie, kliknięcia przez warstwę HTML, import profili, kompresowany gump Vesper i odpowiedź, odtwarzanie obu utworów, dekodowanie klipu WebM obejmującego kolejne klatki kluczowe, rzeczywiste podglądy edytora domu i Director. Test edycji przejścia wykorzystuje symulowany transport. |

## Ograniczenia

- Importer pomija dyrektywę `SET,0x400029C7/DoRespawn/True` odwołującą się do numeru obiektu z innego świata. Nie jest to brakująca grupa spawnera. [Audyt zadań i świata](quest-world-2026-12-14.md) opisuje ten przypadek.

- Krótka próbka 31 odstępów pomiędzy klatkami na wybrzeżu Trinsic w Chromium przy 2048 × 732 na programowym SwiftShader dała medianę 67 ms i 95. percentyl 67 ms. To około 15 klatek na sekundę. Potrzebny jest pomiar na docelowych kartach graficznych. Testy limitów wydajności, pamięci podręcznej i puli sprite’ów sprawdzają mechanizmy optymalizacji.
- Podczas równoległego uruchamiania innych testów jedna z prób nie otrzymała potwierdzenia utworzenia postaci w ciągu 15 sekund. Po zmianie kolejności wysyłania żądania i przygotowania świata próba sekwencyjna przeszła. Nie ustalono jednoznacznej przyczyny spowolnienia. Klient pozwala przerwać długie oczekiwanie bez ponawiania operacji.
- Testy obejmują własny klient i tymczasowy serwer oraz porównania z materiałami referencyjnymi. Zewnętrzny ClassicUO i osobny uruchomiony ServUO wymagają testów połączeń. Nie przeprowadzano wielogodzinnej próby obciążeniowej, pełnej rozgrywki każdej misji ani testu AI wszystkich stworzeń równocześnie.
- Współpraca nad domem odbywa się przez zatwierdzane propozycje. Edycja magii używa gotowych, walidowanych bloków. Plan łączy dekoracje i pieczęcie, a fizyczne przejście wymaga drożnego odcinka na jednym poziomie. Lokalna próba ruchu w edytorze świata dotyczy wczytanego wycinka. Obserwacja gracza w Director i bufor wideo w kliencie obejmują zdarzenia od chwili ich włączenia.
- Starszy zapis bez punktów lojalności nie zawiera danych, z których można odzyskać utracone wcześniej wartości. Przed aktualizacją używanego świata warto zachować kopię zapisu i skryptów.

## Ostatnia kontrola klienta

Po zmianach w obsłudze wejścia przeszło 401 testów w 50 plikach. Test nakładki HTML wykonuje dwa kliknięcia w tej samej pozycji. Pierwsze trafia w SVG modalnego okna, drugie przy zamkniętym oknie uruchamia przycisk na pasku. Osobny test odtwarza zarejestrowany WebM do końca, w tym przejście między klatkami kluczowymi.

Pomiar FFmpeg EBU R128 wykazał −13,2 LUFS dla „Night watch” i −12,9 LUFS dla „Daybreak”. Oba pliki osiągnęły szczyt −2,1 dBFS. W grze poziom zależy dodatkowo od ustawień dźwięku gracza.
