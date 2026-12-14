# Klasyczny protokół UO na serwerze i w kliencie webowym

Stan z 14 grudnia 2026 r. Audyt obejmuje standardowe ramki binarne, logowanie i wybrane interakcje. Testy korzystają z lokalnych szablonów, świata w pamięci, tymczasowych kont i lokalnych połączeń zwrotnych. Nie uruchamiano produkcyjnego świata ani zewnętrznego emulatora.

## Zakres porównania

Wzorcami są `templates/ServUO/Server/Network/PacketHandlers.cs`, `Packets.cs`, `Server/Mobile.cs`, `Server/Main.cs` oraz `templates/ClassicUO/src/ClassicUO.Client/Network/OutgoingPackets.cs`, `PacketHandlers.cs` i `PacketsTable.cs`. Dodatkowo sprawdzono rejestracje związane z książkami, komunikacją, danymi sprzętowymi oraz domami w katalogu `templates/ServUO/Scripts`.

| Obszar | Wynik | Co sprawdzono |
|---|---|---|
| Rejestracje główne ServUO | 70/70 | Aktywne kody klient → serwer po usunięciu komentarzy. `Register6017(08)` zastępuje starszą długość. |
| Wybrane rejestracje skryptów ServUO | 10/10 | `66 71 93 B3 B5 D4 D9 DA F0 FA`. Lista plików źródłowych jest jawna w narzędziu. |
| Odbiór ramek | 80/80 w obu trybach | Długość, flaga `ingame`, początek uciętej ramki, łączny strumień i granice kolejnych pakietów. `08` ma 14 lub 15 bajtów. |
| Dyspozytor serwera | 80/80 | Każdy kod ma funkcję w `buildHandlers()`. **12 z nich wywołuje wyłącznie `handleNoOp`**. Pozostałe funkcje też mogą obsługiwać tylko część zachowania. |
| Podkomendy `BF` rdzenia | 20/20 rozpoznawanych kodów | Ręczne porównanie gałęzi `05 06 07 09 0A 0B 0C 0E 0F 10 13 15 1A 1C 24 2C 2D 2E 30 32`. Działanie sprawdzono tylko dla wybranych operacji poniżej. |
| Podkomendy `D7` rdzenia | 3/3 rozpoznawane | `19 28 32`. Dodatkowe polecenia edycji domu pochodzą z `Scripts/Multis/HouseFoundation.cs`. |

Wyniki odnoszą się do wskazanych źródeł. Nie obejmują dowolnych dodatków innych shardów. Pakiet administracyjny ServUO `F1` pozostaje poza protokołem gry. Narzędzie porównawcze pomija teraz zakomentowane rejestracje, sprawdza rzeczywisty dyspozytor razem z funkcjami strzałkowymi i zgłasza brakujące kody. Poprzedni wynik 71/71 zawierał zakomentowaną linię `FA` oraz pomijał brakujące wpisy. Sklep rejestruje `FA` we własnym skrypcie.

## Zachowania potwierdzone testami

| Ścieżka | Sprawdzone zachowanie |
|---|---|
| Logowanie natywne przez TCP | Lokalny test gniazdowy wysyła surowy seed lub `EF`, loguje przez `80`, wybiera serwer `A0`, odbiera `8C` i łączy się drugim gniazdem z `91`. Dekoduje Huffmanem `B9/A9` dla wariantów starego klienta, 6.0.14.2 i 7.0.99.0. |
| Sesja alternatywna | Podzielone `CF` używa tego samego uwierzytelnienia co `80`. Krótkie dane i inny indeks niż jedyny reklamowany serwer kończą się odrzuceniem. Przez rzeczywisty `NetState` przeprowadzono wybór postaci `5D`, wejście do świata i `D1 00 → D1 01` przed zamknięciem połączenia. |
| Cykl życia | `player:login` po inicjalizacji i `player:logout` przy odłączeniu właściciela mają dane `{ mobile, state }`. Powtórne zamknięcie nie wywołuje zdarzeń drugi raz. Spóźnione zamknięcie starej sesji nie odłącza nowej. Przedmiot trzymany na kursorze trafia do indeksu przestrzennego przy postaci. |
| Łącze | `C9/CA` zachowują numer sekwencyjny, zwracają czas serwera w milisekundach i pozostawiają kolejny ping `73` na granicy ramki. Web odczytuje te pakiety jako odpowiedzi pomiaru czasu. |
| Menu kontekstowe | Web wysyła `BF/13`, odbiera `BF/14` i wybiera przez `BF/15`. Serwer odróżnia starą parę webową `15/16` po długości. Drugi wybór, pozycja wyłączona, inny cel oraz utrata zasięgu nie uruchamiają akcji. |
| Komendy kodowane | Przy `D7/19` odczytano znacznik przed wartością Int32 i końcowy bajt. `D7/28` i `D7/32` otwierają przez skrypty `guildbook` i `questbook` okna `B0`. Sprawdzono identyfikatory obu okien oraz obecność nazwy gildii i tytułu zadania. |
| Sklep | Przycisk `FA` korzysta z komendy `store gump`. Zwykły klient dostaje stronicowany katalog `B0` i osobne potwierdzenie zakupu. Sprawdzono odrzucenie nieaktualnej ceny i powtórzonej odpowiedzi. |
| Menu klasyczne | `7C` obsługuje pytania i listy przedmiotów. Odpowiedź `7D` ma 13 bajtów. Wybór zaczyna się od jedynki, zero anuluje. Serwer przyjmuje odpowiedź jednokrotnie, dla właściwego połączenia, postaci i pary identyfikatorów. Decyduje indeks, a grafikę i kolor serwer ignoruje. Sprawdzono fragmentację, ponowienie, obcą sesję, zły identyfikator, błędny indeks, wygaśnięcie po 120 s i limit 16 oczekujących menu. Test interfejsu korzysta z kliknięć w `UIManager` ze skalą 1,25. |
| Porady | Komenda `[tips` przechodzi przez mowę `AD`, wybór tematu w `7C/7D` i zwój `A6`. Przyciski wysyłają `A7` z numerem porady i kierunkiem. Sprawdzono przejście w obie strony z zawijaniem, ignorowanie nieznanego numeru, zamknięcie i brak strzałek w ogłoszeniach. Układ odpowiada `ClassicUO TipWindow` i `Send_TipRequest`. Sam ServUO w lokalnym wzorcu odczytuje `A7` bez wysyłania treści. |
| Mahjong | Pakiety `DA` korzystają z identyfikatora stołu przed kodem operacji, zgodnie z `Scripts/Items/Containers/Mahjong/Packets.cs` i `MahjongPacketHandlers.cs`. Sprawdzono otwarcie i opuszczenie stołu, miejsca, kości, przekazanie punktów, zmianę rozdającego, reset wyników i publiczną rękę. Dobranie ostatniej płytki z muru i odrzucenie własnej używają `17`. Testy obejmują ukrycie wartości przed innymi graczami, powtórzony ruch, próbę zagrania za innego gracza, zasięg pięciu pól, rozłączenie i oddzielny test kliknięć w kliencie. |
| Zawartość domu publicznego | `FB` określa dla danego gracza widoczność wyposażenia z zewnątrz. Test potwierdza usunięcie krzesła przez `1D`, niedostępność w zapytaniu, zachowanie drzwi i przywrócenie wyposażenia po wejściu gracza lub ponownym włączeniu opcji. Ustawienie nie dotyczy domów prywatnych. |
| Nazwy, pomoc i profil | `98` obejmuje żądanie 7 B i odpowiedź 37 B. `B6` otrzymuje `B7` z tekstem UTF-16BE. W `B8` komenda poprzedza identyfikator, a odpowiedź zaczyna nagłówek bez dodatkowego zera. Edycja tylko własnego profilu, do 511 jednostek UTF-16. |
| Właściwości obiektów | `D6` i `BF/10` korzystają z tej samej kontroli widoczności. Zweryfikowano odrzucanie niepełnych identyfikatorów, pojedynczą odpowiedź na powtarzający się identyfikator, własny plecak, cudzy plecak i otwartą skrzynię. Testy osłon domu obejmują ukrycie prawdziwych właściwości pod iluzją. |
| Zasięg i położenie | `C8` potwierdza zasięg według domyślnych wartości ServUO 18–24 i zmienia widok nieruchomej postaci. Dla ruchu gracza sprawdzono wejście przez `78`, obrót przez `77` i wyjście przez `1D`. Pytania o postać ignorują inną mapę, warstwę świata, ukrycie, wierzchowca zajętego przez jeźdźca i postać offline. |
| Książki | `93` i `D4` odczytują nagłówki UTF-8. W `D4` drugi bajt flag wyznacza prawo edycji zgodnie z `BaseBook.BookHeader` i `ClassicUO.OpenBook`. `66` liczy 13 bajtów nagłówka pojedynczej strony oraz bajty UTF-8. Test obejmuje zmianę wyłącznie strony 2, pobranie jej przez `FFFF`, zachowanie kolejnego pingu, limity 8 wierszy po 79 znaków i odmowę zapisu tylko do odczytu. |
| Konferencje | Trzy sesje w pamięci, rzeczywiste funkcje webowe i serwerowy `NetState`. `B5` otwiera okno, `B2` przekazuje potwierdzenie i listę, `B3` używa czterech akcji ServUO `43/61/62/63`. Test obejmuje zmianę kanału, polskie znaki, wyciszenie, hasło, brak dostarczenia poza kanałem i usunięcie pustej konferencji tymczasowej. W webie okno czatu otwiera połączenie z konferencjami, a `/c tekst` wysyła wiadomość na aktywny kanał. |
| Formularz konferencji | Testy klienta sprawdzają tworzenie kanałów z hasłem i bez, wybór chronionego kanału, maskowanie i kasowanie hasła, brak przesłania hasła w zwykłej mowie oraz zmianę kanału dopiero po potwierdzeniu `B2`. Test serwera potwierdza pozostanie w poprzednim kanale po błędnym haśle. |
| Edycja domów | Osobny zestaw `house-customization-wire.test.js` sprawdza polecenia klasycznego projektu, położenie elementów, cofanie i synchronizację projektu. |

## Ograniczenia i kolejne testy

- Bez wykonania operacji pozostają `04 0A 14 47 48 58 61 79 7E 96` (narzędzia God Client), `D0` (plik konfiguracji, w ServUO pusta funkcja) i `D9` (dane sprzętowe). `D9` ma 268 B i jest celowo pomijany. Test sprawdza, czy fragmentacja `D9` i obecność krótkiego `DA` nie gubią kolejnego pakietu.
- Mahjong korzysta z dotychczasowej gry komendowej. Serwer przelicza położenia dla standardowego stołu, a klient prezentuje listę graczy, wyniki, kości, rękę i część odrzuconych płytek. Zaimplementowano podkomendy klienta `06 0A 0B 0D 0F 16` i dwa powyższe ruchy `17`. Pozostają swobodne układanie płytek, przesuwanie znaczników, widzowie, zmiana opcji i przebudowa muru przez `0C`. Nie sprawdzono interaktywnej sesji Mahjong na obcym emulatorze.
- `01 A4 BE E1` mają osobne funkcje bez pełnej logiki. Część komend `BF` kończy się samym odczytem lub pominięciem danych. `F0` obsługuje odpowiedź o drużynie, nie cały mechanizm rozszerzeń ServUO. Przy `D7` pozostaje sprawdzenie pełnej mechaniki akcji.
- Testy czatu obejmują cztery akcje lokalnego ServUO. Konferencje nie obejmują wiadomości prywatnych ani zdalnego zarządzania moderatorami. Klasyczny pakiet `B3` sam nie szyfruje hasła. Wersja ServUO w szablonach odczytuje parametr tylko do pierwszego zera UTF-16 w `ChatSystem.cs`, więc może pominąć hasło dopisane przez ClassicUO. Po wejściu na kanał klient ostrzega, jeśli serwer nie potwierdził żądanej ochrony.
- Mechanizm ograniczania obciążenia może czasowo zmniejszyć zasięg tła podczas ruchu. Nie sprawdzono każdej ścieżki rozgłaszania skutków akcji, ruchu NPC i efektów osobno przy 24 polach.
- Próby porównują kod wzorcowy i wektory bajtowe. Nie wykonano interaktywnego logowania oficjalnym klientem, pełnego przejścia ClassicUO → nasz serwer ani logowania weba do uruchomionego ServUO. Nie potwierdzono szyfrowanych sesji z dowolnym emulatorem, działania wszystkich skryptów ani pełnego stanu świata.

## Odtworzenie

Pierwszy przebieg obejmował 208/208 testów serwera w 17 plikach. Po rozszerzeniu obsługi przeprowadzono ukierunkowane testy `classic-wire.test.js` i `script-api-boundaries.test.js` (42/42), protokołu (34/34), klienta (10/10) i narzędzia różnicowego. Wcześniejszy przebieg przy równoległym obciążeniu przekroczył dwusekundowy limit oczekiwania na `1B` w teście WebSocket. Test przeszedł osobno i ponownie w zestawie serwera z jednym procesem roboczym, bez zmiany limitu.

W katalogu repozytorium można uruchomić poniższe polecenia. Narzędzie różnicowe czyta lokalne wzorce. Test logowania otwiera wyłącznie lokalny port tymczasowy.

```powershell
node tools/audit/protocol-differential.mjs
pnpm --filter @uo/server exec vitest run test/classic-wire.test.js test/login-wire-compatibility.test.js test/native-client-login.test.js test/house-ward-visibility.test.js test/resync.test.js test/skill-wire.test.js test/speech-movement-regressions.test.js test/house-customization-wire.test.js test/single-character-session.test.js test/multi-character-session.test.js test/spellbook-open.test.js test/world-layers.test.js test/classic-packet-compatibility.test.js test/tcp-adapter.test.js test/chat-channels.test.js test/book-write-acl.test.js test/login-flow.test.js --maxWorkers=1
pnpm --filter @uo/server exec vitest run test/classic-wire.test.js test/script-api-boundaries.test.js --maxWorkers=1
pnpm --filter @uo/protocol exec vitest run test/menus.test.js test/wave-d.test.js test/wave-e.test.js test/wave-g.test.js --maxWorkers=1
pnpm --filter @uo/client exec vitest run test/book-page-data.test.js test/chat-conferences.test.js test/classic-menu.test.js --maxWorkers=1
node apps/client/scripts/smoke-servuo-samples.mjs
node apps/client/scripts/smoke-net-handlers.mjs
node apps/client/scripts/smoke-incoming-coverage.mjs
node apps/client/scripts/smoke-speech-keywords.mjs
```
