# Klasyczna rozgrywka NodeUO – audyt z 14 grudnia 2026

**Wynik w zakresie tej kontroli** — 161 testów przeszło w 24 plikach. Badanie obejmowało wybrane ścieżki integracji, testowe światy w pamięci, lokalny katalog `templates/ServUO` i dane dostarczone z repozytorium. Nie uruchamiano pełnego zestawu Vitest, nie zapisywano świata graczy i nie modyfikowano pakietów UO ani grafik.

Największe ryzyko w bieżącym katalogu dotyczyło transakcji i zadań. Nieudana operacja mogła zużyć manę lub usunąć towar, numer tłumaczenia nagrody mógł stać się ilością przedmiotów, a po przeniesieniu celu na inną mapę nadal dało się dokończyć leczenie. Osobno sprawdzono, które definicje w ogóle mogą zostać wykorzystane przez właściwy kod serwera.

## Co pokazały narzędzia

| Kontrola | Wynik i znaczenie |
| --- | --- |
| `node tools/audit/servuo-server-audit.mjs` | 6144 pliki C# w drzewie ServUO. W trakcie kontroli skaner wskazał 203 dopasowania wyrażeń takich jak TODO. Liczba zmienia się wraz z drzewem roboczym i obejmuje komentarze. |
| `node tools/audit/servuo-class-map.mjs --summary` | 11 710 rekordów, w tym 11 277 MATCHED, 431 INFRA_MATCHED i 2 IGNORED. Ta mapa znajduje odwołania do klas i obsługi wspólnej. Nie dowodzi zgodności działania. |
| `node tools/audit/createworld-integrity.mjs` | 107 951 dekoracji, 834 szyldy, 1374 teleporty, 6788 grup XML, 889 grup zaklasyfikowanych jako handel, 24 917 odwołań. Walidacja danych zakończona bez błędu. |
| Katalogi źródłowe | 514 wpisów `items.json`, 5839 mapowań `item-types.json`, 833 potwory, 57 NPC, 85 katalogów vendorów. W 1006 pozycjach kupna nie znaleziono brakującej ceny, grafiki ani stanu. Jest też 1018 pozycji skupu. Zestawienie dotyczy danych źródłowych przed rejestracją skryptów. |
| Rejestracja zaklęć i receptur | Testy sprawdziły 155 unikalnych zaklęć w 10 szkołach oraz 412 unikalnych receptur z 11 modułów. Sprawdzają strukturę, identyfikatory, wymagania i obecność wykonania. Nie rzucano w grze każdego zaklęcia i nie produkowano każdej receptury. |

## Zmiany i porównania

| Obszar | Poprawka oraz punkt odniesienia |
| --- | --- |
| Leczenie | `apps/scripts/src/skills/bandage.js` sprawdza właściciela bandaża po wybraniu celu, mapę, zasięg dwóch pól, aktualną postać i stan leczonego. Kontrole odległości i obecności są ponawiane przy rozstrzygnięciu czasowym. Zdrowy cel bez dolegliwości nie zużywa bandaża. Porównano z `Scripts/Items/Resource/Bandage.cs`. |
| Zaklęcia | W `apps/server/src/systems/spells/reagents.js` wyszukiwanie składników rozpoczyna się w plecaku na warstwie 21. Przejście po podpojemnikach zlicza także wielokrotne wymaganie tego samego składnika. Zużycie rozpoczyna się dopiero po znalezieniu całości. Wyposażenie, bank i przedmiot trzymany kursorem nie pokrywają kosztów. Nieudana próba ze zwoju nie zwraca wcześniej niepobranej many. Porównano z `Scripts/Spells/Base/Spell.cs`. |
| Rzemiosło | `systems/crafting/index.js` korzysta z indeksu dzieci postaci. Brak rezerwacji i nieudane utworzenie wyrobu nie odbierają many ani ładunku narzędzia. Prawidłowo rozliczona nieudana próba zachowuje koszt części materiałów, many i użycia narzędzia. Ścieżka polecenia `craft` wymaga plecaka. Porównano z `Scripts/Services/Craft/Core/CraftItem.cs`. |
| NPC i przedmioty | `npcs/vendors/vendor.js` wiąże tę samą obsługę handlu przy utworzeniu i odtworzeniu NPC. Skorygowano m.in. zwykłe bandaże, pióra skryby, puste zwoje, zamienione identyfikatory pajęczego jedwabiu i popiołu siarkowego oraz przypisania mikstur. Mikstury leczenia używają właściwych zakresów 6–8, 13–16, 20–25 i przerw 3/8/10 s. Sprawdzono lokalne `Scripts/VendorInfo`, `BaseVendor.cs` i klasy mikstur. |
| Ekonomia | Zamówienie może kupić najwyżej pozostałą liczbę sztuk. Odrzucenie zakupu nie kasuje zniżki. Błąd tworzenia kolejnej sztuki cofa wcześniejsze przedmioty. Przy skupie wypłata w stosach do 60 000 monet poprzedza zdjęcie towaru. Odrzucane są m.in. rzeczy przypisane do konta oraz pojemniki z zawartością. Testy obejmują cenę z oferty i błąd tworzenia drugiego stosu. |
| Zadania | `quests.js`, `quests/_gather.js` i polecenia dziennika ponownie przeliczają zawartość plecaka i podpojemników. Odebrane materiały odpowiadają wymaganej liczbie. Zmiana zawartości przed rozliczeniem może obniżyć postęp. Chroniony przedmiot zadania wymaga dokładnego typu i znacznika zadania. W ML dotyczy to prostych importowanych celów złożonych wyłącznie z `ObtainObjective`. |
| Nagrody | `quests/_reward.js` rozdziela ilość i numer tekstu. Z 102 wpisów nagród 55 miało w `qty` numer cliloc. Np. argument 1072706 przy `LargeTreasureBag` oznacza etykietę jednej nagrody. Wzorcem jest przeciążenie `BaseReward(Type, object name)` w `Scripts/Services/MondainsLegacyQuests/BaseReward.cs`. Zwykłe `SmallTrinketBag`, `TrinketBag`, `TreasureBag` i `LargeTreasureBag` są pojemnikami z 1, 2, 3 i 4 przedmiotami według `Scripts/Items/Containers/RewardBag.cs`. Korzystają z lokalnych szablonów i losowania właściwości. Test przerwania po pierwszym przedmiocie potwierdza usunięcie niepełnej torby i zachowanie próbek do ponownego odbioru. |
| Historia i interfejs zadań | Przy ponowieniu zadania ML powstaje nowy przebieg. Stara odpowiedź z okna nie może go rozliczyć. Porzucenie zadania nie usuwa już odebranej nagrody z historii. Złoto w świecie z plecakiem jest fizyczne. Klasyczny dziennik podaje właściwe polecenia, a uzgodniony klient rozszerzony może pobrać wiersze poleceniem `quest list-gump`. Zachowano działanie `quest x y` dla strzałki. |
| Domy | Sprawdzono `maxCustomFloors` względem `Scripts/Multis/HouseFoundation.cs`. Limit wynosi 3 kondygnacje albo 4, gdy co najmniej jeden wymiar osiąga 14 pól. Testy obejmują właściciela, cofanie, odtworzenie i nieudaną podmianę projektu. W tej części nie wymagało to zmiany kodu domów. |

## Co wczytuje się do świata

Próba w pustym `World` z rejestrami potworów i NPC, skryptami katalogu ServUO i vendorów oraz 126 książkami dała 1144 rodzaje potworów, 466 NPC i 106 typów sklepów. W drugim etapie wykorzystano też rzeczywiste klasy `Spawner`, API gry i rejestr skryptów przedmiotów. Wczytywanie przeprowadzono przez `applyXmlSpawners` z `apps/scripts/src/commands/admin/xmlload.js`. Pomiar nie obejmował uruchomienia AI każdego stwora ani przejścia po wszystkich mapach.

| Pomiar | Grupy mobilne | Skrzynie | Grupy innych przedmiotów | Inne przedmioty | Pominięte grupy |
| --- | ---: | ---: | ---: | ---: | ---: |
| Przed zmianami | 6205 | 670 | 0 | 0 | 32 |
| Po podłączeniu źródeł, lnu i ksiąg | 6205 | 670 | 13 | 98 | 19 |
| Po dodaniu obiektów interaktywnych | 6205 | 670 | 25 | 133 | 7 |
| Po wdrożeniu zagród, Cytadeli, Underworld i Twisted Weald | 6205 | 670 | 32 | 156 | 0 |
| Z dodatkowymi przedmiotami grup mieszanych | 6205 | 670 | 32 | 197 | 0 |
| Powtórne wczytanie, nowe wpisy | 0 | 0 | 0 | 0 | 0 |

W 584 grupach występuje co najmniej jeden poziom skrzyni. 33 z nich zawierają też inne wpisy i są ujęte w grupach mobilnych. Kilka poziomów w jednej grupie może utworzyć kilka skrzyń. Obecnie 6205 + 551 + 32 = 6788 grup. Wśród grup mobilnych są dwie zawierające razem 41 dodatkowych wystąpień przedmiotów.

- Obsługiwane źródła to m.in. `TribalBerry`, `SosariaSap`, `AriellesBauble`, `SamplesOfCorruptedWater`, `MinotaurArtifact`, `FlintsLogbook`, `FarmableFlax`, `BookOfCircles` i `ShrineMantra`. Książki wymagają zarejestrowanych stron. Len odrasta i wydaje włókna o grafice 0x1A9C zgodnie z `Scripts/Items/Functional/FarmableFlax.cs`.
- W `apps/scripts/src/items/scripts/world/xml-objects.js` róża Trinsic daje pierwszy płatek po minucie, kolejny co cztery godziny, maksymalnie dziesięć. Płatek daje pięć punktów siły na pięć minut bez kumulacji. Po restarcie premia wygasa. Przyrost płatków zależy od czasu również poza grą.
- `PrismaticCrystal` wydaje pojedynczy bursztyn do plecaka. Porzucony bursztyn rozpada się przy najbliższej aktualizacji przedmiotu. `CrystalFieldTele` działa po wejściu na pole i z prawdopodobieństwem 50% przenosi gracza oraz pobliskie zwierzęta na tej samej mapie. Pole wygasa po minucie. Chwasty `CreepyWeeds` mają losowanie stworzeń i wideł Farmera Nasha, wygasają po dziesięciu minutach. Sprawdzane są odległość i mapa. Brakuje osobnego testu widoczności przez przeszkodę w tej interakcji.
- Posąg Kotl próbuje obudzić automata w promieniu pięciu pól. Aktualizacja co sekundę porównuje pozycje pobliskich graczy. Ruch pomiędzy próbkami może pozostać niezauważony. Żywy automat zajmuje miejsce posągu także po restarcie. Odradzanie rozpoczyna się dopiero po jego zniknięciu lub śmierci.
- Dziennik Denthe’a w plecaku uruchamia istniejące zadanie `last-words`. Ponowne użycie obok Verity w Britain przekazuje księgę. Polecenie `[mlquest turn last-words` wydaje pojedynczą torbę `LargeTreasureBag` z czterema przedmiotami. Test obejmuje odmowę z dala od bibliotekarki oraz ponowienie odbioru.
- Wspólny zegar kontroluje miejsca przedmiotów co pięć sekund. Terminy oczekiwania są zapisywane w `worldMeta.xmlItemDeadlines`. Dla podniesienia wykrytego po raz pierwszy podczas zapisu stosowany jest minimalny czas XML. Pozycja przeniesiona do plecaka pozostaje własnością gracza przy usuwaniu źródła. Test wykonał zapis i odczyt bazy SQLite w tymczasowym katalogu oraz odtworzenia migawki JSON.
- **Wszystkie grupy obsłużone.** [Wyniki trzeciego etapu](quest-world-2026-12-14.md) opisują powiązane zadania, zmiany mapy i pozostawioną bez wykonania dyrektywę `SET`.

Dodatkowa selekcja dla drugiego etapu XML dała **36 zaliczonych testów w pięciu plikach**. Część pokrywa się z pierwszym przebiegiem.

```powershell
pnpm --filter @uo/server exec vitest run test/createworld-spawners.test.js test/xml-spawner.test.js --maxWorkers=1 test/item-script-tick-cache.test.js test/quest-reward-lifecycle.test.js test/mlquests.test.js
```

## Ograniczenia i następne kontrole

1. `quests-extracted.json` zawiera 154 klasy. Osobny katalog `quest-chains.json` obejmuje 85 łańcuchów i 231 etapów. `pnpm run audit:quest-chains` nie zgłasza brakujących typów celów walki ani zablokowanych łańcuchów. W grze sprawdzono mechaniki na wybranych etapach. Pozostaje sprawdzenie pełnej ścieżki pozostałych zadań.
2. Dla standardowych toreb przyjęto lokalne pule wyposażenia. Nie odtworzono pełnych rozkładów rzadkości i wariantów talizmanów ServUO. Dla Chivalry zachowano regułę projektu z `faza-ha-hd.test.js`, która rozlicza dziesięcinę zamiast dodatkowej many przy tych czarach. Lokalny `Scripts/Spells/Chivalry/PaladinSpell.cs` różni się pod tym względem.
3. Dostępność pól na konkretnej instalacji map i zachowanie zmodyfikowanych regionów wymagają oddzielnej próby. Starsze zapisy bez terminów odrodzenia nie zawierają informacji o czasie oczekiwania sprzed aktualizacji.
4. Osobno należy sprawdzić dłuższą rozgrywkę z dwoma graczami na testowej kopii konkretnego świata i zgodność jego indywidualnych skryptów. Te wyniki nie potwierdzają działania całego świata, wszystkich spotkań i wszystkich kombinacji klienta oraz emulatora.

## Powtórzenie testów

Z głównego katalogu repozytorium w PowerShell można uruchomić tę samą selekcję. Dodatkowo sprawdzono ESLint dla objętych zmianami plików oraz `git diff --check`.

```powershell
pnpm --filter @uo/server exec vitest run test/bandage.test.js test/skill-command-ids.test.js test/spell-reagents.test.js test/spell-target-kinds.test.js `
  test/spell-catalog-integrity.test.js test/crafting-transaction.test.js test/crafting-catalog-audit.test.js test/craft-workbench.test.js `
  test/mlquests.test.js test/quest-conversation.test.js test/quest-visit.test.js test/quest-reward-lifecycle.test.js `
  test/escortables.test.js test/classic-command-views.test.js test/quest-chains-completion.test.js test/gameplay-effects-audit.test.js `
  test/vendor-ai.test.js test/vendor-transactions.test.js test/consumable-hotpaths.test.js test/economy-lifecycle-audit.test.js `
  test/scripts-data-integrity.test.js test/house-customization.test.js test/createworld-spawners.test.js test/xml-spawner.test.js --maxWorkers=4
```
