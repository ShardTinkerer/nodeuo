# Stan pomysłów na rozwój NodeUO

Stan po audycie z 30.09.2026. „Gotowe” oznacza działającą ścieżkę gry lub narzędzie z testem albo bramką audytową. „Częściowo” oznacza, że istnieje pokrewny mechanizm, lecz pomysł w pierwotnym znaczeniu nie jest zamknięty. „Otwarte” wymaga osobnego wdrożenia i weryfikacji. Żadna pozycja „częściowo” nie powinna być komunikowana graczom jako kompletna funkcja.

Wszystkie przyszłe funkcje wspólne dla graczy muszą działać przez standardowy protokół UO. Widoki NodeUO mogą być dodatkiem wyłącznie po negocjacji możliwości i muszą mieć użyteczną ścieżkę dla innych klientów.

## Świat i PvE

| Pomysł | Stan | Ustalenie |
| --- | --- | --- |
| Trwałe konsekwencje działań w świecie | Częściowo | Aktywności mają zapis stanu; brak ogólnego, trwałego wpływu na lokacje i NPC. |
| Leża mobów | Częściowo | Instancje peerless istnieją; brak wspólnego systemu odkrywania leży. |
| Zespołowe mechaniki bossów | Częściowo | Bossowie mają fazy, a aktywności sprawdzają role; brak pełnej matrycy mechanik dla każdej walki. |
| Ekspedycje ze wskazówkami | Częściowo | Katalog aktywności zawiera etapy ze wskazówkami; wymagają własnych scenariuszy i testów. |
| Porażka zmieniająca świat | Otwarte | Brak trwałych konsekwencji porażki dla stanu świata. |
| Pogoda wpływająca na rozgrywkę | Otwarte | Pakiety pogody istnieją; wpływ na mechanikę nie jest zdefiniowany. |
| Sekretne zagadki | Częściowo | Istnieją zagadki Khaldun i Doom, bez szerszego systemu odkrywania. |
| Instancje treningowe | Częściowo | Katalog ma ćwiczenia; brak izolowanych, powtarzalnych instancji treningowych. |

## Walka, moby i postać

| Pomysł | Stan | Ustalenie |
| --- | --- | --- |
| Raport śmierci | Gotowe | Standardowy dziennik UO i opcjonalne okno NodeUO, z testami. |
| Role i zachowania mobów | Częściowo | AI, grafy zachowań i fazy bossów działają; role taktyczne wymagają dalszego strojenia. |
| Planer rozwoju postaci | Otwarte | Brak pełnego planera z prognozą statystyk i kosztów. |
| Samouczki | Częściowo | Istnieją widoki edukacyjne; nie ma pełnego scenariusza początku gry. |
| Komendy dla zwierząt | Częściowo | Systemy petów i standardowe komendy działają; brak spójnego panelu i pełnego audytu wszystkich poleceń. |
| PvP z wyrównanym ekwipunkiem | Otwarte | Arena istnieje, lecz nie wyrównuje wyposażenia. |
| Dobierane afiksy przedmiotów | Częściowo | Wspólny katalog właściwości zasila łupy, imbuing i reforging; kuracja balansu pozostaje otwarta. |

## Ekonomia, rzemiosło i przedmioty

| Pomysł | Stan | Ustalenie |
| --- | --- | --- |
| Pochodzenie przedmiotów | Częściowo | Nowe wyroby i losowania łupu zapisują źródło i datę; `[origin` pokazuje je standardowym klientom, także w pojemnikach. Starsze przedmioty i inne kanały pozyskania nadal nie mają pełnej historii. |
| Zamówienia rzemieślnicze z escrow | Otwarte | Aukcje mają escrow, lecz nie obsługują zamówień na wykonanie przedmiotu. |
| Regionalna jakość surowców | Otwarte | Brak pełnej pętli region → materiał → właściwości wyrobu. |
| Historia cen | Częściowo | `[prices` pokazuje potwierdzone sprzedaże aukcyjne; handel bezpośredni i vendorzy nie wchodzą do próby. |
| Podgląd przekuwania | Gotowe | `[reforge preview` pokazuje przedział i budżet bez losowania i zużycia narzędzia. |
| Renoma rzemieślnika | Otwarte | Zapis twórcy istnieje, ale brak reputacji, poziomów i nagród. |
| Szafa wyglądu | Częściowo | Katalog aktywności zawiera widok garderoby; pełny standardowy obieg kosmetyków wymaga osobnego wdrożenia. |
| Zapasy vendorów z dostaw | Otwarte | Restock istnieje, lecz nie wynika z dostaw graczy. |

## Domy, gildie i społeczność

| Pomysł | Stan | Ustalenie |
| --- | --- | --- |
| Wyszukiwarka drużyn | Gotowe | `[lfg` publikuje krótkie ogłoszenia i używa standardowego zaproszenia do party. |
| Skrzynka wiadomości | Gotowe | `[mail` ma trwałe doręczenie offline, limit, kontrolę odbiorcy i standardowe gumpy. |
| Tablica zadań gildii | Otwarte | Brak trwałych ofert, przydziału i rozliczania zadań. |
| Mentoring graczy | Częściowo | Katalog aktywności przewiduje mentoring; brak kompletnego kojarzenia mentorów i postępu nauki. |
| Historia zmian domu | Otwarte | Brak dziennika zmian i czytelnego porównania wersji. |
| Wspólne projekty budowlane | Częściowo | Role współwłaścicieli istnieją; brak etapowych projektów i wspólnego budżetu. |
| Kalendarz wydarzeń | Gotowe | `[calendar` pokazuje publiczne wydarzenia i fazy z panelu administratora. |
| Trasy zwiedzania graczy | Otwarte | Brak publikacji i ocen tras. |

## Klient

| Pomysł | Stan | Ustalenie |
| --- | --- | --- |
| Wprowadzenie nowego gracza | Częściowo | Są podstawowe widoki nauki; pełna ścieżka pierwszej sesji jest otwarta. |
| Wyjaśnienie przyczyny odmowy akcji | Otwarte | Nie ma jednolitego, kontekstowego słownika powodów i porad. |
| Porównywanie przedmiotów | Częściowo | Menedżer tooltipów ma porównanie z wyposażeniem; wymaga przeglądu kompletności właściwości. |
| Panel trybu protokołu | Gotowe | Okno sieci pokazuje tryb standardowy lub negocjowane NodeUO oraz liczbę funkcji. |
| Dostępność | Częściowo | Jest skalowanie UI i część obsługi klawiatury; pełny audyt ekranów pozostaje otwarty. |
| Oznaczenia niezależne od koloru | Otwarte | Brak spójnej alternatywy dla kolorów stanu we wszystkich widokach. |
| Interfejs dotykowy | Częściowo | Działają gesty, przytrzymanie i pinch; ergonomia wszystkich okien wymaga sprawdzenia. |
| Kreator wydajności | Gotowe | Ustawienia grafiki analizują próbkę czasów klatek, pokazują rekomendowany profil i stosują go dopiero na żądanie gracza. |

## Serwer i protokół

| Pomysł | Stan | Ustalenie |
| --- | --- | --- |
| Laboratorium interoperacyjności | Gotowe | Audyt porównuje rejestracje ServUO, próbki pakietów, połączenia i fallback. |
| Profile pakietów według wersji | Częściowo | Wersja klienta wpływa na wybrane pakiety; brak pełnego katalogu profili. |
| Oczyszczony raport pakietów | Częściowo | Diagnostyka i redagowany replay istnieją; pełny eksport zgłoszenia nie jest zamknięty. |
| Równoważność semantyczna UI | Częściowo | Poprawiono Help, mapę, gildię, zadania, osiągnięcia i cnoty; inne znaczniki wymagają przeglądu. |
| Profile szyfrowania | Otwarte | Brak kompletnej obsługi wariantów szyfrowania klasycznych klientów. |
| Symulacja błędów sieci | Gotowe | Audyt przepuszcza 100 tys. pakietów przez scenariusze chaosu. |
| Diagnostyka obciążenia | Gotowe | Audyt obciąża serwer 2 tys. mobów i 20 tys. przedmiotów. |
| Selektywny WebTransport | Otwarte | Nie został wdrożony; wymaga osobnej analizy korzyści i fallbacku. |

## Administracja

| Pomysł | Stan | Ustalenie |
| --- | --- | --- |
| Symulator spawnerów | Gotowe | API administracyjne ma symulację spawnera. |
| Debugger grafu zadań | Częściowo | Panel pokazuje połączenia dialogów, węzły nieosiągalne, etapy łańcuchów i cele bez automatycznych zdarzeń. Nie analizuje jeszcze wszystkich warunków i zależności między łańcuchami. |
| Macierz podglądu grafiki itemów | Częściowo | Są przeglądarki assetów i audyt integralności; brak jednej macierzy wariantów. |
| Źródła i odpływy ekonomii | Częściowo | Księga transakcji działa, ale pokrycie wszystkich kanałów złota wymaga audytu. |
| Podgląd skutków wydania treści | Gotowe | Istnieją zależności treści, sesje podglądu i kontrola publikacji. |
| Kolejka błędów treści | Częściowo | Diagnostyka zapisuje błędy; pełny workflow triage pozostaje otwarty. |
| Symulator dialogu NPC | Częściowo | Panel odtwarza wybory z roboczego dialogu questu bez zmian stanu. Inne zarejestrowane drzewa rozmów NPC wymagają jeszcze tej samej ścieżki. |
| Próba odtworzenia kopii | Częściowo | Panel kopiuje wskazaną kopię do katalogu izolowanego, otwiera SQLite albo odtwarza JSON do osobnego świata i porównuje liczby rekordów. Pełny rozruch shardu po odtworzeniu pozostaje do sprawdzenia. |

## Jakość

| Pomysł | Stan | Ustalenie |
| --- | --- | --- |
| Deterministyczny replay walki | Otwarte | Jest diagnostyka ruchu i ruchu sieciowego, lecz nie kompletny replay decyzji walki. |
| Sucha migracja z ServUO | Otwarte | Istnieją migracje zapisów NodeUO, ale nie pełna migracja danych świata ServUO. |
| Shard kanarkowy | Częściowo | Są flagi i wdrażanie canary funkcji; brak osobnego środowiska shardowego. |
| Budżety słabego sprzętu | Gotowe | Bramki wydajności klienta i serwera są w audycie. |
| Długi test restartów | Otwarte | Są testy restartu, ale nie wielogodzinny soak. |
| Zgłoszenie błędu w grze | Gotowe | `[report` oraz standardowy Help tworzą zgłoszenie dla personelu. |
| Testy uprawnień komend | Gotowe | Istnieje pakiet testów dostępu i audyt kolizji komend. |
| Telemetria według trybu klienta | Częściowo | Są koszty funkcji protokołu; podział wszystkich metryk według trybu nie jest kompletny. |

## Ostatnie bramki

- `pnpm test`: wszystkie testy repozytorium przeszły w pełnym przebiegu, w tym 1451 testów serwera i nowe testy klienta.
- `pnpm audit:50:full`: 50/50 po końcowej zmianie architektury, w tym trzy silniki przeglądarek, restart świata, zgodność pakietów i limity modułów.
- `pnpm build`, `pnpm lint` i `git diff --check`: przeszły.
- Testy celowane po ostatnich zmianach: poczta, LFG, kalendarz, źródło przedmiotu, ceny, podgląd przekuwania, klasyczne gumpy i uprawnienia.

Ten dokument jest rejestrem pozostałej pracy. Nie stanowi deklaracji, że pozycje „otwarte” lub „częściowo” zostały ukończone.

## Odkryty problem z łańcuchami zadań

W 85 zdefiniowanych łańcuchach 32 cele typu `cast`, `special`, `escort`, `use`, `imbue`, `give` lub `deliver` nie mają jeszcze automatycznego zdarzenia potwierdzającego wykonanie. Panel administracyjny wskazuje dokładny łańcuch i etap. Nowego łańcucha z takim celem nie można rozpocząć; lista pokazuje „not yet playable”, a komenda podaje brakujące typy celów. Rozliczanie wcześniej rozpoczętego etapu odrzuca brakujące cele zamiast przyznawać nagrodę bez wykonania. Cele `collect` można spełnić przedmiotami aktualnie znajdującymi się w plecaku; `tithe`, `craft`, `talk` i `visit` mają podpięte zdarzenia. Pozostałe scenariusze wymagają rzeczywistych mechanik i testów przed ogłoszeniem ich jako działających.
