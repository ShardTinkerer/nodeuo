# Proceduralne 3D w przeglądarce

## Pierwsze uruchomienie

1. Wejdź do gry w kliencie NodeUO. Na poligonie zacznij od `[gmland gate`. Poczekaj na budynki, następnie wpisz `[3d` lub `[diorama`.
2. Przeciągnij myszą albo palcem, aby obrócić model. Strzałki zmieniają kierunek i wysokość kamery. Kółko myszy oraz **+** i **−** zmieniają zbliżenie.
3. **Night** i **Daylight** zmieniają wyłącznie oświetlenie makiety. **Reset view** przywraca kamerę. **Refresh snapshot** ponownie odczytuje otoczenie. **Esc** zamyka okno.
4. Odwiedź `[gmland lamps` i `[gmland frost`. Powtórz próbę. Na innym emulatorze wystarczy wpisać `[3d`. Polecenie przechwytuje klient.

**Gra działa podczas podglądu.** Postać pozostaje w miejscu, w którym otworzyłeś makietę. Wybierz bezpieczną okolicę. To lokalny widok pojedynczej chwili. Zmiany po stronie serwera zobaczysz po odświeżeniu.

## Jak powstaje scena

- Klient pobiera z pamięci obszar 33 × 33 pól. Wysokości narożników terenu budują ciągłą siatkę. Jeden poziom modelu odpowiada siedmiu jednostkom Z. Statyki, przedmioty, postacie i budynki korzystają z lokalnych współrzędnych. Podgląd nie wysyła żądań zwiększenia zasięgu.
- Reguły rozpoznają wybrane materiały i rodzaje przedmiotów. Drogi, drzewa, latarnie, bramy i inne elementy mają uproszczone modele. Bryła budynku wynika z zasięgu i wysokości elementów multi. Rozmieszczenie okien, kształt dachu i sylwetki postaci są umowne. Nieznane obiekty mogą zostać pominięte. Kolizje i obszary użytkowe wciąż określa gra.
- Moduł ładuje się na żądanie. WebGL 2 rysuje jeden bufor trójkątów na każdą zmianę widoku. Sam podgląd nie odrysowuje kolejnych klatek w bezruchu. Wymiary bufora są ograniczone do 2000 pikseli na dłuższym boku. Po zamknięciu moduł zwalnia bufor, program i kontekst. Podstawowy klient nadal działa pod oknem.
- Budżet to 100 tysięcy trójkątów, 4096 obiektów scenerii, 80 sylwetek i 32 budynki. Licznik **ms mesh** obejmuje zebranie danych i przygotowanie geometrii na procesorze. Nie mierzy opóźnienia sieci, kompilacji shaderów ani FPS.

## Co dalej, jeśli makieta się sprawdzi

Pełny tryb gry w 3D wymagałby podziału modelu na aktualizowane niezależnie sektory 8 × 8, tworzenia geometrii w wątku roboczym i osobnej warstwy animowanych postaci. Po stronie klienta trzeba odtworzyć zaznaczanie celu pod kursorem, ukrywanie dachów i ruch między piętrami. Serwer nadal decydowałby o dostępności pola, zasięgu i interakcjach. Warto zacząć od ruchu w GM Landzie i porównać odpowiedzi serwera na tę samą trasę w obu widokach. Trzeba też sprawdzić sprzęt ze zintegrowaną grafiką i urządzenia mobilne.

## Test

Z głównego katalogu uruchom `pnpm audit:diorama`. Test otwiera tymczasowy GM Land, używa Edge i poleceń czatu. Porównuje obrazy po obrocie i zmianie oświetlenia, sprawdza zamknięcie i niezmienioną pozycję bohatera, a następnie odwiedza dwie inne dzielnice. Pliki trafiają do `artifacts/diorama`.
