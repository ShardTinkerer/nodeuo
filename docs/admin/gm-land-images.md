# GM Land · Porównanie obrazów

Wszystkie komendy uruchamia się z głównego katalogu repozytorium. Obrazy i raporty pozostają w lokalnym katalogu `artifacts/gm-land`.

1. Wybierz stabilny stan ekranu, rozmiar okna, przeglądarkę oraz pakiet grafik. Polecenie `node tools/audit/gm-land.mjs --render` przeprowadzi próbę klienta. Gdy brakuje katalogu wzorców, program jednorazowo skopiuje istniejące PNG do `baseline`. Przy pustym katalogu pierwsze udane uruchomienie tworzy wzór z nowych obrazów.
2. Po zmianach uruchom ponownie `node tools/audit/gm-land.mjs --render`. Porównanie obejmuje pliki zapisane podczas tej sesji. Zrzuty innych widoków, na przykład panelu administracyjnego, mają oznaczenie **Spoza tej sesji**. Wzorce pozostają zachowane.
3. Otwórz `artifacts/gm-land/compare/index.html`. Ujęcia do oceny znajdują się na początku strony. Przy każdym są trzy klikalne miniatury. Pierwsza pokazuje obraz odniesienia, druga ostatni PNG, trzecia mapę różnic. Czerwone piksele przekraczają próg, żółte oznaczają większe odchylenia. Przyciemnione tło służy do orientacji.
4. Użyj `node tools/audit/gm-land-images.mjs`, żeby sprawdzić wszystkie istniejące PNG bez uruchamiania klienta i serwera. Narzędzie pomija pliki diagnostyczne `failed.png` i `*-failed.png`. Raport `compare/report.json` zawiera liczbę zmienionych pikseli, procent, rozmiary obrazów, średnią i największą różnicę oraz granice zmienionego prostokąta w kolejności `x1, y1, x2, y2`.
5. Gdy zaakceptujesz efekt, `node tools/audit/gm-land-images.mjs --save-baseline` kopiuje bieżące obrazy do `baseline` i **nadpisuje wzorce o tych samych nazwach**. Wzorce usuniętych ujęć trzeba przejrzeć osobno.

## Progi i automatyzacja

Domyślnie piksel liczy się jako zmieniony, gdy choć jeden kanał RGB różni się o więcej niż 24 z 255. Jeśli zmiana przekracza 4% powierzchni, kadr trafia do oceny. W ten sposób niewielkie różnice wygładzania krawędzi i animowanej pogody zwykle mieszczą się w tolerancji. Zmiana wymiarów, brak pliku i nowy kadr zawsze skutkują wpisem do oceny. Ruch NPC i skoki oświetlenia też mogą wymagać uwagi.

Obie komendy przyjmują flagi `--pixel=24` dla progu kanału od 0 do 255 i `--threshold=4` dla odsetka od 0 do 100. Wartość `--threshold=0.5` oznacza pół procenta. Dla statycznego panelu można wybrać `node tools/audit/gm-land-images.mjs --pixel=12 --threshold=0.5 --strict`.

Standardowo zmiana wyglądu jest zgłoszeniem do oceny. Flaga `--strict` kończy wykonanie kodem 1, gdy wystąpi jakikolwiek wpis do oceny. Błąd dekodowania albo brak choć jednej poprawnie porównanej pary zawsze daje kod błędu. Pliki PNG są przetwarzane kolejno. Limit rozmiaru pojedynczego obrazu i mapy różnic wynosi 16 777 216 pikseli.

Testy obliczeń i zapisu raportów uruchom z katalogu `apps/client` przez `pnpm exec vitest run test/gm-land-images.test.js`.
