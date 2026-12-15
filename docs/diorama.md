# Spacer w 3D i diorama

## Pierwszy spacer

1. Wejdź do gry w kliencie NodeUO w przeglądarce z WebGL 2. W GM Land z układem Town wpisz `[gmland gate`.
2. Wpisz `[fps` i obróć się na północ, w stronę portalu. Przeciągaj lewym przyciskiem myszy albo naciśnij **M**, żeby rozglądać się bez trzymania przycisku.
3. Skieruj się na wschód, przejdź **W** kilka pól, a potem spójrz na północny zachód. Naciśnij **L** i zobacz, jak lampy i portal oświetlają plac. **H** ukrywa interfejs do zrzutu ekranu.
4. Naciśnij **F**, żeby obejrzeć miasteczko z góry. Drugie **F** wraca do oczu postaci. **Esc** kolejno zwalnia mysz, anuluje aktywny wybór celu i zamyka widok.
5. Wróć do czatu i wypróbuj `[gmland lamps`, `[gmland market` lub `[gmland frost`. Po każdej podróży wpisz `[fps`. W dzielnicy latarni spójrz na północny zachód, żeby obejrzeć fasadę domu.

Polecenia `[fps`, `[3d eyes` i `[3d fps` otwierają widok z oczu. `[3d` i `[diorama` zaczynają od widoku z góry. Klient przechwytuje te polecenia lokalnie, więc można spróbować ich również na innym emulatorze. Polecenia `[gmland …` wymagają poligonu NodeUO.

**Gra trwa podczas spaceru.** Ruch zmienia pozycję bohatera na serwerze. Samo rozglądanie się oraz obracanie dioramy pozostawia postać w miejscu. Wybierz na początek bezpieczną okolicę.

## Sterowanie

| Klawisz lub gest | Działanie |
| --- | --- |
| **W A S D** | Ruch względem kamery w ośmiu kierunkach UO. Obrót postaci może zająć pierwszy krok. |
| **Shift** + ruch | Bieg według reguł serwera. |
| **E** | Użycie pobliskich ruchomych drzwi po wyświetleniu podpowiedzi. Serwer sprawdza dostęp. |
| **U** | Interakcja z postacią pod celownikiem, wsiadanie na własnego wierzchowca lub zsiadanie. |
| **X**, **V** | **X** włącza tryb walki i wskazuje żywy cel do ataku. **V** przełącza między walką a pokojem. |
| **1**, **2**, **3**, **4** | Wybór Heal, Magic Arrow, Fireball lub Lightning. Rozwijana lista zawiera 64 czary Magery z ośmiu kręgów. |
| **C** | Próba rzucenia wybranego czaru. Zaczekaj na prośbę serwera o wskazanie celu. |
| **Q** lub krótkie kliknięcie | Wskazanie postaci pod **środkiem ekranu** lub widocznego miejsca, jeśli zaklęcie na to pozwala. |
| **G**, **R** | **G** wskazuje podłoże dla czaru obszarowego, **R** wskazuje siebie. |
| Przeciąganie lub strzałki | Rozglądanie się albo obrót makiety. |
| Kółko myszy, przyciski **+** i **−** | Zmiana zbliżenia. |
| **M** lub dwuklik | Przejęcie lub zwolnienie myszy w widoku z oczu, jeśli przeglądarka na to pozwala. |
| **F** | Zmiana kamery. |
| **L** | Lokalny podgląd dnia lub nocy. |
| **Reset** | Domyślna kamera i światło z serwera. |
| **Refresh** | Ponowne odczytanie otoczenia. |
| **H** | Ukrycie lub pokazanie interfejsu. Dwuklik przywraca ukryty interfejs. |
| **Esc** | Zwolnienie myszy, anulowanie wyboru celu lub powrót do widoku izometrycznego. |

## Trzy próby w GM Land

1. **Jazda.** Na wolnym polu wpisz jako Admin `[mounts horse`, potem `[fps`. Spójrz na wschód i lekko w dół na konia obok postaci. Kiedy zobaczysz jego nazwę pod kompasem, naciśnij **U**. Przejedź kilka pól i ponownie naciśnij **U**. Przy zwykłej grze potrzebujesz wierzchowca, na którym serwer pozwala ci jeździć.
2. **Pojedynek.** Wróć do 2D i wpisz `[gmland arena`. W menu `[gmland` wybierz **Creatures** i postaw orka na arenie. Wpisz `[fps`, spójrz na orka, wybierz **3** i naciśnij **C**. Gdy pojawi się prośba o cel, naciśnij **Q**. Spróbuj **X** z bliska, a potem **V**, żeby wyłączyć tryb walki. Wyjście z widoku 3D samo w sobie nie kończy walki.
3. **Leczenie.** Wybierz **1**, naciśnij **C** i po prośbie o cel wybierz **R**. Koszt w manie na liście jest orientacyjny. Serwer ustala wymagania, zasięg, obrażenia i koszt. Do sprawdzenia zużycia many i reagentów użyj postaci z uprawnieniami gracza.

Zobacz [galerię projektu](../README.md#screenshots). Opcje **Reset** i **Refresh** w pierwszej osobie znajdziesz pod przyciskiem **Camera**.

## Jak powstaje scena

- `diorama-model` pobiera z bieżącej sesji wycinek 37 × 37 pól oraz dodatkowy rząd wysokości narożników. Środek wycinka przesuwa się co cztery pola. `diorama-stream` korzysta z pamięci bloków klienta, reaguje na zmiany przedmiotów i domów oraz odrzuca spóźnione wyniki po dalekiej teleportacji. Zasięg sieciowy pozostaje taki sam.
- `diorama-buildings` i `diorama-roofs` składają ściany, otwory, podłogi, schody, dachy i statki z elementów mapy, multi i projektów domów dostarczonych przez serwer. Drzwi wysłane jako osobne obiekty mają pierwszeństwo. Jeden kafel to jednostka pozioma, siedem jednostek Z to jednostka pionowa.
- `diorama-worker` przygotowuje siatkę otoczenia poza głównym wątkiem i przekazuje bufor do WebGL 2. Gdy przeglądarka odrzuci uruchomienie workera, klient buduje geometrię lokalnie. Osobny bufor ruchomych postaci umożliwia animację bez ponownego tworzenia miasta.
- `diorama-gl` rysuje scenę z materiałami generowanymi w przeglądarce, mapą cieni i maksymalnie dwunastoma pobliskimi źródłami światła jednocześnie. Przy dłuższych spadkach płynności klient zmniejsza rozdzielczość renderowania. Zamknięcie okna zwalnia zasoby GPU i kończy pracę workera.
- `diorama-walk` wykorzystuje zwykły mechanizm chodu klienta, prognozowanie ruchu, potwierdzenia i korekty serwera. Kamera śledzi wysokość, interpolację kroku, wierzchowca oraz stan ducha. Protokół UO i wyeksportowane grafiki pozostają bez zmian.
- `diorama-local-art` odczytuje jedną stronę lokalnego atlasu `texmap-atlas`. Z jej wzorów buduje w pamięci materiały drewna, muru, bruku, pokryć dachowych, kamienia i trawy. Przy częściowym eksporcie lub braku tekstur pozostają materiały proceduralne. Nie trzeba instalować NodeUO Originals.
- `diorama-actions` porównuje przecięcia promienia celownika z postaciami i otoczeniem. Ściana przed postacią blokuje wybór. `diorama-effects` reaguje na odebrane animacje, efekty i obrażenia. Opcja ograniczenia ruchu w systemie wyłącza gesty dłoni, krótkie błyski i rozbudowane cząsteczki.

## Zakres i ograniczenia

Walka i celowanie działają z oczu postaci. Do wskazywania przedmiotów, obsługi plecaka i budowania wróć do 2D przyciskiem **×**. Okna rozmów, handlu i gumpy przysłane przez serwer przywracają interfejs izometryczny. Kształty sprzętu i rzadkich stworzeń są przybliżone. Wierzchowce mają wspólny model konia. Część dekoracji może zostać pominięta. Odległy krajobraz na horyzoncie jest dekoracyjny. Serwer rozstrzyga kolizje i prawo do użycia obiektów.

Limity wycinka wynoszą 210 tysięcy trójkątów scenerii, 60 tysięcy trójkątów postaci, 6000 obiektów, 80 postaci i 32 konstrukcje multi. Licznik **ms mesh** obejmuje zebranie danych i przygotowanie geometrii na procesorze. Czas klatki i opóźnienie połączenia mierzy się oddzielnie.

## Test przeglądarkowy

W głównym katalogu uruchom `pnpm audit:diorama`. Test otwiera tymczasowy GM Land i Edge. Sprawdza obie kamery, zmianę światła, izolację sterowania, przejście przez granicę wycinka z potwierdzeniem pozycji na serwerze, teleportację do domu i kolejne otwarcia w innych dzielnicach. Obrazy trafiają do `artifacts/diorama`. Test wymaga dostępnych lokalnie danych świata i budynków.

Uruchom `node tools/audit/diorama-browser.mjs --play`, żeby sprawdzić wsiadanie i zsiadanie, wybór orka, trafienie Fireballem i przełączenie walki. Ten scenariusz wymaga również atlasu tekstur Classic. Oba testy blokują dostęp do prywatnego zestawu grafik. Zmienna `BROWSER_CHANNEL` pozwala wskazać inny zainstalowany kanał Chromium.

Opcja `--profile` mierzy pracę klienta w widoku izometrycznym, pod obiema kamerami 3D i po powrocie do 2D. [Raport wydajności](audits/client-performance-2026-12-15.md) opisuje wyniki i sposób ich odtworzenia.
