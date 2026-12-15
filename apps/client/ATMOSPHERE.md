# Atmosfera, Folio i Silverglass

## Obraz i dźwięk na dowolnym emulatorze

W opcjach grafiki ustaw **Atmosphere**. Ta opcja jest niezależna od wyboru plików grafiki na ekranie startowym. Wszystkie tryby działają z wyeksportowanymi plikami UO. Zestaw NodeUO Originals jest opcjonalny.

| Profil | Działanie |
| --- | --- |
| Automatic | Dobiera wariant do urządzenia i obciążenia. Na słabszym sprzęcie pozostawia podstawową scenę. |
| Classic | Zachowuje standardową pogodę i światła, wyłącza dodatkowy ruch, odbicia i płynne odsłanianie dachów. |
| Enhanced | Próbkuje powierzchnie co 70 ms. Używa najwyżej 10 siatek odbić i 15 cieni obiektów. |
| Cinematic | Próbkuje powierzchnie co 48 ms. Używa najwyżej 32 siatek odbić i 45 cieni obiektów. Przy spadku wydajności przechodzi na Enhanced. |

Przy krytycznym obciążeniu, systemowym ograniczeniu ruchu lub wyłączeniu **Environmental details** klient pomija dodatkową warstwę. **No-flicker effects** ogranicza błyski. **Weather density** i **Water intensity** mają niezależne suwaki.

- Na nabrzeżu widać odbicia postaci, części stroju, budowli i widocznych lamp. Deszcz tworzy kałuże, kroki wywołują rozbryzgi, śnieg gromadzi się i topnieje. Ślady zanikają po kilku sekundach. Mgła snuje się między drzewami i nad bagnami. Wiatr porusza liśćmi, flagami i dymem.
- Przy opadzie śniegu powyżej 34 cząstek w pakiecie 0x65 pojawiają się podmuchy zamieci. Opóźnienie i głośność grzmotu zależą od symulowanej odległości od wyładowania. Profil Classic zachowuje zwykły śnieg.
- Po otwarciu standardowych drzwi światło dzienne wpada do pomieszczenia. Po zmroku blask najbliższej widocznej lampy pada po przeciwnej stronie progu. Klient rozpoznaje położenie zawiasu według lokalnego pliku z danymi budynków. Własne grafiki drzwi serwera wymagają pasujących wpisów.
- Słońce i pobliskie lampy wpływają na kierunek cienia. Odbicia korzystają z lokalnych tekstur przyciętych do powierzchni. To przybliżenie izometryczne. Nie pokazuje obiektów, których klient jeszcze nie wczytał. Smugi i runy dotyczą wybranych znanych efektów czarów.
- W opcjach dźwięku **Environmental sound** włącza akustykę otoczenia i dobór kroków do podłoża. Efekty przestrzenne uwzględniają położenie względem gracza, przegrody, drzwi i poziom piętra. Gdy brakuje danych o zabudowie, działa podstawowe tłumienie z odległością.
- **Adaptive score accents** steruje krótkimi frazami generowanymi w Web Audio. Wśród czternastu motywów są las, karczma, targ w dzień, nocna warta, krypta, biblioteka, miejsca kultu, gildia i spotkanie z bossem. Klient wnioskuje o otoczeniu z wczytanych statycznych elementów sceny. Nietypowa zabudowa lub brak danych może skutkować odtworzeniem motywu podstawowego.
- Krypty, jaskinie i duże sale mają różny pogłos. Gdy serwer zmienia utwór, poprzedni gra do rozpoczęcia nowego. Przejście trwa 950 ms. W walce i na spotkaniu gildii dodatkowy rytm może towarzyszyć nagraniu. Słyszalne dźwięki instrumentów barda ściszają podkład i wyciszają lokalną melodię na czas gry. Dźwięk wymaga odblokowania przez gest w przeglądarce.

Kod nie zmienia protokołu, prędkości ruchu, zasięgu wzroku ani reguł trafienia. Nie modyfikuje plików wyeksportowanych z gry.

## Spacer na pięć minut

1. W GM Land wpisz `[gmland lamps`, potem `[gmland weather`. Porównaj **Clear → Noon** i **Midnight**. Przejdź obok latarni i obserwuj cień przy stopach. Przełącz **Lamps off** i **Lamps on**. Oświetlenie uwzględnia położenie poruszającej się postaci między krokami.
2. Wejdź w dzień do budynku z oknem. Na posadzce widać trzy smugi. W nocy ustaw lampę blisko okna i sprawdź jasny prostokąt po drugiej stronie. Druga ściana skraca smugę. Klient rozpoznaje okna po metadanych kafelków, w tym witraże.
3. Podejdź do drzewa na trawie. Ruch postaci i widocznych NPC odchyla gałęzie i źdźbła, spod korony spadają liście. W pogodny dzień wypatruj promieni pod koronami. W deszczu albo o zmierzchu sprawdź dolinę między dwoma wzniesieniami. Na suchym piasku szukaj smug pyłu.
4. Wpisz `[gmland harbor`. Na pokładzie użyj `[boat anchor raise` i `[boat forward 3`. Za rufą rozchodzą się dwie spienione smugi. Przy brzegu widać osobną linię piany. Zakończ przez `[boat stop` i `[boat anchor drop`. Kilwater korzysta ze standardowych komunikatów o ruchu łodzi `0xF6`. Starsze emulatory czasami przesyłają tylko nową pozycję obiektu.
5. Otwórz `[gmland magic`. Sprawdź **Fireball** w nocy, **Hail Storm** nad grupą stworzeń i **Teleport** obok budynku. Kula niesie światło, grad rysuje kryształ na ziemi, a teleportacja załamuje obraz przy portalu. Klient odróżnia warianty po grafice i barwie efektu, m.in. dla trucizny i kuli ognia używających tego samego rysunku. Na innym shardzie wygląd zależy od wysyłanych efektów.

Polecenia `[gmland…` i `[boat…` dotyczą serwera NodeUO. Na innych shardach można odwiedzić podobne miejsca i rzucić te same czary zwykłą drogą. Do wyświetlania sceny wystarczają lokalne pliki i standardowe dane UO.

## Ujęcie i album

- Wpisz `[film` lub otwórz **Folio → Studio → Director camera**. Rozwiń listę z napisem **Player**, aby śledzić widoczną postać w pobliżu. Kamera wraca do bohatera, gdy cel znika, zmienia mapę lub oddala się na więcej niż 18 pól.
- **Close-up** i **Wide** uruchamiają płynny najazd lub odjazd po łuku. **Photo PNG** zapisuje aktualny kadr bez interfejsu i napisów. **Reset** przywraca dotychczasowe zbliżenie i główną postać.
- **Walk** lub **Folio → Studio → Walk panorama** zaczyna spacer. Idź powoli wzdłuż ulicy. Ramka na podglądzie pokazuje ostatnie ujęcie. Najlepszy efekt daje stałe przybliżenie i płynny ruch w jednym kierunku. W razie przerwy w pokryciu wróć na skraj ostatniej klatki i wybierz **Resume**.
- **Pause → Keep in album** zachowuje obraz w przeglądarce dla bieżącego profilu postaci. W **Album** kliknij miniaturę, aby otworzyć duży podgląd. Poruszaj się między zdjęciami strzałkami. **Esc** zamyka podgląd. Z poziomu albumu możesz pobrać PNG albo usunąć zdjęcie po potwierdzeniu. **Export PNG** działa również bez dostępu do IndexedDB. Album mieści sześć panoram. Eksportuj ważne zdjęcia przed usunięciem danych witryny.
- **End walk** kończy panoramę. **Esc** zamyka kamerę. W razie niezapisanych klatek powtórz czynność w ciągu czterech sekund, żeby je odrzucić. Wylogowanie usuwa niezapisany spacer.

Panorama łączy wyłącznie widoczne ujęcia tego samego świata. Pomija postacie, ich odbicia, pogodę i chwilowe efekty. Próbuje zapisać kolejny kadr najwyżej raz na 1,4 sekundy. Limit jednego spaceru wynosi 56 ujęć na płótnie 3072 × 2048. Czasowe zmiany dachów, pływających obiektów czy oświetlenia mogą pozostawić ślad w miejscu łączenia. Usługa działa lokalnie i nie publikuje zdjęć.

## Zdjęcia lokalne

W **Folio → Studio** użyj **Make a postcard**. Obraz jest przechwytywany raz. Dobierz ramkę, wpisz podpis i zapisz PNG przed zamknięciem karty. **Save picture** zapisuje sam widok gry. Interfejs, nazwy postaci, wypowiedzi i znaczniki są pomijane. Do zapamiętania miejsca w przeglądarce służy **Travels**. Żaden z tych przycisków nie wysyła obrazu na serwer.

## Przedmioty na serwerze NodeUO

Umieść pusty zwój bezpośrednio w plecaku. Otwórz **Folio → Studio → Open the shard studio** albo użyj polecenia `[photo` w zwykłym kliencie UO.

| Polecenie | Rezultat |
| --- | --- |
| `[photo self` | Portret z imieniem postaci i wyglądem noszonego wyposażenia. Wymaga naturalnej postaci człowieka, elfa lub gargulca. |
| `[photo invite` | Wskaż widocznego gracza w promieniu trzech pól. Oboje pozostańcie w miejscu. Zaproszenie jest ważne 25 sekund i wymaga jednorazowej zgody. |
| `[photo landscape` | Miniatura terenu 5 × 5 pól z ozdobnymi symbolami. Rejestruje rodzaj gruntu. Pomija postacie, domy, zawartość pomieszczeń i przedmioty. |
| `[photo echo` lub `[echoes` | Własny portret, miejsce oraz sześć sekund działań i ruchu. Nie wychodź poza siedem pól od punktu startu. Ślad ma 25 próbek względnych i do 12 zapisanych działań. |
| `[photo stop` | Anuluje rozpoczęte zaproszenie lub zapis trasy. |

Zwój jest pobierany przy udanej ekspozycji. Dwuklik w plecaku otwiera obraz. Przedmiot można przekazać lub wystawić na aukcję. Nowy właściciel widzi zawartość, także imię sportretowanej postaci. Zdjęcie zachowuje datę UTC i identyfikatory grafiki. Nie przechowuje nazw kont, numerów seryjnych ani danych z czatu. Stroje wykorzystują dostępne warstwy papierowej lalki, więc wygląd może zależeć od zestawu grafiki odbiorcy.

### Echoes of the Past

Tylko echo zawiera **mapę i współrzędne miejsca**, widoczne też dla kolejnego posiadacza. Rejestruje się wyłącznie autor zdjęcia. Efekty odzwierciedlają rzucenie zaklęcia, zadanie i otrzymanie obrażeń, zwycięstwo, grę na instrumencie, trening i udane rzemiosło. Dane innych uczestników są pomijane. Serwer odtwarza zarejestrowane gesty i ich kolejność, z dokładnością do ćwierci sekundy.

Wróć z obrazem w plecaku na zapisaną mapę, najwyżej sześć pól od miejsca nagrania. Otwórz obraz i wybierz **Replay on site**. W klientach z wynegocjowanym kanałem `mods.channels` pojawi się widmowa postać w odtworzonym stroju. Pozostali użytkownicy na swoich klientach UO po wybraniu tej samej funkcji widzą efekty 0x70 i podpisy działań. Pokaz widzi tylko posiadacz. Widmo nie powoduje obrażeń, nie przyjmuje celowania i nie zajmuje miejsca w świecie. Wyjście poza obszar kończy pokaz.

Klasyczny klient otrzymuje zwykły gump UO z obrazem i punktami śladu. Po negocjacji NodeUO webowy klient ilustruje ten sam układ i animuje drogę na konstelacji punktów. Można to wyłączyć przez **Folio → Appearance → Illustrate NodeUO quests**. Ustawienie **Reduced UI motion** pozostawia ślad nieruchomy.

W **Folio → Shard** wyszukaj kartę według nazwy, opisu lub polecenia. Lista uwzględnia wyłącznie funkcje udostępnione bieżącemu kontu przez serwer. Zwykłe połączenie z innym emulatorem pozostawia lokalne zakładki Folio.

## Krótkie testy lokalne

Uruchom w katalogu `apps/client` po wyeksportowaniu zasobów. Skrypt przeglądarkowy uruchamia lokalny Vite i Edge. Opcjonalnie ustaw zmienną `BROWSER_CHANNEL` na zainstalowany kanał Playwright. Drugi przebieg wymaga lokalnej paczki Originals.

```sh
pnpm exec vitest run test/living-atmosphere.test.js test/atmosphere.test.js test/atmosphere-scenes.test.js test/shard-activities.test.js test/voyage.test.js
node scripts/smoke-atmosphere.mjs --director
node scripts/smoke-atmosphere.mjs --originals
```

Opcja `--director` sprawdza jeszcze ruch kamery, efekty magii, zdjęcie, łączenie klatek panoramy, zapis do albumu i usunięcie z niego. Skrypt podaje gotowe pakiety do klienta bez logowania. Sprawdza scenę, światło w drzwiach, zamieć, podstawowe i ilustrowane gumpy, odtworzenie i usunięcie echa, listę aktywności także w wąskim oknie i eksport PNG. Zapisuje podglądy oraz próbkę muzyki w `artifacts/atmosphere`. Pomiar p95 obejmuje wyłącznie wywołania funkcji aktualizującej odbicia i cienie. Nie mierzy całości renderowania ani pracy GPU.

W katalogu `apps/server` uruchom `pnpm exec vitest run test/silverglass.test.js`. Test korzysta z rzeczywistych obiektów świata, mechanizmu celowania, aukcji i zapisu stanu. Połączenia graczy i odpowiedzi na gumpy są symulowane.
