# Spacer w 3D i diorama

## Pierwszy spacer

1. Wejdź do gry w kliencie NodeUO w przeglądarce z WebGL 2. W GM Land z układem Town wpisz `[gmland gate`.
2. Wpisz `[fps` i obróć się na północ, w stronę portalu. Przeciągaj lewym przyciskiem myszy albo naciśnij **M**, żeby rozglądać się bez trzymania przycisku.
3. Skieruj się na wschód, przejdź **W** kilka pól, a potem spójrz na północny zachód. Naciśnij **L** i zobacz, jak lampy i portal oświetlają plac. **H** ukrywa interfejs do zrzutu ekranu.
4. Naciśnij **F**, żeby obejrzeć miasteczko z góry. Drugie **F** wraca do oczu postaci. **Esc** zwalnia mysz, a gdy mysz jest już wolna, zamyka widok.
5. Wróć do czatu i wypróbuj `[gmland lamps`, `[gmland market` lub `[gmland frost`. Po każdej podróży wpisz `[fps`. W dzielnicy latarni spójrz na północny zachód, żeby obejrzeć fasadę domu.

Polecenia `[fps`, `[3d eyes` i `[3d fps` otwierają widok z oczu. `[3d` i `[diorama` zaczynają od widoku z góry. Klient przechwytuje te polecenia lokalnie, więc można spróbować ich również na innym emulatorze. Polecenia `[gmland …` wymagają poligonu NodeUO.

**Gra trwa podczas spaceru.** Ruch zmienia pozycję bohatera na serwerze. Samo rozglądanie się oraz obracanie dioramy pozostawia postać w miejscu. Wybierz na początek bezpieczną okolicę.

## Sterowanie

| Klawisz lub gest | Działanie |
| --- | --- |
| **W A S D** | Ruch względem kamery w ośmiu kierunkach UO. Obrót postaci może zająć pierwszy krok. |
| **Shift** + ruch | Bieg według reguł serwera. |
| **E** | Użycie pobliskich ruchomych drzwi po wyświetleniu podpowiedzi. Serwer sprawdza dostęp. |
| Przeciąganie lub strzałki | Rozglądanie się albo obrót makiety. |
| Kółko myszy, przyciski **+** i **−** | Zmiana zbliżenia. |
| **M** lub dwuklik | Przejęcie lub zwolnienie myszy w widoku z oczu, jeśli przeglądarka na to pozwala. |
| **F** | Zmiana kamery. |
| **L** | Lokalny podgląd dnia lub nocy. |
| **Reset** | Domyślna kamera i światło z serwera. |
| **Refresh** | Ponowne odczytanie otoczenia. |
| **H** | Ukrycie lub pokazanie interfejsu. Dwuklik przywraca ukryty interfejs. |
| **Esc** | Zwolnienie myszy lub powrót do widoku izometrycznego. |

## Jak powstaje scena

- `diorama-model` pobiera z bieżącej sesji wycinek 37 × 37 pól oraz dodatkowy rząd wysokości narożników. Środek wycinka przesuwa się co cztery pola. `diorama-stream` korzysta z pamięci bloków klienta, reaguje na zmiany przedmiotów i domów oraz odrzuca spóźnione wyniki po dalekiej teleportacji. Zasięg sieciowy pozostaje taki sam.
- `diorama-buildings` i `diorama-roofs` składają ściany, otwory, podłogi, schody, dachy i statki z elementów mapy, multi i projektów domów dostarczonych przez serwer. Drzwi wysłane jako osobne obiekty mają pierwszeństwo. Jeden kafel to jednostka pozioma, siedem jednostek Z to jednostka pionowa.
- `diorama-worker` przygotowuje siatkę otoczenia poza głównym wątkiem i przekazuje bufor do WebGL 2. Gdy przeglądarka odrzuci uruchomienie workera, klient buduje geometrię lokalnie. Osobny bufor ruchomych postaci umożliwia animację bez ponownego tworzenia miasta.
- `diorama-gl` rysuje scenę z materiałami generowanymi w przeglądarce, mapą cieni i maksymalnie dwunastoma pobliskimi źródłami światła jednocześnie. Przy dłuższych spadkach płynności klient zmniejsza rozdzielczość renderowania. Zamknięcie okna zwalnia zasoby GPU i kończy pracę workera.
- `diorama-walk` wykorzystuje zwykły mechanizm chodu klienta, prognozowanie ruchu, potwierdzenia i korekty serwera. Kamera śledzi wysokość, interpolację kroku, wierzchowca oraz stan ducha. Protokół UO i wyeksportowane grafiki pozostają bez zmian.

## Zakres i ograniczenia

To stylizowany widok do eksploracji. Wybór celu, walka, obsługa ekwipunku, budowanie i pełny interfejs gry pozostają w widoku izometrycznym. Rozpoznanie materiału, kształtu sprzętu oraz rzadkich stworzeń jest przybliżone. Część dekoracji może zostać pominięta. Odległy krajobraz na horyzoncie jest dekoracyjny. Serwer rozstrzyga kolizje i prawo do użycia obiektów.

Limity wycinka wynoszą 210 tysięcy trójkątów scenerii, 60 tysięcy trójkątów postaci, 6000 obiektów, 80 postaci i 32 konstrukcje multi. Licznik **ms mesh** obejmuje zebranie danych i przygotowanie geometrii na procesorze. Czas klatki i opóźnienie połączenia mierzy się oddzielnie.

## Test przeglądarkowy

W głównym katalogu uruchom `pnpm audit:diorama`. Test otwiera tymczasowy GM Land i Edge. Sprawdza obie kamery, zmianę światła, izolację sterowania, przejście przez granicę wycinka z potwierdzeniem pozycji na serwerze, teleportację do domu i kolejne otwarcia w innych dzielnicach. Obrazy trafiają do `artifacts/diorama`. Test wymaga dostępnych lokalnie danych świata i budynków.
