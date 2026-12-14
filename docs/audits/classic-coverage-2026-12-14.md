# Klasyczne systemy serwera i ich pokrycie

14 grudnia 2026

Przegląd dotyczy mechanik rozgrywki poza osobnymi pracami nad protokołem, czatem, księgami, sprzedawcami, zadaniami, magią, rzemiosłem i XML. Wykorzystano lokalne źródła ServUO i testy NodeUO. Nie uruchamiano równoległego świata ServUO. Rozbieżność reguł może oznaczać wybór balansu serwera.

## Naprawione i odtworzone w testach

- **Nauka przy 720 punktach.** `skill-gain.js` obniżał inną umiejętność jeszcze przed losowaniem zysku. Próba z wynikiem 0,999 zwracała brak zysku, a umiejętność oznaczona do obniżenia spadała ze 100 do 99. Teraz zamiana następuje dopiero po udanym rzucie. Przejście z 99,8 do 100 przy sumie 720 kosztuje 0,2 punktu. Przy 99,5 i sumie 719,8 kosztuje 0,3. Bez uprawnionego źródła wolno wykorzystać tylko wolne miejsce. Zablokowane i obniżane umiejętności nie rosną. Testy w `skill-gain.test.js`.
- **Karma.** W `notoriety.js` warunek dla −1250 przesłaniał tytuły od −5000 i −10000. Zmieniono kolejność dopasowania, zachowując progi NodeUO. Sprawdzono także blokadę karmy i pojedyncze powiadomienie przy przekroczeniu progu.
- **Zaproszenia do drużyny.** `party.js` sprawdzał czas wyłącznie przy kolejnym zaproszeniu. Spóźniona odpowiedź mogła usunąć gracza z aktualnej drużyny. Teraz po 60 sekundach odpowiedź jest odrzucana przed zmianą członkostwa. Zaproszenia w dawnym formacie bez daty pozostają obsługiwane. Obie ostatnie poprawki sprawdza `classic-reputation-party.test.js`.

## Mapa porównania

Ścieżki kodu NodeUO są względem `apps/server/src/`, a oznaczenie **skrypty** odnosi się do `apps/scripts/src/`. Nazwy testów odpowiadają plikom `apps/server/test/<nazwa>.test.js`. Źródła ServUO są względem `templates/ServUO/`.

| Obszar i dowód w NodeUO | Punkt odniesienia ServUO | Wynik i ograniczenie |
|---|---|---|
| Umiejętności · `skill-gain.js` · `skill-gain`, `skill-wire`, `skill-use-lifecycle` | `Scripts/Misc/SkillCheck.cs` 440–446, `Server/Skills.cs` 322 | NodeUO zwykle dodaje 1 punkt, a ServUO operuje na dziesiątych częściach. Zgodność przesyłania wartości nie dowodzi identycznej krzywej nauki. |
| Reputacja, morderstwa · `notoriety.js` · `classic-reputation-party`, `factions` | `Scripts/Misc/Titles.cs` 13–14 i 69–70, `Scripts/Mobiles/PlayerMobile.cs` 5153–5169 | NodeUO ma limity ±10 000 karmy i 10 000 sławy oraz jeden licznik z okresem 8 h. ServUO ma limity 32 000 i dwa okresy 8 i 40 h zależne od czasu gry. |
| Drużyny · `party.js`, `systems/party-finder.js` · `party-accept-cleanup`, `party-finder`, `mobile-removal-membership` | `Scripts/Services/Party/Party.cs` 237–269 i `DeclineTimer.cs` 12 | Zmianę drużyny i usunięcie członka potwierdzono. ServUO odrzuca zaproszenie automatycznie po 30 s. NodeUO sprawdza 60 s podczas operacji. |
| Gildie i PvP · `guild.js`, `systems/pvp/` · `guild-roster-compat`, `pvp-arena`, `factions` | `Scripts/Misc/Guild.cs` 29–92 i `Scripts/Misc/Notoriety.cs` 107–116 | Sprawdzono listę, członkostwo, barwy frakcji i dobieranie uczestników areny. W rejestrze gildii i `viewerNotoriety` nie ma odpowiednika pełnego modelu sojuszy, wojen i uprawnień rang. |
| Cnoty · `systems/rewards/virtues.js`, skrypty `commands/combat/honor.js` · `virtues`, `honor-virtue` | `Scripts/Services/Virtues/Honor.cs` 227–276 | Test potwierdza mnożnik 1,20 dla wybranego celu. ServUO osobno śledzi przebieg starcia i premię Perfection. |
| Śmierć i ubezpieczenie · `corpse.js`, `systems/economy/insurance.js` · `corpse-ghost`, `resurrect-broadcast`, `faza-ef-fh` | `Scripts/Items/Corpses/Corpse.cs`, `Scripts/Mobiles/PlayerMobile.cs` 2641–2664 | Potwierdzono ducha, wskrzeszenie i rozliczenia przedmiotów noszonych. NodeUO skaluje opłatę liczbą zgonów w godzinie. ServUO uwzględnia m.in. właściwości, wartość i region. |
| Bandaże i trucizny · skrypty `skills/bandage.js`, `poison.js` · `bandage`, `poison-system`, `poison-cure` | `Scripts/Items/Resource/Bandage.cs` 187–205, 276–296 i `Scripts/Misc/Poison.cs` | Sprawdzono pobranie materiału, opóźnienie i leczenie zatrucia. Nie porównano wszystkich szans leczenia przy przerwaniu zabiegu i różnych poziomach zatrucia. |
| Zwierzęta · `systems/pets/pet-stable.js`, skrypty `commands/economy/stable.js` · `pet-stable`, `stable-expiration`, `pet-ownership`, `pet-training`, `classic-recovery` | `Scripts/Mobiles/NPCs/AnimalTrainer.cs` 146–181 | Komenda używa progów 160/200/240 i premii gracza. Brakuje w jej wzorze oddzielnych premii SA i ToL. Komenda i wylogowanie zapisują teraz wspólną listę `stabled`, a `_stable` pozostaje zgodnym wstecz odwołaniem do tych samych wpisów. |
| Ruch i regiony · `world/movement.js`, `regions.js` · `movement-resolve`, `regions`, `region-onenter` | `Scripts/Services/Pathing/Movement.cs` 366–544 i `Server/Region.cs` | Testy obejmują kroki, mapy i nakładanie regionów. Przy braku terenu i powierzchni NodeUO dopuszcza krok na bieżącym Z. Nie jest to dowód kompletności map. |
| Domy · `systems/housing/houses.js` · `house-transfer`, `house-demolition`, `house-persistence-recovery`, `custom-house-packets` | `Scripts/Multis/BaseHouse.cs` 244 i 1974 | Sprawdzono zmianę właściciela, cofanie rozbiórki i odczyt kopii. Nadal warto porównać pełną sekwencję rozkładu domu i uprawnienia do zabezpieczonych pojemników. |
| Łodzie · `systems/boats.js` · `boats` | `Scripts/Multis/Boats/BaseBoat.cs` 1004–1009 | Testy potwierdzają ustawienie kadłubów i ruch wyposażenia oraz pasażerów. Pełny zestaw warunków dokowania ServUO wymaga osobnego porównania. |
| Wymiana · `net/handlers.js`, `world/character-inventory.js` · `trade-acl`, `trade-drop`, `classic-recovery` | `Server/SecureTrade.cs` | Zweryfikowano uprawnienia, rozłączenie po pierwszym potwierdzeniu, przywracanie otwartej oferty po zapisie i przeniesienie przedmiotów po obu potwierdzeniach. |

## Odtwarzanie świata i kont

Testy w `apps/server/test/classic-recovery.test.js` używają katalogów tymczasowych, bazy SQLite i ponownego wczytania stanu do nowych instancji `World` i `AccountDB`. Korzystają z prawdziwych komend, powiązań kont z postaciami oraz obsługi pakietów. Gniazda i planista AI są zastąpione obiektami testowymi.

- **Stajnia.** Przyrostowy zapis gubił wpis po ręcznym oddaniu zwierzęcia, a automatyczny depozyt przy rozłączeniu trafiał do pola pomijanego przy zapisie. Po ujednoliceniu listy i zgłaszaniu zmian właściciela wykonano dwa cykle odtworzenia. Potwierdzono przypisanie do właściciela, odbiór na jego bieżącej mapie, koszt dwóch miejsc, wpis w indeksie zwierząt, więź, lojalność, wyszkolenie i faktyczne premie do odporności, pancerza lub szybkości ataku. Postać ze zwierzęciem w stajni pozostaje chroniona przed usunięciem.
- **Opłaty i ładunek.** Niedobór złota przestał uszczuplać stosy monet. Sprawdzono wolne miejsca, wygaśnięcie wybranego wpisu i odbiór grupowy. Zwierzę niosące przedmioty pozostaje w świecie. Zapobiega to usunięciu jego wyposażenia i zawartości plecaka przy wylogowaniu właściciela.
- **Wymiana.** Dwa konta oferują torbę z zawartością i stos 42 monet. Zwykłe zamknięcie po pierwszym potwierdzeniu zwracało przedmioty prawidłowo. Pełny i przyrostowy zapis otwartej oferty utrwalały jednak tymczasowe identyfikatory kontenerów. Po odtworzeniu torba i monety trafiały na ziemię. Teraz zapis odwołuje się do plecaków właścicieli, zachowując działającą sesję w pamięci. Osobno potwierdzono zamianę właścicieli po drugim potwierdzeniu oraz brak duplikatów po odczycie bazy.

Kontrole obejmują odtworzenie ukończonego zapisu. Nie symulowano awarii procesu w trakcie zapisu, obciążenia wieloma sesjami ani fizycznego restartu hosta. Zmiany nie odtwarzają wpisów utraconych w starych zapisach, w których brakuje danych o właścicielu.

## Pozostałe kontrole

1. Po zamianie punktów `net/handlers.js` w `awardSkill` wysyła osobne standardowe pakiety `0x3A/0xDF` dla obniżonej i rosnącej umiejętności, w tej kolejności. Test w `classic-reputation-party.test.js` dekoduje oba pakiety funkcją klienta `decodeSkills` i potwierdza ich wartości, limity oraz blokady. Do osobnego sprawdzenia pozostaje widok otwartego okna w kliencie zewnętrznym.
2. Decyzję o zmianie czasu zaproszeń, cen ubezpieczeń i progów reputacji podjąć osobno. Są to reguły świata wpływające na istniejące postacie.

## Weryfikacja

Pierwszy przebieg Vitest objął **258 testów w 32 plikach**. Po poprawkach odtwarzania przeszły **124 testy w 13 plikach**, w tym 10 nowych przypadków. Zestawy częściowo się pokrywają. ESLint zmienionych źródeł i testów oraz `git diff --check` zakończyły się poprawnie. Polecenia PowerShell uruchamia się z katalogu głównego projektu.

```powershell
$names = @(
  'classic-reputation-party', 'party-accept-cleanup', 'party-finder', 'mobile-removal-membership',
  'pvp-arena', 'guild-roster-compat', 'virtues', 'honor-virtue',
  'corpse-ghost', 'resurrect-broadcast', 'poison-cure', 'bandage',
  'pet-stable', 'movement-resolve', 'trade-acl', 'house-transfer',
  'boats', 'regions', 'skill-gain', 'factions',
  'stable-expiration', 'faza-ef-fh', 'pet-ownership', 'pet-training',
  'trade-drop', 'region-onenter', 'custom-house-packets', 'house-persistence-recovery',
  'house-demolition', 'poison-system', 'skill-wire', 'skill-use-lifecycle'
)
$files = $names | ForEach-Object { "test/$_.test.js" }
pnpm --filter @uo/server exec vitest run --maxWorkers=1 @files

$recovery = @(
  'classic-recovery', 'pet-stable', 'stable-expiration', 'pet-ownership', 'pet-training',
  'trade-acl', 'trade-display', 'trade-drop', 'netstate-close', 'account-character-storage',
  'script-api-boundaries', 'persistence', 'sqlite-persistence'
)
$files = $recovery | ForEach-Object { "test/$_.test.js" }
pnpm --filter @uo/server exec vitest run --maxWorkers=1 @files
```
