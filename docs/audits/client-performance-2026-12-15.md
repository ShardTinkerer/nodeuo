# Wydajność klienta NodeUO · 15 grudnia 2026

Najwięcej zbędnej pracy podczas gry w 3D powodowało rysowanie zasłoniętego świata izometrycznego. Na ekranie logowania największym zbędnym plikiem była ilustracja zastępcza. Wyniki dotyczą lokalnego środowiska Windows. Czasy procesora, transfer i liczba klatek to osobne miary.

## Co się zmieniło

| Próba | Przed | Po |
| --- | ---: | ---: |
| Transfer do formularza logowania, podgląd produkcyjnego buildu | 1423 KiB | 1004 KiB |
| Wywołania `app.render()` w około 2,1 s z oczu postaci | 127 | 0 |
| Wywołania `app.render()` w około 2,1 s w dioramie | 127 | 0 |
| Mediana czasu przygotowania geometrii 33 postaci, jedna w ruchu | 2,68 ms | 0,16 ms |
| Zakres bufora do wysłania po ruchu tej postaci | 3 089 340 B | 73 980 B |
| Zbędne aktualizacje buforów niezmiennego cienia przez 120 klatek | 240 | 0 |
| Odczyty wpisów statyk dla 64 NPC na jednym bloku przez 120 klatek | 491 520 | 64 |

**Start.** Klient pobiera zastępczą ilustrację po błędzie głównego tła. Wejście do GM Land z panelu nadal korzysta z ilustracji miasteczka. Podgląd Vite odpowiada na `HEAD` na podstawie metadanych pliku. Dla lokalnego indeksu Originals o rozmiarze 85 168 549 B ciało odpowiedzi miało 0 B. Wybranie Originals może wymagać pobrania pełnego indeksu.

**Wejście do świata.** Paleta kolorów z kreatora jest używana ponownie. Pobieranie masek świateł może zacząć się razem z pobieraniem pozostałych danych świata. Postacie i ubrania o identyfikatorach od 400 nie wymuszają już ładowania zastępczego banku animacji zwierzęcia 226. W lokalnym eksporcie daje to dodatkowo do 1 126 006 B oszczędności, jeśli żadne pobliskie stworzenie nie wymaga tego banku. Ta liczba dotyczy wejścia do świata, poza powyższą próbą logowania.

**Gra w 2D.** Kształt cienia i współrzędne tekstury aktualizują się niezależnie. Pulsowanie korzysta z przezroczystości istniejącej geometrii. Wyszukiwanie miejsc siedzących współdzieli indeks w ramach dekodowanego bloku. Wymiana bloku powoduje utworzenie nowego indeksu.

**Gra w 3D.** Pełnoekranowy widok wstrzymuje rysowanie Pixi i nakładek światła 2D. Pozostają aktywne zegar, ruch, sieć, dźwięk i aktualizacje sceny potrzebne do ustalenia widoczności. Pod obiema kamerami odnotowano po 127 aktualizacji świata. Po zamknięciu widoku wróciło 127 renderów Pixi w kolejnym oknie pomiarowym. Oba konteksty WebGL dioramy zostały zwolnione, a liczba monitorowanych subskrypcji wróciła do początkowej.

Siatka tłumu zachowuje geometrię nieruchomych postaci. Zmienione przedziały trafiają do WebGL i indeksu celowania. Zmiana układu bufora wymusza pełną aktualizację. Worker oblicza granice grup trójkątów scenerii. Zmiany przedmiotów poza wycinkiem mapy nie powodują ponownej budowy kompletnej, niezmienionej okolicy. Zmiana fasety, odświeżenie domu, jawne przeładowanie i brakujące bloki nadal wymuszają odczyt. Przerwy między celowo pominiętymi klatkami nie obniżają już rozdzielczości.

## Powtórzenie pomiarów

W katalogu głównym uruchom w PowerShellu poniższe polecenia. Do prób w przeglądarce potrzebne są lokalne dane gry, Chromium dla Playwright i Edge lub inny zainstalowany kanał wskazany przez `BROWSER_CHANNEL`.

```powershell
pnpm --filter @uo/client build
$env:PROFILE_PREVIEW = "1"
pnpm client:profile
node tools/audit/diorama-browser.mjs --profile
node tools/audit/diorama-browser.mjs --play
pnpm audit:diorama
pnpm --filter @uo/client exec vitest run diorama mobile-render-work asset-boot-budget
```

- **Logowanie** mierzy Playwright w Chromium przy 1920 × 1080 przez pięć sekund po pojawieniu się formularza. Zapis trafia do `apps/client/.profiles/client-profile-latest.json`. Dwa końcowe pomiary transferu zaokrągliły się do 1004 KiB. W ostatnim pomiarze wystąpiło jedno długie zadanie trwające 53 ms.
- **Gra** korzysta z odizolowanego GM Land na serwerze deweloperskim Vite, w Edge przy 1440 × 940 z zablokowaną paczką Originals. Po 760 ms stabilizacji każda próba trwa co najmniej 2100 ms. `artifacts/diorama/profile.json` zawiera liczniki, czasy i odstępy między wywołaniami `requestAnimationFrame`. Mediana odstępu wynosiła około 16,7 ms przed zmianą i po niej. Na tym stanowisku poprawa oznacza mniej zbędnej pracy przy tym samym rytmie wyświetlania. Wielkości zasobów serwera deweloperskiego nie są porównywalne z transferem produkcyjnego ekranu logowania.
- **Modele i cienie** sprawdzono oddzielnie. Pomiar geometrii w Node.js objął 25 powtórzeń rozgrzewających i 100 właściwych, z różnym wyposażeniem i częścią postaci na koniach. Liczby bajtów wynikają z zakresów buforów. Próbki nie obejmują pracy sterownika GPU. Testy regresji porównują wynik częściowej przebudowy z pełną i liczą operacje bez narzucania limitów czasu zależnych od komputera.

## Co warto nadal mierzyć

Przy wejściu do GM Land w lokalnym teście pobrano około 33 MB zasobów świata. Zestaw zależy od miejsca i napotkanych postaci. Przed dalszym dzieleniem atlasów warto zmierzyć pierwszy spacer na wolnym łączu i czas do uzyskania kontroli nad postacią. Test na placu nie obejmuje wielogodzinnej sesji ani profilu pamięci GPU na słabszych urządzeniach.
