# Haochi, przeciwnicy zadań i zawartość XML

14 grudnia 2026 · [Główny raport](classic-server-2026-12-14.md)

Kontrola objęła trzy braki z [poprzedniego przeglądu](classic-followup-2026-12-14.md). Wyniki pochodzą z lokalnych map, testowych światów oraz baz SQLite w katalogach tymczasowych. Nie uruchamiano poleceń zmieniających świat graczy.

## Uruchomienie na własnym świecie

Nowy świat dostaje tę zawartość podczas `[createworld`. Na istniejącym świecie po załadowaniu nowej wersji serwera administrator może użyć **`[questlandmarks apply`**. Polecenie dodaje brakujące obiekty i NPC, odświeża widok oraz zleca zapis, jeśli coś dodano. Obejmuje także ołtarz Exodusa z poprzedniego etapu. Można ograniczyć działanie do jednego zestawu.

| Polecenie w grze | Zakres |
| --- | --- |
| `[questlandmarks apply haochi` | Trzech NPC na Tokuno |
| `[questlandmarks apply dungeons` | Wejścia, wyjścia i skrzynie w Underworld oraz ołtarz i przejścia Cytadeli |
| `[questlandmarks apply weald` | Ołtarz i wyjście z Twisted Weald |
| `[questlandmarks apply exodus` | Ołtarz na Ilshenar |

W próbie z odtworzonym światem dodano trzy postacie i trzynaście obiektów. Druga próba po kolejnym odczycie nie utworzyła kopii. Oddzielny test odtworzył pojedynczy usunięty ołtarz. Grupy XML i kontrolery przeciwników przywracają się przy uruchomieniu utworzonego świata. Własne modyfikacje terenu i skryptów mogą zmienić dostępność pól.

## Siedem prób Haochiego

Zacznij od `[chain start haochis-trials`. Po każdym etapie wybierz odbiór nagrody w `[chain list`. Bieżące wskazówki pokazuje `[chain status haochis-trials`.

1. Rozmawiaj z mistrzem przy świątyni Makoto na Tokuno (718, 1163), aby rozegrać trzy pojedynki.
2. Przygotuj pióro i pusty zwój. Wykonaj kaligrafię poleceniem `[craft 22250`.
3. Użyj `[meditate`. Liczą się łącznie dwie godziny aktywnej medytacji. Ruch, walka i wylogowanie przerywają naliczanie. Można je wznowić.
4. Odwiedź Daimyo Tao w Zento (737, 1255). Doprowadź pielgrzyma do bramy Makoto (802, 1204) w ciągu 30 minut. Poczekaj na niego przed wyborem Isamu-Jima.
5. Pokonaj Oni.
6. Pokonaj Yamandona.
7. Udaj się do cesarza w Zento (733, 1255).

Próba siedmiu etapów obejmowała rzeczywistą recepturę, 7200 sekund zegara symulowanego, 76 kroków na mapie Tokuno, przejście przez bramę z eskortą oraz rozliczenie pokonań i nagród. Użyto serwerowego mechanizmu śmierci, bez odgrywania każdej walki w kliencie.

## Pozostałe źródła przeciwników

Mistrz przywołuje rywala pojedynku. Dla pozostałych 29 typów dziennik podaje obszar i środek grupy odrodzenia. Miejsce pojawienia się zależy od wolnego terenu. Próba 148 pokonań przeszła w 21 łańcuchach. Weryfikowano ich etapy walki. Charybdis pojawia się na linii brzegowej pod Vesper ze względu na lądową AI.

| Przeciwnik | Zadanie | Mapa | Środek grupy |
| --- | --- | --- | --- |
| `restless-corpse` | `dark-tides` | Malas | 2186, 1236 |
| `stitched-monstrosity` | `mad-scientist` | Ter Mur | 853, 3612 |
| `ethereal-warrior` | `the-summoning` | Ilshenar | 2160, 1220 |
| `lizard-hatchling` | `terrible-hatchlings` | Trammel | 1772, 2918 |
| `pirate-spectre` | `exploring-the-deep` | Trammel | 3066, 744 |
| `charybdis` | `exploring-the-deep` | Trammel | 3236, 705 |
| `phantasm` | `khaldun-nightmare` | Felucca | 5491, 1370 |
| `bedlam-inmate` | `bedlam-corruption` | Malas | 99, 1651 |
| `warden-of-bedlam` | `bedlam-corruption` | Malas | 116, 1675 |
| `royal-wraith` | `tomb-of-kings` | Ter Mur | 35, 159 |
| `boura-king` | `tomb-of-kings` | Ter Mur | 35, 99 |
| `experimental-construct` | `underworld-experimental-room` | Ter Mur | 1145, 995 |
| `maze-warden` | `underworld-maze-of-death` | Ter Mur | 1173, 860 |
| `navrey-spiderling` | `underworld-navreys-lair` | Ter Mur | 1053, 864 |
| `marauder-scout` | `marauders` | Ter Mur | 981, 3466 |
| `marauder` | `marauders` | Ter Mur | 1006, 3448 |
| `marauder-warlord` | `marauders` | Ter Mur | 1028, 3415 |
| `corrupted-creature` | `blighted-grove` | Trammel | 6489, 897 |
| `wandering-shade` | `ghost-of-covetous` | Trammel | 5418, 1876 |
| `corrupted-root` | `aemaeth` | Trammel | 810, 864 |
| `vernix-the-defiler` | `vernix` | Trammel | 921, 712 |
| `ratman-chief` | `ratmen-sanctuary` | Trammel | 6170, 91 |
| `arena-dummy` | `doughty-warriors` | Trammel | 2944, 3405 |
| `eodon-tribesman` | `myrmidex-alliance` | Ter Mur | 321, 1874 |
| `eodon-warlord` | `myrmidex-alliance` | Ter Mur | 362, 1848 |
| `rogue` | `flint-the-quartermaster` | Trammel | 2696, 738 |
| `renowned-forest-creature` | `righting-wrong-renowned` | Trammel | 747, 765 |
| `renowned-mountain-creature` | `righting-wrong-renowned` | Trammel | 980, 810 |
| `renowned-dungeon-dweller` | `righting-wrong-renowned` | Trammel | 5425, 1992 |

## Siedem grup XML

- **Trzy grupy Kurak.** Na Ter Mur w rejonie 309–448, 1873–1938 pojawia się osiem zagród. Użyj drzwi, przyjmij zadanie i rozwiąż zamek na planszy 4 × 4. Prowadź uwolnione tygrysiątko do obozu (354, 1894). Liczy się żywy młody przy obozie z opiekunem. Po pięciu powrotach nagrodę wydaje `[mlquest turn pride-of-the-ambush`.
- **Cytadela.** Migocząca skrzynia na Tokuno w okolicy 1344, 769 pozwala przyjąć zadania Sarakki i wejść na Malas. Dla `black-order-badges` zbierz po pięć odznak trzech sekt. W `evidence` zdobądź klucze trzech przywódców, użyj ołtarza przy 106, 1884, pokonaj Travesty i zdobądź rozkazy Minax. Odbierz nagrodę przez `[mlquest turn` z identyfikatorem zadania.
- **Underworld.** Zabierz osobisty klucz na Ter Mur przy 1109, 1150. Wejście znajduje się przy 1097, 1175. W ciągu 30 minut rozwiąż kolejno zachodni i wschodni labirynt oraz kod północnej skrzyni. Sukces daje Experimental Gem. Zastosowano plansze w standardowych oknach UO i serwerowy formularz kodu. W źródłowym XML pole Y wskazuje 2150, lecz CentreY i położenie księgi wskazują 1150. Ekstraktor koryguje tylko ten jeden punkt.
- **Dwie grupy Twisted Weald.** Zbierz Blighted Cotton i Thorny Briar, a pozostałe cztery składniki zdobądź od Gnaw, Irk, Lady Lissith i Lady Sabrix. Ołtarz na Ilshenar (2170, 1255) otwiera spotkanie z Dread Hornem. W NodeUO drużyna korzysta ze wspólnej rezerwacji na 90 minut, każdy uczestnik potwierdza wejście osobno. Po pokonaniu bossa obowiązuje 15 minut przerwy.

Plansza labiryntu ma osobny wpis edytora gumpów `server:xml-encounters:maze`. Test obejmuje standardowy pakiet 0xB0, lokalną zmianę wyglądu i powrót do domyślnej wersji z zachowaniem identyfikatora protokołu.

## Weryfikacja

| Kontrola | Wynik |
| --- | --- |
| Katalog zadań | 85 łańcuchów, 231 etapów, 95 rodzajów nagród. Zero zablokowanych łańcuchów i nierozpoznanych celów walki. |
| XML na sześciu mapach | 6205 grup postaci + 551 wyłącznie ze skrzyniami + 32 przedmiotowe = 6788. Wśród grup postaci 33 zawierają też skrzynie. |
| Obiekty | 670 skrzyń, 156 miejsc przedmiotów i 41 w dwóch grupach mieszanych, 80 części ogrodzeń i 8 tygrysiątek. Drugi import dodał zero obiektów. |
| Postacie | 24 212 odwołań XML, 781 kombinacji typu i sposobu tworzenia. Wszystkie przeszły próbę wywołania fabryki. |
| Testy serwera | 228 testów w 38 plikach. Kontrolowany start załadował 399 skryptów bez błędów i zakończył się zapisem SQLite. |
| Katalog i protokół | 680 plików skryptów, 3326 wpisów API, 65 miejsc wysyłania gumpów. Kontrola 80 typów pakietów przeszła w obu wariantach długości. |

W grupach mieszanych działają bawełna i zwój Nether Bolt. Odrzucony cel i anulowanie wyboru nie zużywają zwoju. Importer świadomie pomija jedną dyrektywę `SET,0x400029C7/DoRespawn/True`, ponieważ jej numer seryjny odnosi się do obiektu z innego świata. Grupa z Farmer Nash jest aktywna.

Próby nie obejmują całej fabuły wszystkich 85 łańcuchów ani sesji z niezależnym klientem ClassicUO. Nie przeprowadzano wielogodzinnego testu obciążenia.

### Polecenia odtwarzające kontrole

```powershell
pnpm run audit:quest-chains
pnpm run audit:xml-live
node tools/audit/createworld-integrity.mjs
node tools/audit/protocol-differential.mjs
node tools/audit/server-gump-catalog.mjs
node tools/audit/scripting-reference.mjs --check
node tools/audit/script-studio-catalog.mjs
node tools/audit/server-startup-smoke.mjs
pnpm --filter @uo/server exec vitest run --maxWorkers=2 test/quest-landmark-upgrade.test.js test/quest-encounters.test.js test/haochi-trials.test.js test/kurak-enclosure.test.js `
  test/citadel-xml.test.js test/underworld-room.test.js test/twisted-weald.test.js test/gameplay-catalog-audit.test.js `
  test/gameplay-effects-audit.test.js test/mage-ai.test.js test/peerless-bosses.test.js test/quest-reward-catalog.test.js `
  test/quest-reward-lifecycle.test.js test/chain-objectives-live.test.js test/quest-chains-completion.test.js test/createworld-spawners.test.js `
  test/xml-spawner.test.js test/world-population-audit.test.js test/command-gump-catalog.test.js test/gump-definition-runtime.test.js `
  test/gump-security.test.js test/gump-packed.test.js test/mlquests.test.js test/spawner.test.js `
  test/script-api-boundaries.test.js test/script-api-runtime.test.js test/crafting-catalog-audit.test.js test/crafting-transaction.test.js `
  test/trap-altar-effects.test.js test/item-script-tick-cache.test.js test/exodus-encounter.test.js test/monster-registry-normalization.test.js `
  test/humility-chain.test.js test/xml-mixed-items.test.js test/magic-scroll-casting.test.js test/inscription-catalog.test.js `
  test/spell-target-kinds.test.js test/spellweaving.test.js
```
