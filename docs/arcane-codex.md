# Arcane Schema Codex

## Pierwszy czar

Nowa postać otrzymuje księgę w plecaku. Kolejny egzemplarz sprzedają Mira the Mage i Thomas the Scribe za 250 sztuk złota. Thomas sprzedaje też puste zwoje po 5 sztuk złota.

1. Kliknij dwukrotnie **Arcane Schema Codex** w plecaku. Otwórz **Grimoire** i wybierz **Signal flare**.
2. W **Spell graph** sprawdź połączenia. Wyjście po prawej stronie bloku jest złote, a wejście po lewej jest niebieskie. W blokach warunkowych górny punkt ze znakiem ✓ oznacza **TAK**, dolny czerwony ze znakiem − oznacza **NIE**. Przeciągnięcie z drugiego punktu do tego samego bloku zmienia warunek. Powtórzenie istniejącego połączenia usuwa je. Po zmianie parametrów kliknij **Apply block**.
3. Nadaj czarowi nazwę. **Save draft** przechowuje niedokończoną wersję. **Validate & publish** sprawdza koszty, mechanikę, odkrycia i poziom postaci na serwerze.
4. Wróć do **Arcane Codex**. Wybierz czar i użyj **Scribe scroll**. Prosty czar wymaga jednego pustego zwoju. Księga wyświetla materiały dla konkretnego zaklęcia. Skrypt rozróżnia pergamin i list powitalny, mimo że mają tę samą grafikę.
5. Przeciągnij zapisany zwój na księgę w plecaku. To zużywa jeden zwój i zapisuje zaklęcie w tym egzemplarzu. Otwórz księgę ponownie i kliknij **Cast spell**. Możesz również użyć zwoju jednorazowo przez dwuklik.

Każda księga jest przypisana do konta i mieści do 128 wyuczonych zaklęć. Przy próbie dodania duplikatu lub przekroczenia limitu gracz odzyskuje zwój. Nauka i rzucanie są osobnymi operacjami. Rzucanie zależy od rangi, umiejętności magicznych, many, czasu odnowienia, miejsca i celu. Poziom badacza zależy od zdobytego doświadczenia oraz Inscription. Nowe bloki odblokujesz przez przeciąganie fragmentów wiedzy na księgę.

## Programowanie zachowania

| Wzór | Co demonstruje |
|---|---|
| Signal flare | Błysk i dźwięk uruchomione z jednego wejścia. |
| Arc spark | Wskazanie postaci, efekt graficzny i 10 obrażeń fizycznych. |
| Field aid | Zdrowie poniżej 50% uruchamia leczenie. Pozostałe przypadki przywracają wytrzymałość. |
| Guild well | Dwa warunki w szeregu. Inny członek gildii z mniej niż połową many odzyskuje 12 punktów. |

Wzory są edytowalne. Dostęp do warunków zdrowia, many i relacji wymaga rangi 4 i odkrycia **Fate gate**. Odpowiednie efekty też trzeba odblokować. Warunki korzystają ze stanu na początku wykonania grafu, więc leczenie w pierwszej gałęzi nie uruchomi drugiej w tym samym rzuceniu. Bloki można łączyć szeregowo lub rozgałęziać. Połączenie gałęzi uruchamia kolejny blok najwyżej raz. Serwer odrzuca cykle i nie wykonuje kodu gracza.

## Handel i trwałość

- Autor może sporządzać kolejne zwoje opublikowanego czaru. Nabywca może wyuczyć się zaklęcia, rzucić je jednorazowo albo odsprzedać niewykorzystany zwój. Domyślnie receptura pozostaje prywatna.
- Wymień zwój bezpośrednio, użyj sprzedawcy gracza przez `[pv stock` lub wpisz `[auction sell 250` i wskaż zwój. Opłata za wystawienie to 2%, w tym przykładzie 5 sztuk złota. Kupujący używa `[auction list` i wpisuje numer oferty, np. `[auction buy 1`.
- Zwój, wpis w księdze i postument wskazują numeryczną wersję zaklęcia. Modyfikacja opublikowanego projektu zachowuje poprzednią wersję. Zmiany materiałów, efektów i nazwy nowej wersji nie podmieniają już wydanych czarów.
- Plik `custom-spells.json` w katalogu zapisów przechowuje projekty i wcześniejsze wydania (format 4). Przywracaj go razem z odpowiadającym mu światem. Wczytywane są również poprzednie zapisy bez kolekcji `editions`.

**Arcane Schema Pedestal** pozwala wykonywać opublikowany czar automatycznie. Ustaw postument w świecie, przeciągnij zwój, dodaj rubiny jako źródło many i dwuklikiem wybierz cel. Kolejny dwuklik wstrzymuje lub wznawia pracę. Obowiązuje limit 12 pól od postumentu i zasięg zaklęcia dla wskazanego celu. Trwała przemiana przedmiotu wymaga zamocowanej dekoracji we własnym domu. Użyj poniższych iluzji, jeśli wygląd ma zmieniać się zależnie od widza lub godziny.

## Mistrz i uczeń

1. W **Grimoire** wybierz własne opublikowane zaklęcie. **Issue study edition** prosi o potwierdzenie i tworzy wydanie z osobnym numerem. Zgoda obejmuje wszystkich, którzy nauczą się tego wydania. Mogą tworzyć i sprzedawać własne warianty. Zgoda jest trwała dla tego numeru.
2. Wybierz **Scribe scroll** i sprzedaj lub podaruj zwój. Nazwa nowego zwoju zawiera autora, numer wydania i w przypadku wersji do nauki oznaczenie **[Study]**. Serwer sprawdza uprawnienia według numeru zapisanego na przedmiocie.
3. Uczeń przeciąga zwój na swoją księgę. W **Grimoire** wybiera zapisaną stronę, wpisuje nową nazwę i naciska **Create draft**. Serwer sprawdza księgę, rangę, odblokowane elementy i wolne miejsce. Z oryginału tworzy osobny projekt ucznia. Oryginał pozostaje w księdze i nadal tylko jego autor może sporządzać identyczne zwoje.
4. Uczeń otwiera **Edit graph**, wprowadza zmiany i publikuje własne wydanie. Pochodzenie receptury pozostaje na stronie, również po kolejnych przeróbkach. Księga wymienia poprzedniego twórcę i pierwszego autora. Wariant nie daje premii doświadczenia za pierwszą publikację.

Wybór **Issue private edition** tworzy kolejną wersję z prywatną recepturą. Zmiana grafu lub jego parametrów również przywraca prywatność nowej wersji. Wcześniejsze zwoje, strony i warianty zachowują swoje prawa. Autor udostępnia recepturę każdej nowej wersji osobno.

W **Cover & seal** dobierz kolor oprawy i jeden z czterech znaków. **Apply binding** zmienia kolor przedmiotu w plecaku i tytuł używany w klasycznym oknie księgi. Ustawienia dotyczą tego egzemplarza księgi. Projektowanie oprawy i rozwijanie receptur wymaga funkcji `spell.composer`.

## House magic

**House magic** w księdze przechowuje reguły przypisane do domu. Właściciel wybiera nieruchomość, godziny według zegara świata, odbiorców, formę, kolor i dekoracje zamocowane przez Lock Down. Przed zapisem można zmienić w symulatorze godzinę, przynależność do listy i odległość. **Bind to house** zapisuje zmiany. **Reload** wczytuje stan z serwera. Wyłączenie reguły i ponowny zapis przywracają pierwotny wygląd, o ile nie działa inna reguła.

- **Awaken** pokazuje zbliżającej się postaci animowanego strażnika, żywiołaka lub jelenia. Może wypowiedzieć powitanie, zaproponować próbę lub poprowadzić przez galerię. Pozostaje iluzją bez walki i łupu.
- **Transfigure** zmienia kształt lub kolor dekoracji. Dla przedziału 19–06 ustaw **Custom hours**, wybierz lampę i zaznacz zamocowane przedmioty.
- **Veil** przedstawia budynek gościom spoza listy jako ruiny, kapliczkę albo zagajnik. Właściciele i współwłaściciele widzą właściwy budynek. Można wskazać gildię, przyjaciół domu lub wybrane osoby. Uprawnienia do drzwi, dostęp do przedmiotów i kolizje pozostają w mocy. Iluzja nie gwarantuje ukrycia lokalizacji.

Dom mieści do ośmiu reguł. Każda może wskazać do 12 dekoracji i do 24 wybranych przyjaciół. Zasłona ma pierwszeństwo, potem decyduje kolejność reguł na liście. Serwer odrzuca zapis na podstawie nieaktualnej wersji. Przekazanie domu czyści przypisane zaklęcia. Te reguły są częścią nieruchomości i nie są przedmiotem handlu zwojami.

## Próba w akademii

1. Umieść posąg w domu i zamocuj go poleceniem `[house lock`. Wejdź w **House magic → Academy trial**. Wzór zajmuje dwa miejsca. Sprawdź wskazaną dekorację w obu regułach.
2. W regule **Awaken** zaznacz **Guardian trial**. Ułóż zagadkę, podaj trzy różne odpowiedzi i zaznacz właściwą. Możesz określić wypowiedzi po sukcesie i porażce. Krąg wymaga od jednego do czterech uczestników.
3. W następnej regule ustaw **Requires seal from**. Wzór przemienia posąg w latarnię po zaliczeniu próby. Zaznacz **Has seal** w symulatorze, by przetestować warunek. Kolejne reguły mogą budzić następnych strażników lub zmieniać inne dekoracje. Odbiorcy i godziny nadal obowiązują. Zasłona ukrywająca dom przed daną postacią ukrywa też strażników.
4. Wybierz **Bind to house**. Gość podchodzi na dwa pola i dwukrotnie klika strażnika. Odpowiedzi wybiera w zwykłym gumpie UO. Błędna odpowiedź wymaga odczekania pięciu sekund. W rytuale grupowym każdy uczestnik z innego konta musi poprawnie odpowiedzieć przy tej samej dekoracji w ciągu 30 sekund. Serwer sprawdza każdą postać ponownie w chwili zakończenia.
5. Aby wycofać się z niepełnego kręgu, dwukrotnie kliknij strażnika ponownie. Możesz to zrobić natychmiast po dołączeniu. Za udany rytuał każda postać płaci 5 many i otrzymuje własną pieczęć. Widzi odblokowaną dekorację, na przykład wskazówkę do dalszej części przygody. Właściciel nie może zmieniać kosztu ani pobierać opłat. Pieczęć nie zmienia ACL, kolizji ani praw do przedmiotów.

W zapisie domu pozostają pieczęcie 512 ostatnich postaci. Zmiana zapisanych reguł lub właściciela zeruje postęp. Trwające kręgi wygasają po restarcie. Same pytania i odpowiedzi są elementem zapisu świata. Gump z pytaniem wysyła trzy możliwości bez informacji o prawidłowym wyborze.

## Przejście po zdobyciu pieczęci

1. Zamocuj dwie dekoracje w jednym domu, na tej samej wysokości, w jednej linii ze wschodu na zachód albo z północy na południe. Odległość powinna wynosić od 2 do 11 pól. Zostaw obok rzędu wolny korytarz.
2. Załóż próbę na pierwszej dekoracji. Jeśli używasz **Academy trial**, przełącz drugą regułę z **Transfigure** na **Awaken**. Ustaw tę samą dekorację, zachowaj **Requires seal from** i pozostaw **Guardian trial** wyłączone w drugiej regule.
3. W **Passage of the seal → Arrival marker** wybierz drugą dekorację. Możesz też wybrać **Link on plan**, wskazać drugą dekorację na planie, użyć **Set arrival** i zatwierdzić przez **Apply to draft**. Zielona linia pokazuje projekt połączenia. Serwer sprawdza dostępność trasy podczas podróży. Nadaj przewodnikowi powitanie, np. „Stań na północ ode mnie i kliknij mnie dwukrotnie”. Użyj **Bind to house**.
4. Po rozwiązaniu zagadki przyjaciel, współwłaściciel lub właściciel domu widzi przewodnika, jeśli spełnia też warunki widoczności. Gracz staje na sąsiednim polu z boku rzędu, klika przewodnika dwukrotnie i potwierdza **Travel**. Trafia po tej samej stronie drugiej dekoracji. Przejście jest jednokierunkowe. Nie zużywa pieczęci ani dodatkowej many.

Przykładowo przy posągach na polach (101, 100) i (101, 103) gracz może przejść z (102, 100) do (102, 103). W ciągu 15 sekund na potwierdzenie musi pozostać na polu startowym. Po skoku przewodnik odczekuje 5 sekund.

Serwer sprawdza trasę dwukrotnie. Każde pole musi pozostać dostępne pieszo w tym samym domu, na jednej wysokości i w tym samym regionie. Drzwi, pułapka, pole z aktywnym skryptem, zajęte miejsce docelowe lub edycja domu blokują podróż. Obowiązują również ograniczenia Recall, w tym walka, przeciążenie, przedmiot na kursorze i zakazy regionalne. Przejście nie zmienia mapy, zamków ani listy dostępu. Klient klasyczny korzysta ze zwykłego gumpa UO.

## Projektowanie efektów wizualnych

W **Spell graph** wybierz blok **Visual effect → Design effect**. Podgląd odtwarza lokalne grafiki i kolory. Przy braku grafiki pokazuje miejsca błysków. Możesz wybrać kształt, barwę, tryb mieszania światła i czas trwania. **Use this effect** zapisuje wybór w otwartym grafie. Zapisz lub opublikuj graf, aby zachować zmiany. Próba nie zużywa many.

Serwer wysyła standardowe efekty UO 0xC0. **Aura** śledzi cel, a **Cross**, **Diamond** i **Halo** pojawiają się w stałych punktach przy celu. Wzory wielopunktowe działają dla zakresu **target** lub **caster** i dodają maksymalnie 21 błysków na graf. Limit dotyczy prezentacji. Liczba wywołań mechaniki zaklęcia pozostaje bez zmian.

O handlu planami i wspólnym przeglądzie projektu przeczytasz w [poradniku architektów i skrybów](letters-and-plans.md).

## Reakcje domu na gości

W **House magic → Activation** wybierz zamocowany przedmiot jako czujnik, rodzaj zdarzenia i czas działania od 5 do 120 sekund. Działanie jest osobne dla każdej postaci. Gracz musi widzieć czujnik i spełniać warunki reguły wewnątrz domu. **Reload → Recent activations** pokazuje do 12 ostatnich aktywacji bieżącego zestawu. Zapis zdarzeń pomija treść rozmów i dane graczy.

| Zdarzenie | Jak uruchomić |
|---|---|
| Approach | Podejdź do czujnika na dwa pola. Aby powtórzyć, oddal się i wróć po wygaśnięciu. |
| Pressure plate | Stań bezpośrednio na polu czujnika. |
| Spoken words | W odległości do dwóch pól wypowiedz lokalnie frazę zapisaną w regule. Każdy w pobliżu może ją usłyszeć. |
| Play a melody | Zagraj w pobliżu czujnika, np. `[playinstrument CEG`. Liczy się udane wykonanie całej melodii. |
| Gather a circle | Zbierz przy czujniku od dwóch do czterech postaci z różnych kont. Każda musi mieć dostęp do reguły. |

Przykładową galerię utworzysz przez **Transfigure → Living painting**. Wybierz dekorację jako obraz i osobno wskaż od jednego do dwunastu zamocowanych eksponatów. Dwuklik obrazu otwiera klasyczny gump z wyglądem obiektów. Oglądanie działa również na standardowym kliencie i nie daje gościom dostępu do zawartości pojemników.

## Okno na inny pokój i portret wspomnień

W **Transfigure** wybierz ramę oraz jeden z trzech trybów. Zaznacz od jednego do dwunastu innych zamocowanych eksponatów. Jeden z nich będzie środkiem kadru. Wszystkie muszą mieścić się na tej samej kondygnacji w kwadracie 3 × 3, 5 × 5 lub 7 × 7. Na planie można wskazać eksponaty, środek, czujnik i cel.

| Tryb | Widok po dwukliku |
|---|---|
| **Window to a room** | Izometryczny obraz wybranego obszaru domu z obecnym wyglądem eksponatów dla danego widza. |
| **Enchanted mirror** | Lustrzane rozmieszczenie obiektów w tym samym widoku. |
| **Memory portrait** | Wygląd i położenie przedmiotów z chwili związania. **Recapture on bind** zastępuje wspomnienie przy następnym zapisie. |

Okna i lustra mogą pokazywać również zatwierdzoną posadzkę i tylne ściany. Włącz tę opcję tylko dla pokoju, który chcesz ujawnić. Domyślne tło to kamienna posadzka. Widok pomija inne obiekty, drzwi, postacie, pojemniki i rozmowy. Zwolnienie eksponatu usuwa go z kadru. Zwolnienie środka lub odejście od ramy na więcej niż dwa pola zamyka okno. Przez 30 sekund serwer sprawdza widok przy każdym cyklu reguł i wysyła nowy gump tylko po zmianie. **Refresh** otwiera kolejny podgląd.

## Przykładowe instalacje

- **Awaken → Ghost steward** rozpoznaje członków gildii właściciela. Dwuklik i **Announce my arrival** pozwalają widocznemu gościowi powiadomić obecnego w grze gospodarza raz na minutę. Pozostaw próbę i przejście wyłączone, aby steward mógł przyjmować gości.
- **Seasonal garden** zmienia dekorację wraz z sezonem serwera. Wybierz oryginalną barwę, jeśli chcesz widzieć naturalne kolory roślin.
- **Sliding bookcase** zamienia zamknięte drzwi domu w regał. Ustaw **Spoken words** i wskaż zamocowany czujnik obok przejścia, wewnątrz domu. Wypowiedz frazę w odległości do dwóch pól od czujnika i drzwi. Zwykła lokalna mowa jest publiczna.
- **Enchanted door** może reagować na melodię z instrumentu albo na zgromadzenie od dwóch do czterech uprawnionych osób z odrębnych kont. Jeden aktywny mechanizm obsługuje jedne drzwi. Przy podwójnych drzwiach zabezpiecz oba skrzydła.
- **Full moon gate** działa w pełnię księżyca Trammel. Sprawdź fazę przez `[sky`. Wskaż dwie dekoracje według zasad przejścia z pieczęcią. Sama pełnia wystarcza zamiast zagadki. Po dwukliku bramy właściciel, współwłaściciel lub przyjaciel musi potwierdzić podróż przed końcem pełni.

Mechanizm drzwi uruchamia zwykłe otwarcie. Obowiązują zasady domu i klucze. Po otwarciu przez drzwi mogą przejść inni. Pozostaw dostępne drugie wyjście. W razie potrzeby właściciel może wyłączyć regułę. Odbudowa zachowuje mechanizm przy drzwiach w tym samym miejscu, a usunięcie drzwi wyłącza przypisaną regułę.

Na poligonie diagnostyka `wards.debug(houseId, serial)` sprawdza reguły dla połączonej postaci. Pomiń numer domu, podając `null`, aby użyć domu pod postacią. Wynik zawiera stan zegara, sezon i fazę, warunki TAK/NIE, pierwszy niespełniony warunek i 12 ostatnich aktywacji. Pomija treść wypowiedzi i melodii.

## Orkiestra i uczelnie graczy

Wpisz `[orchestra` w zwykłym kliencie UO lub w NodeUO. Każdy muzyk potrzebuje instrumentu w plecaku. Próbę otwiera np. `[orchestra lead CEG.CEG. 120`. Druga osoba dołącza przez `[orchestra join .E.G.E.G`, dyrygent rozpoczyna utwór przez `[orchestra play`. Kropka oznacza pauzę. Utwór mieści 2–16 znaków A–G lub pauz przy tempie 60–160 uderzeń na minutę. Od dwóch do pięciu osób z różnych kont stoi do pięciu pól od dyrygenta. Każda partia zużywa jedno użycie instrumentu i wymaga testu Musicianship. Publiczność w promieniu 12 pól słyszy dźwięki standardowych instrumentów. Do wyjścia służy `[orchestra leave`.

W domu gracza, poza trybem budowania, otwórz `[university`. Właściciel ustala nazwę uczelni, czesne od 0 do 10 000 sztuk złota i jeden egzamin. Ma do wyboru trzy rodzaje zajęć.

| Przykład polecenia mistrza | Pokaz i egzamin |
|---|---|
| `[university teach CEG 25 Akademia Lutni` | Zagraj `[playinstrument CEG`. Można użyć własnej melodii złożonej z 2–8 nut. |
| `[university teach +1001 0 Cech` | Wykonaj `[craft 1001`. Zastąp numer identyfikatorem istniejącej receptury. |
| `[university teach #19021 50 Lyceum` | Podaj numer własnego wydania **Study**. Rzuć je, przekaż uczniowi odpowiedni zwój, a uczeń zapisze go we własnym Kodeksie i rzuci zaklęcie. |

Mistrz jako pierwszy demonstruje zadanie. Uczeń z innego konta wybiera **Enrol for free** albo wpisuje `[university enroll` i wykonuje to samo zadanie w obecności mistrza. Obie osoby muszą być żywe, widoczne i w odległości do ośmiu pól. Po zaliczeniu uczeń otwiera ponownie gump i potwierdza opłatę lub wpisuje np. `[university graduate 25`. Gracz otrzymuje imienny dyplom na jednym pustym zwoju, a mistrz dostaje ustalone czesne. Egzamin nie nadaje dodatkowych punktów umiejętności.

W domu działa jeden kurs dla maksymalnie 64 postaci. Rejestr jest zapisywany wraz z domem. Zmiana kursu, jego zamknięcie lub przekazanie nieruchomości kasuje rejestr. Wydane wcześniej dyplomy pozostają w świecie.

## Zgodność i sprawdzanie

Klasyczny klient UO używa zwykłego gumpa księgi, odpowiedzi przycisków, przeciągania zwojów i celownika. Serwer wysyła iluzje z użyciem istniejących pakietów przedmiotów i postaci. Edytor grafu, symulator oraz edycja reguł wymagają wynegocjowanej funkcji `spell.composer`. Żaden tryb nie wymaga prywatnej biblioteki Originals.

W **Custom House** podstawowa edycja korzysta ze standardowych komunikatów UO. Po uzgodnieniu narzędzi NodeUO gracz otrzymuje również historię cofania i ponawiania zmian, sprawdzenie projektu, kopiowanie obszaru i szablony. Zmiana piętra ustawia warstwę edycji.

Te polecenia uruchom w głównym katalogu repozytorium.

```sh
pnpm --filter @uo/client run smoke:arcane-book
pnpm --filter @uo/client exec node scripts/smoke-house-workshop.mjs
pnpm --filter @uo/client run build
node tools/audit/client-server-browser-e2e.mjs --wards
node tools/audit/client-server-browser-e2e.mjs --travel
```

Testy przeglądarkowe uruchamiają oddzielny lokalny świat z kontem testowym. W scenariuszu `--wards` sprawdzane są zapis reguły i przywrócenie dekoracji, a następnie publikacja, zapis, nauka i rzucanie czaru z fizycznej księgi jako gracz. Test ustawia wysoką Magery i zapas many, aby wynik rzutu był powtarzalny.
