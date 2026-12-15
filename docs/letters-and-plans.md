# Korespondencja i warsztat architekta

## Listy i ilustracje

Kup pusty zwój u skryby. Polecenie `[letter write` prosi o wskazanie zwoju w plecaku. Powstaje dwustronicowy brudnopis, który autor może otworzyć dwuklikiem. Po zapisaniu tekstu zamknij okno i wybierz sposób podpisania. Podpisanie jest trwałe.

| Polecenie | Działanie |
|---|---|
| `[letter sign` | Podpisuje tekst i udostępnia obie strony każdemu, kto nosi dokument. |
| `[letter seal` | Po wskazaniu listu wybierz innego gracza w promieniu trzech pól. Tekst otrzymają tylko autor i adresat. |
| `[letter secret` | Pierwsza strona jest jawna. Pozostałe osoby widzą na drugiej stronie informację o niewidzialnym atramencie. |
| `[letter inspect` | Wskazany podpisany list lub plan ujawnia postać, numer seryjny autora, tryb i datę podpisania. |

Przekaż dokument przez wymianę przedmiotów. Podpis potwierdza postać według danych serwera. Dostęp do treści kontroluje serwer gry. Listy znajdują się w zapisie świata i administratorzy mają do nich dostęp.

W kliencie webowym **Reader & notes** otwiera dużą czcionkę, ilustracje, zakładkę i osobne notatki dla każdej strony. Notatki i zakładka pozostają w pamięci lokalnej przeglądarki dla bieżącego połączenia, postaci oraz dokumentu. **Inscribe plate** dodaje tekstową wskazówkę, np. `[Plate: Academy]`. Webowy czytnik rozpoznaje pięć ilustracji z repozytorium i nie pobiera plików pod adresami podanymi w książkach.

**Send edits** przesyła zmiany w standardowych pakietach 0x66 oraz 0xD4 lub 0x93. Dozwolone jest osiem linii po 79 znaków na stronę. Tytuł może zajmować do 60 bajtów UTF-8, a autor do 30. Serwer zachowuje nazwę postaci dla listów. Zwykłe książki dopuszczają własny podpis. Na innych emulatorach obowiązują ich reguły edycji.

## Wspólny projekt domu

Właściciel rozpoczyna edycję i wchodzi do domu. Współwłaściciel staje wewnątrz na polu, na którym chce zaproponować element. Oboje otwierają `[house review`. Warsztat NodeUO ma też przycisk **Review**.

1. Wybierz piętro. Na rzucie ściany są oznaczone znakiem #, drzwi literą D, schody S, dach R, portal T, podłoga kropką. X wskazuje Twoje położenie. Widok obejmuje do 20 × 20 pól od północno-zachodniej krawędzi.
2. Współwłaściciel wybiera już używaną podłogę, ścianę lub detal i klika **Suggest copy**. Po przemieszczeniu odśwież widok. Każdy współwłaściciel może zgłosić jedną propozycję. Limit wynosi trzy propozycje na piętro.
3. Właściciel odświeża widok i zatwierdza wybraną propozycję. Trafia ona do szkicu i można ją cofnąć. Zmiana wersji projektu unieważnia poprzednie propozycje. Zatwierdzanie wymaga obecności obu uprawnionych osób.
4. Sprawdź projekt i opublikuj go w zwykłym trybie. Współwłaściciele nie mogą samodzielnie zatwierdzić ani opublikować szkicu.

## Stół architekta

W warsztacie NodeUO otwórz **Architect**. Zaznacz prostokąt przeciągnięciem myszy lub klawiszami strzałek z Shift. **Plan**, **Isometric** i **All floors** zmieniają rzut tego samego szkicu. Suwak **Light study** pozwala obejrzeć schemat o różnych porach. Oznaczenia odizolowanych pól są szacunkowe i dotyczą pojedynczej kondygnacji.

1. Wybierz piętro i narzędzie, np. **Room**. Dobierz ściany, podłogę, drzwi i opcjonalnie dach na następnej kondygnacji. Dostępne elementy pochodzą z katalogu serwera.
2. Przy kopiowaniu i przenoszeniu możesz obrócić zaznaczenie, odbić je, zmienić piętro docelowe i przesunąć całość. Zajęte warstwy są chronione, dopóki nie zaznaczysz **Replace occupied layers**.
3. **Preview** oblicza wynik na serwerze bez zapisywania go. Sprawdź podsumowanie, a potem wybierz **Apply to draft**. Całą operację cofniesz jednym krokiem. Zmieniony w międzyczasie szkic wymaga ponownego wczytania. Publikacja następuje w głównym warsztacie.
4. **Export draft** zapisuje lokalny plan JSON. Import przyjmuje do 2048 elementów z pozycjami względnymi. Serwer sprawdza każdą pozycję, typ i wysokość według własnego katalogu. Do handlu w grze służy **Sign plan**, który korzysta z zapisanego szablonu i pustego zwoju.

**Include roof on storey above** przenosi i kopiuje również fragment dachu nad pokojem. **Light study** uwzględnia do 512 zamocowanych dekoracji i lamp oraz zaplanowane zmiany ich wyglądu dla właściciela. Światło rozchodzi się po sąsiednich polach, do ściany lub drzwi. Jest to podgląd poglądowy. Wyposażenie nie trafia do pliku JSON ani na podpisany plan.

### Studio i wnętrza

Właściciel może włączyć **Studio → Share** na czas sesji. Współwłaściciel wewnątrz domu otwiera klasyczny gump `[architect studio`. Wpisuje np. `[architect studio room 1` i wskazuje dwa rogi pokoju. Działa też `wall`, `floor` i `roof`. Właściciel dostaje powiadomienie, wybiera **Reload → Studio → Review**, przegląda propozycję i może ją włączyć do własnego szkicu. Limit wynosi osiem propozycji po jednej na współwłaściciela. Zmiana wersji projektu albo wyłączenie udostępniania czyści propozycje.

Po zakończeniu projektowania domu właściciel może wpisać `[architect furnish` i wskazać zamocowaną dekorację. Przyciski kierunkowe przesuwają ją o jedno pole na tym samym poziomie. Zmiany od razu widać w świecie. Do zamknięcia gumpa możesz cofnąć do 20 ruchów, o ile miejsce jest wolne. Przed przesuwaniem eksponatów, czujników i końców przejścia wstrzymaj odpowiednie reguły. Pojemniki, aktywne obiekty ze skryptami i elementy budynku pozostają poza tym trybem.

## Wymiana projektów

1. Właściciel wybiera **Save design** i nazywa szablon, np. `Atrium`.
2. Wewnątrz własnego domu wpisuje `[letter plan Atrium` i wskazuje pusty zwój w plecaku. Powstaje podpisana kopia zawierająca do 2048 elementów. Współrzędne są względne. Lista gości, mechanizmy, wyposażenie i położenie domu pozostają prywatne.
3. Nabywca planu staje we własnym domu, wpisuje `[letter study Moje atrium` i wskazuje plan. Nazwa musi być wolna. W domu może być do 20 szablonów. Plan pozostaje w plecaku, więc można go przekazać kolejnym osobom.
4. W warsztacie wybiera **Check design**, odszukuje szablon i wybiera **Place design**. Zwykłe zasady kolizji i walidacji nadal obowiązują.

## Zawód architekta i handel instalacjami

`[architect` otwiera giełdę planów i mechanizmów o stałej cenie w zwykłym kliencie UO. **Browse the exchange** w warsztacie NodeUO prowadzi do tego samego okna. Wybierz ofertę, obejrzyj piętra planu lub elementy instalacji i potwierdź zakup przyciskiem z ceną. Przy większych projektach rzut jest uproszczony do 16 × 16 komórek.

| Polecenie | Działanie |
|---|---|
| `[architect view` | Pokazuje podpisany projekt lub instalację z plecaka. |
| `[architect sell 500` | Wystawia wskazany dokument za 500 sztuk złota. Przed wyborem przedmiotu serwer podaje opłatę aukcyjną. |
| `[architect kit 1 3` | W domu autora kopiuje reguły 1 i 3 na jeden pusty zwój. Możesz wybrać od jednej do czterech aktywnych reguł bez prób i pieczęci, razem do 12 różnych obiektów. |
| `[architect install Otwórz się` | W domu nabywcy prosi o dokument i wskazanie odpowiednich miejscowych przedmiotów. Nowa fraza jest potrzebna tylko przy czujniku mowy. |
| `[auction reclaim` | Odbiera zaległe należności lub dokumenty z domu aukcyjnego. |

Podpisana instalacja przechowuje nazwy i formy reguł, harmonogram, kolory oraz wzajemne powiązania. Pomija współrzędne, oryginalne numery obiektów, teksty powitalne, hasła, melodie, zdjęcia, listy gości i odpowiedzi. Nabywca tworzy własne wspomnienia. Początkowa melodia to CEG. Reguły rozpoczynają z dostępem dla właścicieli, zasłony ukrywają dom przed pozostałymi. W Kodeksie można to zmienić. Potwierdzenie zużywa dokument dopiero po poprawnym sprawdzeniu całej instalacji. Zmiana księgi resetuje postępy prób.

Giełda przyznaje tytuły za bezpośrednią sprzedaż własnych projektów różnym postaciom. Pierwszy klient daje tytuł **Draughtsman**, trzeci **Architect**, dziesiąty **Master architect**. Kolejne zakupy tej samej postaci i odsprzedaż cudzych projektów nie zwiększają liczby klientów.
