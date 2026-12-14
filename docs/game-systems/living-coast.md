# Żywe wybrzeże

Wszystkie polecenia w tym przewodniku działają po stronie serwera. Korzystają z gumpów UO, zwykłych książek, wiadomości i istniejącego protokołu handlu. Na serwerze z domyślną konfiguracją przed poleceniem wpisz znak `[`. Nie trzeba dopisywać nawiasu zamykającego.

## Ostatnia latarnia Vesper

Gracz otwiera `[vesper`, `[lighthouse` lub `[harbor`. Może też powiedzieć „lighthouse” w pobliżu sprzedawcy z normalnym zachowaniem kupca w Vesper. Jeden wspólny zegar obejmuje wszystkich uczestników. Punkty leżą w Trammel. Tolerancja wynosi dziesięć pól.

1. Podejdź do punktu latarni przy 2895, 676 i wybierz **Ring the bell**. Od tej chwili załoga ma dwie godziny. Poziom zaopatrzenia spada do 50%.
2. Odwiedź nabrzeża przy 2876, 657 i 2875, 700. Wybierz **Search quay** na każdym z nich. Zadanie można rozdzielić między graczy.
3. Przygotuj narzędzia majstra, dwie sztabki żelaza i czarną perłę. Polecenie `[craft 36007` uruchamia zwykły proces rzemieślniczy z testem umiejętności. Można kupić gotowy pryzmat od innego gracza.
4. Wróć do latarni i wybierz **Fit prism**. Montaż zużywa jeden dostępny egzemplarz z plecaka. Serwer odczytuje numer receptury i zapisuje nazwisko twórcy. Ubezpieczony, pobłogosławiony lub zablokowany przedmiot pozostaje w plecaku.
5. Ustaw trzy lustra zgodnie z kolejnością symboli w wierszu. Kolejność zmienia się z każdą wachtą. Błędna odpowiedź pozostawia poprzednie światła zapalone.
6. Każdy uczestnik otrzymuje znak służby i może odebrać jedną latarnię po powrocie do punktu startowego. Rzemieślnik, który wykonał dostarczony pryzmat, również otrzymuje udział, jeśli jego postać nadal istnieje pod tym samym nazwiskiem. Powtórzenie roli nie powiela nagrody.

Jeśli upłyną dwie godziny, przemytnicy przejmą kanał na sześć godzin. Przeszukaj ponownie oba nabrzeża, zbierz manifesty i podpisz rozejm przy latarni. Ta gałąź ma własną listę uczestników. Sukces którejkolwiek gałęzi daje dobę spokoju. Po wygaśnięciu nieobsłużonej blokady handel wraca do normy. Czas biegnie również podczas wyłączenia serwera.

Kronika `[vesper history` zachowuje ostatnie 24 wpisy. Gracz widzi tam nazwiska i wynik wyprawy. Urządzenie świata i punkty kontrolne są logiczne. Serwer nie podmienia statycznych budynków ani elementów mapy Ultimy.

### Gospodarka i pamięć kupców

W Vesper cło od zakupu importowanych reagentów rośnie o 0,3 punktu procentowego za każdy brakujący punkt zaopatrzenia, maksymalnie do 21%. Stawka jest zaokrąglana do pełnych procentów, a dopłata jednostkowa w górę do pełnej monety. Cena sprzedaży gracza pozostaje bez zmian. Bieżące okno handlu zachowuje wycenę opartą na ofercie serwera przez standardowy czas sesji handlowej, również gdy faza zmieni się w trakcie zakupów.

Kupcy zmieniają zasięg spaceru i powitania zgodnie z zegarem świata. Pamiętają uczestników zwycięskiej wachty i emisariuszy rozejmu. Skrypty mogą subskrybować zdarzenie `vesper:phase` z polami `season`, `phase`, `supply`, `deadline`.

## Wieści z siedmiu portów i rady miejskie

Polecenie `[ports` lub `[townnews` otwiera gazetę. Możesz też wybrać **Ports** w oknie `[mentor` albo powiedzieć „news” do zwykłego kupca w promieniu czterech pól. Gazeta działa w klasycznym oknie UO. Przełączaj miasta między Britain, Minoc, Vesper, Magincią, Trinsic, Yew i Moonglow na Trammel. **Refresh** pobiera aktualny stan świata.

Gazeta pokazuje wyniki wyborów, liczbę wykonanych obowiązków, czas pozostały do końca dostaw, premię do uzupełniania zapasów i liczbę publicznych wypraw zaczynających się w danym mieście. W Vesper informuje też o stanie latarni i cle na reagenty. Kupcy wspominają lokalne zdarzenia w powitaniach. Informację o własnym prawie głosu lub zasługach w Vesper otrzymuje wyłącznie zainteresowana postać. Gazeta pomija indywidualne głosy, dane kont, treść zleceń i wyprawy gildii.

W dzielnicy handlowej otwórz `[council` i wybierz **Join the register**. Każde konto ma jedno miejsce w danym mieście. Pierwsza służba w tygodniu daje prawo oddania jednego głosu. Każdy z trzech obowiązków liczy się osobno raz na dobę UTC.

- **Trade** wymaga wydania co najmniej 100 monet w jednym opłaconym zakupie u miejscowego kupca.
- **Craft** wymaga udanego wytworzenia przedmiotu w mieście.
- **Night watch** zacznij przyciskiem **Start patrol** między godziną 21 a 5 czasu świata. Oddal się o co najmniej 30 pól i w tej samej dzielnicy wybierz **Check in** po 15 do 300 sekundach.

W poniedziałek o północy UTC zwycięski program zwiększa nagrodę z 50 do 100 punktów lojalności za odpowiedni obowiązek na tydzień. **Free port** premiuje handel, **Guild halls** rzemiosło, a **Lamplighters** nocną straż. Remis lub brak głosów nie daje premii. Zapis świata zachowuje rejestr rady, punkty lojalności i obywatelstwo. Starsze zapisy bez danych lojalności zaczynają z pustym rejestrem punktów.

Służba mieszkańców zwiększa porcję uzupełnianego towaru o maksymalnie 10% za każdą kategorię. Efekt patrolu działa nocą. **Free port** dodaje 10 punktów procentowych. Dostawa z ogrodu mnoży całą porcję przez 1,5. Przy samej premii wolnego portu i dostawie oba okna pokażą więc +65%. Kupiec zaokrągla liczbę sztuk w górę i respektuje pojemność magazynu. Premia dotyczy wielkości dostawy towarów o ograniczonym zapasie. Ceny i odstępy między dostawami pozostają bez zmian.

## Rodzinne warsztaty i nauka u mistrza

Otwórz `[mentor` lub `[kin`, stojąc w pobliżu jednego z wymienionych kupców na Trammel. Możesz również wymieniać z rodziną listy w promieniu dziewięciu pól od punktów korespondencji. Ta druga droga działa także w starszych światach, w których brakuje któregoś NPC.

| Osoba | Punkt korespondencji | Motywacja |
|---|---|---|
| Owyn, majster z Yew | 643, 855 | Chce doprowadzić do portu zaginionych rybaków |
| Annette, jubilerka z Vesper | 2875, 700 | Broni oszczędności powierzonych jej przez pracowników portu |
| Lavinia, ciotka z Magincii | 3712, 2120 | Chce wyjaśnić rozbieżności w rodzinnych księgach |

1. Wybierz na nauczyciela Owyna lub Annette. Możesz zrezygnować do chwili wykonania pierwszej pracy.
2. Wykonaj pracę przy mistrzu albo jego punkcie korespondencji. Owyn wymaga kół zębatych z `[craft 36001`, Annette pryzmatu z `[craft 36007`. Nauka wymaga udanego rzemiosła, a gotowy wyrób pozostaje Twój.
3. Wróć do `[mentor`, przeczytaj powierzoną tajemnicę i odwiedź drugie z rodzeństwa. Jeżeli podzielisz się tajemnicą, zyskasz zaufanie drugiej strony kosztem części zaufania mistrza. Jeżeli dochowasz dyskrecji, pojednanie będzie wymagało referencji od rady jednego z tych trzech miast, wachty Vesper, tablicy zleceń lub pełnego rejestru archeologicznego.
4. Przedstaw sprawę Lavinii. Pojednanie daje dostęp do rodzinnych pieczęci w obu warsztatach. Upublicznienie rachunków zapewnia unikalną pieczęć miejską w drugim warsztacie. Pierwszy mistrz odmawia wtedy certyfikacji. Przed podjęciem ostatecznej decyzji gump prosi o potwierdzenie.
5. Z odpowiednim wyrobem własnego autorstwa na głównym poziomie plecaka odwiedź uprawniony warsztat. Sprawdź numer seryjny przed wybraniem **Seal**. Pieczęć trwale zmienia kolor oraz nazwę. Pochodzenie, autor i receptura pozostają zachowane.

**Journal** pamięta osiem ostatnich prywatnych wpisów postaci. `[rumors` pokazuje wyłącznie 16 ostatnich publicznych rozstrzygnięć z datą i imieniem gracza. Zaufanie, treść rozmów i nazwy kont nie trafiają do publicznego rejestru.

## Wyprawy graczy i zlecenia gildii

Polecenia `[commission`, `[questboard` i `[guildorders` prowadzą do tej samej tablicy.

- Autor wybiera **New route**, wpisuje wskazówkę i oznacza swoją obecną pozycję przyciskiem **Mark here**. Po podróży może wrócić przez `[commission draft`. Szkic przechowuje do czterech punktów. Punkty na jednej mapie muszą leżeć w odległości co najmniej jedenastu pól.
- Przed finansowaniem podaj tytuł, kwotę od 1 do 60 000 monet i opcjonalną dostawę. **Delivery** przełącza między wyprawą bez dostawy i sześcioma recepturami majstra, w tym pryzmatem latarni. Przyciski **Fund public order** i **Fund guild order** od razu pobierają złoto z plecaka.
- Jedno konto może finansować jedno otwarte zlecenie. Tablica obsługuje maksymalnie 256 zleceń. Zamknięte zlecenia gildii są widoczne wyłącznie dla autora i aktualnych członków jego gildii. Serwer ponownie sprawdza członkostwo podczas każdego etapu.
- **Pierwsza osoba, która ukończy trasę, otrzymuje całą nagrodę.** Wykonawca przyjmuje trasę i potwierdza kolejne punkty w promieniu pięciu pól na właściwej mapie i z różnicą wysokości do 16. Inna postać tego samego konta nie może odebrać własnego zlecenia.
- Jeśli zlecono dostawę, wykonaj przedmiot po publikacji zamówienia. Umieść pojedynczy egzemplarz na głównym poziomie plecaka. Odśwież ostatni punkt i sprawdź numer seryjny. **Deliver and finish** przekazuje ten egzemplarz do plecaka autora, o ile pozwala jego udźwig. Zablokowane i chronione przedmioty pozostają u gracza.
- **Collect gold** wypłaca do 60 000 monet naraz. Niewykonane zamówienia po 24 godzinach wracają na saldo autora. Autor może wcześniej anulować zlecenie, dopóki nikt go nie przyjął. Przed usunięciem postaci trzeba rozliczyć otwarte zamówienia i odebrać saldo.
- `[commission journal` pokazuje 32 ostatnie odkrycia i umożliwia jednokrotną ocenę najnowszej wyprawy. `[commission roll` pokazuje do 32 rozstrzygniętych wypraw publicznych.

Autor sam wybiera lokalizacje. Serwer potwierdza obecność autora w oznaczanym miejscu, ale nie gwarantuje każdemu graczowi dostępu do prywatnego terenu. W aktualnej wersji nie ma automatycznego współdzielenia nagrody ani importu grafów z edytora aktywności.

## Archeologia i rodzinna księga

`[relics` lub `[archaeology` otwiera rejestr trzech stanowisk na Trammel. Udaj się do Vesper, opactwa Empath Abbey i Magincii w dowolnej kolejności. Odśwież rejestr w promieniu dziesięciu pól i odczytaj symbol na podstawie inskrypcji.

Po udokumentowaniu wszystkich stanowisk wybierz **Choose the keeper**. Postać może zachować jedyny egzemplarz księgi lub przekazać go innej postaci tego samego konta. Wybór jest jednorazowy. Księga zawiera notatki z podróży, nazwiska, liczbę znaków służby i ukończonych wypraw. Autor i odbiorca poznają nasiona `heritage`. Przekazanie dotyczy tej rodzinnej księgi oraz nasion.

## Ogrody, zaopatrzenie i hodowla

- `[garden rent` dzierżawi pole pod stopami. Limit wynosi 12 pól na postać i 4096 na świat. Nieużywane działki wygasają po siedmiu dniach. Puste albo zwiędłe pole zwolnisz przez `[garden release`.
- `[garden list` pokazuje uprawy i położenie działek. `[garden seed sapling` wspiera również zadanie Treefellow Wood. Dostępne są jeszcze pszenica, marchew, dynia, cebula, bawełna, len i odblokowywana archeologią odmiana marchwi.
- Od szóstej do dwunastej godziny `[garden cross east` zapyla rosnącą uprawę pyłkiem innej własnej rośliny z sąsiedniego pola. Dozwolone kierunki to `north`, `south`, `east`, `west`. Plon wzrasta o dwie sztuki. Odmiana rodzinna daje dodatkową sztukę.
- Uprawy dojrzewają po 12 godzinach i bez wody usychają po 24. `[garden water` uzupełnia połowę zbiornika. Po 36 godzinach każda uprawa więdnie. `[garden status` podaje szczegóły. Czas przestoju jest uwzględniony.
- Wybierz jedno przeznaczenie uprawy. `[garden harvest` przenosi plon do plecaka. `[garden supply` wspiera lokalnych kupców przez dwie godziny, zwiększając o 50% porcję przy uzupełnianiu wyczerpanych zapasów. Dostawy obejmują obszary w promieniu 135 pól od centrów Vesper, Magincii, Britain, Yew, Trinsic, Minoc i Moonglow na Trammel. W Vesper darowizna zwiększa również zaopatrzenie o dziesięć punktów, maksymalnie do 100%.
- `[garden breed horse` zużywa dojrzałą pszenicę lub marchew i wymaga dwóch własnych nakarmionych zwierząt tego samego gatunku w odległości dwóch pól oraz wolnych miejsc na towarzyszy. Dostępne gatunki to `horse`, `llama`, `cow`, `sheep`, `goat`, `pig` i `chicken`. Rodzice i młode odpoczywają dobę. Potomstwo dziedziczy wygląd jednego rodzica i ograniczone średnie cechy obojga.
- `[pet pedigree` pokazuje rodowód. `[pet feed` zużywa faktyczne jedzenie z plecaka dla każdego głodnego zwierzęcia w zasięgu.

## Weryfikacja

Test `sqlite-persistence.test.js` odczytuje na dysku saldo, złoto i zlecenia po każdej z trzech operacji przy limicie jednej zmiany w zwykłej porcji zapisu. Sprawdza w ten sposób wspólny zapis transakcji przy kolejce innych zmian. Wyłączenie serwera przed zapisem może cofnąć całą ostatnią operację.

```powershell
pnpm --filter @uo/server exec vitest run test/coastal-legacy.test.js test/commission-board.test.js test/vesper-watch.test.js test/vendor-transactions.test.js test/vendor-ai.test.js test/crafting-catalog-audit.test.js test/chain-objectives-live.test.js test/pet-ownership.test.js test/pet-stable.test.js test/stable-expiration.test.js test/persistence.test.js --maxWorkers=1
pnpm --filter @uo/server exec vitest run test/sqlite-persistence.test.js test/account-character-storage.test.js test/script-api-boundaries.test.js test/harbour-families.test.js --maxWorkers=1
pnpm --filter @uo/server exec vitest run test/port-news.test.js test/civic-council.test.js test/city-loyalty.test.js --maxWorkers=1
```
