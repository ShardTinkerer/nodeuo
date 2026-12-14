# Drugi etap audytu klasycznego serwera UO

14 grudnia 2026 · [Główny raport i wcześniejsze wyniki](classic-server-2026-12-14.md)

**Aktualizacja.** [Wynik kolejnego etapu](quest-world-2026-12-14.md) obejmuje próby Haochiego, 30 celów i 7 grup XML. Liczby poniżej pokazują stan przed tymi zmianami.

## Co można sprawdzić w grze

| Wejście | Działanie |
| --- | --- |
| `[chain list` | Stronicowany dziennik w standardowym oknie 0xB0. Aktywne zadania są pierwsze. Przed przyjęciem widać cel, nagrodę i ewentualne ostrzeżenie o przeciwnikach spoza rejestru. Dostępny jest postęp oraz odbiór nagrody. |
| `[chain start cloak-of-humility` | Kup szatę żebraka u krawca, załóż ją, odbierz nagrodę etapu. Uzyskaj pięć jałmużn przez `[beg` i zalicz etap. Odwiedź sanktuarium Humility przy 4274, 3697. Płaszcz z nagrody można założyć. |
| `[chain start sacred-quest` | Próba ciała dopuszcza miejscowe Stygian Drakes obok Stygian Fiends. W próbie umysłu strażnik zleca zagadkę trzech kamieni. Kolejność sprawdza serwer. Po odebraniu nagrody porozmawiaj z nim ponownie. Finał wymaga pokonania Stygian Dragon. |
| `[chain start the-exodus-encounter` | Zdobądź sześć części od Exodus Minion lub Exodus Overseer, odbierz nagrodę za zebranie i użyj ołtarza na Ilshenar przy 764, 643. Udane przywołanie otwiera etap walki. Ołtarz jest elementem konfiguracji `[createworld`. |
| `[tips` | Porady z przyciskami przewijania. Standardowe menu korzysta z pakietów 0x7C i 0x7D. |
| Stół Mahjong | Dobieranie, odrzucanie własnych płytek, punkty i kości. Serwer pilnuje zajętych miejsc, odległości i prywatności ręki. Swobodne rozmieszczanie i widzowie pozostają do zrobienia. |

Kroki dotyczą świata z rozmieszczonymi obiektami. W trakcie kontroli nie uruchamiano `[createworld` na zapisie graczy. Tam, gdzie brakuje NPC, obsługa świata ma do dyspozycji m.in. `[spawnnamed trinity-keeper`, `[spawnnamed honest-beggar` i `[spawnnamed well-keeper`. Te polecenia modyfikują świat.

## Zadania i stan gracza

- W 18 z 19 wcześniej blokowanych łańcuchów podłączono brakujące akcje. Obejmują trening, oswajanie, sadzenie, zaklęcia, nasycanie przedmiotów, zagadki, darowizny oraz przekazanie wiadra. Serwer rozróżnia przedmioty użyte w danym etapie także po odczycie zapisu.
- Dwie postacie mogą wybrać różne strony Solenów. Liczą się robotnicy przeciwnej frakcji. Zmieniona nazwa przedmiotu z innym identyfikatorem nie wystarcza do zaliczenia zbiórki.
- Test wszystkich 95 rodzajów nagród używa rejestru szablonów i rzeczywistego plecaka. Monety trafiają do plecaka. Jeśli nie uda się wydać przedmiotów, wcześniej wydane elementy tej nagrody są wycofywane, a etap pozostaje do odbioru. Część pamiątek i żetonów jest kosmetyczna.
- [Zapis i odtwarzanie](classic-coverage-2026-12-14.md) obejmują szkolenie i więź zwierząt w stajni oraz zwrot przedmiotów z niedokończonych wymian do plecaków właścicieli po wczytaniu SQLite. Test dotyczy ukończonego zapisu. Nie odtworzy danych utraconych przed poprawką.
- [Importer XML](classic-gameplay-2026-12-14.md) obsługuje 25 grup przedmiotów, do 133 obiektów przy dostępnych polach. Zachowuje terminy odrodzenia. Siedem grup zależy od dalszych mechanik. Efekty kręgu, pułapek i ołtarzy dotyczą postaci. Sprawdzono m.in. zatrucie, krwawienie i wygasanie statusu.

## Wyniki krótkiej weryfikacji

| Kontrola | Wynik |
| --- | --- |
| Serwer, wybór 35 plików | 236 testów |
| Klient, 48 plików | 387 testów oraz poprawny build produkcyjny |
| Protokół, 17 plików | 121 testów |
| [Ramki UO](classic-wire-2026-12-14.md) | 80 typów w obu wariantach długości, 12 kodów bez aktywnej obsługi |
| Start z tymczasowym zapisem | 394 skrypty załadowane, 37 modułów bez głównego eksportu, zero błędów. Kontrolowane zamknięcie z zapisem SQLite. |
| [Script Studio](script-api-2026-12-14.md) | 671 plików, 1330 zależności między skryptami, 3324 wpisy API, 1718 przykładów, 64 z 64 miejsc wysyłania gumpów w katalogu |

Te 744 testy obejmują ponowne przebiegi wcześniejszych zestawów. Wyników z dwóch etapów nie należy dodawać.

## Ograniczenia z drugiego etapu przed kolejnymi poprawkami

`pnpm run audit:quest-chains` sprawdza 85 łańcuchów, 231 etapów i 95 tagów nagród. Filtr rodzajów celów przepuszcza 84 łańcuchy. W `haochis-trials` brakuje przede wszystkim mierzonej medytacji i eskorty z Zento do Isamu-Jima. Wymaga też potwierdzenia przeciwnika pojedynkowego, receptury kaligrafii i cesarza.

Kontrola wypisuje 30 rodzajów celów walki bez rozpoznanego wpisu w `monsters.json`. Każdy wiersz wskazuje identyfikator zadania i etap. Własne skrypty mogą dostarczyć takie spotkania. Testy nie potwierdzają dostępności wszystkich NPC, regionów ani przedmiotów na konkretnym świecie. Pozostały próby z niezależnym klientem ClassicUO i uruchomionym ServUO, dłuższa gra kilku osób i przerwanie procesu w trakcie zapisu.

## Powtórzenie kontroli

```powershell
pnpm run audit:quest-chains
node tools/audit/protocol-differential.mjs
node tools/audit/createworld-integrity.mjs
node tools/audit/server-gump-catalog.mjs
node tools/audit/scripting-reference.mjs --check
node tools/audit/script-studio-catalog.mjs
node tools/audit/server-startup-smoke.mjs
pnpm --filter @uo/protocol exec vitest run --maxWorkers=1
pnpm --filter @uo/client exec vitest run --maxWorkers=3
pnpm --filter @uo/client run build
pnpm --filter @uo/server exec vitest run --maxWorkers=2 test/chain-objectives-live.test.js test/classic-command-views.test.js test/classic-packet-compatibility.test.js test/classic-recovery.test.js `
  test/classic-reputation-party.test.js test/classic-wire.test.js test/createworld-spawners.test.js test/exodus-encounter.test.js `
  test/gameplay-catalog-audit.test.js test/gameplay-effects-audit.test.js test/humility-chain.test.js test/pet-stable.test.js `
  test/script-api-boundaries.test.js test/script-api-runtime.test.js test/spawner.test.js test/stable-expiration.test.js `
  test/trade-acl.test.js test/trade-display.test.js test/trade-drop.test.js test/trap-altar-effects.test.js `
  test/xml-spawner.test.js test/item-script-tick-cache.test.js test/quest-reward-lifecycle.test.js test/mlquests.test.js `
  test/quest-chains-completion.test.js test/shrines.test.js test/vendor-transactions.test.js test/paperdoll-equip.test.js `
  test/quest-conversation.test.js test/quest-visit.test.js test/escortables.test.js test/gump-security.test.js `
  test/gump-packed.test.js test/quest-reward-catalog.test.js test/peerless-bosses.test.js
```
