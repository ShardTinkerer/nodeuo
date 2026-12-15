# Atelier i studia GM Land

## Pierwszy wieczór w miasteczku

Wpisz `[fps`, aby wyruszyć na spacer z perspektywy postaci, lub `[3d`, aby obejrzeć okolicę z góry. [Instrukcja 3D](diorama.md) opisuje sterowanie, ograniczenia i testy przeglądarkowe.

Uruchom `tools\bats\run-all.bat`. W [GM Land](http://127.0.0.1:2596/#gmland) wybierz **Start town** albo **Resume world**, następnie **Play in browser**. Wznowienie starego miasta dodaje ogrody na wolnych polach. Układ *field* celowo pozostaje pusty. Nie resetuj istniejącego zapisu, aby obejrzeć aktualizację.

1. Wpisz `[gmland studio` albo otwórz **Travel → Studios**. W **Climate gardens** lewa kolumna przenosi tylko postać. Prawa zmienia również pogodę i porę dnia dla całego GM Landu. Wybierz **Snowfall**, następnie **Night rain**. Alternatywy to `[gmland frost`, `[gmland dunes`, `[gmland marsh` i `[gmland grove`.
2. Ustaw **Options → Graphics → Atmosphere → Cinematic**. Przejdź do `[gmland lamps`, ustaw północ przez **Weather**, porównaj **Lamps on** i **Lamps off**. W `[film` wybierz postać do śledzenia i zapisz zdjęcie lub panoramę. Szczegóły opisuje [poradnik atmosfery](../apps/client/ATMOSPHERE.md).
3. Wypróbuj `[gmland gallery`. Wpisz **0x375A**, barwę **53** i kliknij **Play effect**. Sprawdź animację 16. W `[gmland materials` wybierz materiał po numerze grafiki lub otwórz warsztat architekta. **Art & motion** odtwarza podgląd tylko u oglądającego. Dostępne identyfikatory zależą od danych klienta i ciała postaci.
4. Uruchom `[gmland showcase` i wybierz szkołę czarów. Pokaz odczytuje rejestr, koszt i przypisany dźwięk. Dla efektów realizowanych w kodzie używa motywów poglądowych. **Stop** przerywa pokaz. Rzeczywiste czary rzucisz przez `[gmland magic`.
5. Otwórz [Siedem Portów](game-systems/frontier.md) przez `[frontier`, a następnie [pracownię magii i teatr](game-systems/arcane-stage.md) przez `[prism`. Na starszym poligonie brakujące skrypty tych dwóch modułów zostaną dodane podczas startu. Zachowujemy istniejące kopie.

## Pierwsza scena w Atelier

1. Jako administrator w [Atelier](http://127.0.0.1:2596/#atelier) sprawdź, czy podświetlone jest **GM Land**. Dla pierwszej próby zostaw projekt **Starlit grove** w okolicy `[gmland plains`. Zacznij poza tym miejscem. Postać stojąca na planowanej drodze zablokuje zapis.
2. Przeciągnij pędzel po planszy. **Oak** dodaje pień i koronę, **Cottage** buduje otwartą konstrukcję z wejściem, **Custom** przyjmuje numer grafiki. **Actor** tworzy aktora sceny. Zaznaczenie środka ma złoty obrys. **Scan area** odświeża szare pola z obiektami. **Undo stroke** cofa ostatni ruch. To podgląd układu, teren i pliki UO pozostają bez zmian.
3. **Event studio** łączy wyzwalacz, warunek i listę akcji. Przykład reaguje na wejście w promień ośmiu pól. Możesz ustawić dwuklik aktora, świt, zmierzch lub uruchamianie ręczne. Wybierz **Dry run**, aby sprawdzić warunek i kolejność bez skutków w grze. Akcje są sortowane według sekund, przy remisie decyduje kolejność w edytorze.
4. Wybierz **Preview changes**. Sprawdź cel, czerwone pola, liczby obiektów i zależności. **Confirm changes** zamontuje scenę. W grze wpisz `[gmland plains`. Posłuchaj Lyry i znajdź wskazaną latarnię. Cel wygasa po pięciu minutach. Jeżeli już stoisz obok, w **Content manager** wybierz **Start** po 10 sekundach od poprzedniego uruchomienia.
5. Zmień projekt i numer wersji. Po zatwierdzeniu kolejnej wersji otwórz **Time machine → Compare & restore**. Porównaj rysunki sprzed i po operacji. Potwierdzenie odtwarza wybrany projekt sprzed wskazanej rewizji. Cofnięcie pierwszego zapisu usuwa instalację. Zachowujemy 48 ostatnich edycji świata. W celu odsunięcia zmian całego poligonu użyj [checkpointu GM Land](admin/gm-land.md).

## Wersje i publikacja

- **Export draft** zapisuje bieżący szkic. **Download** pobiera zapisaną wersję. **Open module** sprawdza sumę SHA-256 i schemat przed wczytaniem. Zapisz szkic przed opuszczeniem zakładki. Moduł zawiera odwołania do artów, rozmieszczenie, aktorów, zadania i deklaratywny skrypt. Własne pliki JS pozostają w Script Studio, a prywatne tekstury instaluje się oddzielnie. `pnpm originals:check` sprawdza wersję i próbkę grafik.
- Zależność `forest@2` wymaga co najmniej drugiej wersji projektu `forest` w świecie docelowym. Przykład zależności można rozszerzyć o kolejne wpisy po przecinku.
- **Deployment studio** w głównym panelu pobiera zapisaną wersję z działającego GM Landu. Wpisz docelową mapę i współrzędne na serwerze głównym. **Publish** wyświetla różnice. Zapis wymaga potwierdzenia, zgodności rewizji i skrótu oraz ponownego sprawdzenia zajętości. W panelu podrzędnym nie ma tej operacji. Przed publikacją obejrzyj ukształtowanie terenu, istniejące statyki i dojście w grze. Kontrola zajętości obejmuje obiekty świata i obszary domów.
- Świat przechowuje maksymalnie 48 instalacji. Instalacja mieści 441 pól, do ośmiu aktorów, 32 akcje i 12 zależności. Osiem osi czasu może działać jednocześnie. Bieżące odtwarzanie i cele są tymczasowe. Definicje i historia zapisują się w zwykłym cyklu zapisu świata.

## Szukanie znikających obiektów

**Klient** – wpisz `[inspectworld`. Kliknij **Pick in world** i wskaż lampę, NPC albo obiekt. Możesz też wybrać go z listy albo wpisać numer seryjny. **Compare zoom** wykonuje serię 1× → 0,5× → 1×. **GM Land walk** przenosi postać pomiędzy placem, ulicą latarni, targiem, wnętrzem domu i akademią. Rozpocznij na placu, nie steruj do końca próby. **Export** zapisuje próbki lokalnie. Ostrzeżenie o zasobach porównuje minima z trzech minut obserwacji. Samo ostrzeżenie nie przesądza o wycieku.

**Serwer** – po **Share sample** i wyrażeniu zgody na diagnostykę otwórz **Atelier → Inspector**. Odśwież listę, wybierz obserwatora i wpisz numer obiektu. Widać obecność w świecie, zasięg, zbiór wysłanych obiektów i dobrowolnie przekazane próbki obrazu. Historia sesji zachowuje 16 próbek, cofnięcie zgody je usuwa. Statyki z plików mapy nie mają serwerowego numeru. Stan nadawcy nie potwierdza odebrania pakietu.

**Dwa klienty** – `[gmland compatibility` symuluje standardowy i rozszerzony zasięg na tych samych danych. Otwórz klasyczny podgląd domów i po negocjacji NodeUO także rozszerzony. [Testy formatów pakietów](architecture/emulator-scene-matrix.md) są lokalne. Osobny klient pozwala dodatkowo sprawdzić jego własny renderer.

**Obciążenie** – `[gmland arena-test` uruchamia w oddzielnym wątku 24 biegaczy oraz 100, 500 albo 1000 NPC. **Refresh results** pokazuje szybkość kroków, liczbę pakietów i zalegające obiekty. To test ruchu i widoczności. Nie mierzy liczby prawdziwych połączeń ani kosztu pełnego AI każdej postaci.

## Kontrola po zmianach

- `pnpm audit:gm-land:walk` uruchamia izolowany serwer, klasyczne logowanie TCP, testy okien oraz przeglądarkę. Potrzebne są dane gry i lokalny Edge.
- `pnpm audit:atelier` sprawdza edytor na tymczasowym zapisie. Nie publikuje na główny świat.
- `pnpm audit:gm-land:images` tworzy [porównanie obrazów](admin/gm-land-images.md). Przed zmianami zachowaj bazę zgodnie z instrukcją, a po teście obejrzyj raport w `artifacts/gm-land/compare/index.html`.
