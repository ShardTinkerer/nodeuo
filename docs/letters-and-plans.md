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

## Wymiana projektów

1. Właściciel wybiera **Save design** i nazywa szablon, np. `Atrium`.
2. Wewnątrz własnego domu wpisuje `[letter plan Atrium` i wskazuje pusty zwój w plecaku. Powstaje podpisana kopia zawierająca do 2048 elementów. Współrzędne są względne. Lista gości, mechanizmy, wyposażenie i położenie domu pozostają prywatne.
3. Nabywca planu staje we własnym domu, wpisuje `[letter study Moje atrium` i wskazuje plan. Nazwa musi być wolna. W domu może być do 20 szablonów. Plan pozostaje w plecaku, więc można go przekazać kolejnym osobom.
4. W warsztacie wybiera **Check design**, odszukuje szablon i wybiera **Place design**. Zwykłe zasady kolizji i walidacji nadal obowiązują.
