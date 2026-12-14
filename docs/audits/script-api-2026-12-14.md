# Audyt API skryptowego i przeładowania skryptów

14 grudnia 2026

## Wynik

W ośmiu zestawach przeszło 69 testów dotyczących API, rejestru zaklęć i obsługi skryptów w Studio. Testy zmian plików używały katalogów tymczasowych. Sprawdzenie właściwego drzewa skryptów polegało na odczycie źródeł i budowie grafu zależności. Nie uruchamiano produkcyjnego świata ani migracji danych.

Graf wykrył 680 modułów JavaScript i 1363 krawędzie. Eksplorator Studio pokazuje 1362 połączenia między skryptami. Graf używany przy przeładowaniu śledzi dodatkowo sam plik JSON definicji zaklęć. Wszystkie 155 ścieżek z `data/config/spells.json` prowadzi do właściwego modułu i do importującego go `spells/index.js`. Zmiana efektu uwzględnia m.in. skrypt rzucania zaklęć, inskrypcję i definicje zwojów. Zmiana `items/scripts/lights/torch.js` dochodzi przez manifest przedmiotów do `data.js`.

## Przeładowanie

| Problem | Zmiana | Sprawdzenie |
|---|---|---|
| Po odświeżeniu helpera kolejny import mógł wrócić do starszej wersji. | Każdy kandydat ma własne adresy modułów ESM. Niezmienione importy zachowują adresy ostatniej zatwierdzonej wersji i wspólny stan. | Podmiana helpera przez reeksport, następnie przeładowanie pojedynczego skryptu i pełne odświeżenie. |
| Tworzenie plików pomocniczych obok źródeł groziło nadpisaniem i usunięciem zależności bez rozszerzenia `.js`. | Tymczasowy mechanizm rozwiązywania importów w Node działa tylko podczas importu kandydata. Runtime nie zapisuje wariantów plików. | Przeładowanie katalogu JSON zachowuje jego zawartość. |
| Dynamiczne importy efektów nie tworzyły krawędzi w grafie. Błędy importu mogły wyłączyć zaklęcie po zapisie. | Graf zna katalog i moduły efektów. Podczas przeładowania błędy JSON, importu i brak `cast` zatrzymują podmianę. Usunięcie wpisu zwalnia definicję, o ile inny skrypt jej nie zastąpił. | Test kopii prawdziwego `spells/index.js` z jednym syntetycznym efektem, wadliwym efektem, błędnym JSON i wycofaniem wpisu. |
| Równoległe aktywacje i szybkie zapisy mogły pozostawić nieaktualne moduły. | Wspólna kolejka serializuje zmiany. Seria zapisów wielu plików jest jedną transakcją. Obserwator odróżnia ponowne powiadomienie o tym samym pliku od kolejnej edycji. | Jednoczesne wywołania, dwa zapisy w jednym oknie czasowym i zapis z jawną aktywacją Studio. |
| Błąd przy przywracaniu jednego modułu zatrzymywał przywracanie pozostałych. | Runtime zwalnia częściowe zasoby, przywraca pozostałe moduły i zgłasza niepełne wycofanie w `rolledBack`. | Test liczy subskrypcje po błędzie zarówno nowej, jak i poprzedniej wersji. |

Do zmian helperów, efektów i istniejących modułów z odbiorcami należy używać `await runtime.reloadAffected(rel)`. Wynik `skipped: true` oznacza brak aktywnych odbiorców. Nowy skrypt wejściowy z domyślną funkcją inicjalizującą aktywuje `await runtime.reloadOne(rel)`. Ścieżki w wynikach używają separatora `/` na wszystkich platformach.

`dryRunOne(rel)` importuje moduł i aktywnych odbiorców bez wywoływania ich inicjalizatorów. Dla używanej biblioteki bez domyślnego inicjalizatora zwraca `helper: true`, listę eksportów i `affected`. Import nadal wykonuje kod na najwyższym poziomie modułu. To mechanizm dla zaufanego kodu serwera. Operacje poza cyklem życia skryptu, takie jak bezpośrednie zapisy w danych świata, nie są automatycznie odwracane.

## API używane przez treść gry

- `api.lifecycle.cancelTimer(handle)` zwalnia własny timer i zwraca informację o powodzeniu. Zakończone timeouty, wywołania natychmiastowe i wcześniejsze odsubskrybowania przestają zajmować zasoby do końca życia skryptu.
- `api.lifecycle.event(name, fn)` korzysta z udostępnionej magistrali `api.events` z zachowaniem obsługi `world.events` oraz jawnie wskazanego źródła.
- `api.game.mobile.move` i `teleport` przyjmują również numer seryjny i żywą referencję. Odmowa operacji przez fasadę zatrzymuje ruch i wysyłkę powiadomień. Nieistniejący cel ma odległość `Infinity`.
- `api.game.item.move` oraz `setParent` normalizują rodzica do numeru seryjnego i odrzucają zapętlenie zawartości przed modyfikacją indeksów. Ponowne usunięcie nieistniejącej encji zwraca `false`.
- `api.items.invalidateProps` przyjmuje także przedmiot albo referencję. Liczniki rozsyłania pakietów pomijają brak metody wysyłki, wyjątki i jawną odmowę wysyłki.

## Katalog dla edytora

`tools/audit/scripting-reference.mjs` analizuje drzewa składniowe Acorn bez uruchamiania serwera ani treści użytkownika. Punktem wejścia jest rzeczywisty obiekt przekazany do `loadScripts` w `main.js`. Generator rozwiązuje importy, reeksporty, klasy, dziedziczenie, fabryki, fasady i przypisania w wybranych dostarczanych skryptach. Moduł `apps/server/src/admin/scripting-reference.js` wczytuje wygenerowany `apps/server/src/scripting-reference.json` raz na proces.

W chwili audytu indeks zawierał 3326 wpisów w 181 grupach. Obejmował 1838 funkcji, 43 generatory, 13 klas, 1018 właściwości, 379 przestrzeni nazw i 35 aliasów. Dla `api.game` dostępnych jest 127 wpisów podrzędnych. Katalog zawiera 1720 przykładów. Przykłady pokazują użycie metod i mogą zakładać obecność argumentów z kontekstu skryptu. Opisy pochodzą z komentarzy źródłowych, uzupełnień dla często używanych metod lub nazw poszczególnych operacji. Pozycje `kind: "alias"` wskazują właściwy wpis przez `aliasOf`.

Po zmianach w źródłach API należy odświeżyć indeks i porównać wynik z repozytorium.

```powershell
node tools/audit/scripting-reference.mjs
node tools/audit/scripting-reference.mjs --check
pnpm --filter @uo/server exec vitest run --maxWorkers=1 test/script-api-runtime.test.js test/scripts.test.js test/script-audit.test.js test/script-game-api.test.js test/script-api-boundaries.test.js test/query-api.test.js test/spell-catalog-integrity.test.js test/script-studio.test.js
```

Test porównuje katalog z rzeczywistymi metodami `api.game`, prototypami referencji i metodami cyklu życia. Sprawdza też wybrane przykłady fasad, komend, systemów, protokołu i bibliotek ładowanych przy starcie. Generator nie wylicza arbitralnych pól dodawanych przez prywatne skrypty ani wartości danych świata. Przy dodaniu nowego dostawcy API aktywowanego przez skrypt trzeba uzupełnić listę `providers`. Dowolne dynamiczne importy wykonywane później, np. dopiero w obsłudze zdarzenia, wymagają osobnego sprawdzenia zależności. Node utrzymuje zaimportowane wersje modułów ESM w pamięci procesu.

Przeszły również porównanie wygenerowanego indeksu, ESLint zmienionych źródeł i `git diff --check`. Ten zakres testów nie stanowi pełnego przejścia całej zawartości gry.
