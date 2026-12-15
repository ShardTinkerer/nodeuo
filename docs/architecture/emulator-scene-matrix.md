# Macierz zgodności sceny i gumpów

W `apps/client` uruchom `pnpm exec vitest run test/emulator-scene-matrix.test.js` i `node scripts/smoke-net-handlers.mjs`. Testy korzystają z lokalnych bajtów kontrolnych, obsługi pakietów klienta oraz adaptera `classicPacketForClient` po stronie serwera. Działają bez sieci, kont i plików graficznych.

| Deklarowana wersja | Obiekty świata | Wyposażenie w `0x78` |
| --- | --- | --- |
| 5.0.9.1 | `0x1A`, znacznik multi w grafice | Bit barwy |
| 7.0.8.0 | `0xF3`, 24 bajty SA | Bit barwy |
| 7.0.9.0 | `0xF3`, 26 bajtów High Seas | Bit barwy |
| 7.0.33.1 | `0xF3`, 26 bajtów | Każdy wpis ma pole barwy |
| 7.0.95.0 | `0xF3`, 26 bajtów | Każdy wpis ma pole barwy |

Klient webowy przedstawia się jako 7.0.95.0. Rozdzielanie strumienia oczekuje dla `0xF3` długości 26 bajtów. Wariant 24-bajtowy jest sprawdzany po stronie adaptera starego klienta i dekodera już wydzielonej ramki. Zakres kontroli obejmuje konkretne formaty pakietów. Zgodność całej sesji z dowolnym niestandardowym emulatorem wymaga osobnego sprawdzenia.

- Sprawdzamy odtworzenie i usunięcie obiektu, pakiet zbiorczy `0xF7`, odłożenie elementu ubioru i `0x1D` dotyczące gracza. Zwykłe odświeżenie sceny zachowuje postać. Przejście w ducha po `0xAF` może zastąpić jej instancję.
- Test gumpów obejmuje `0xB0`, `0xDD` z kompresją zlib, napisy UTF-16BE, formularz `0xB1` i zamknięcie `0xBF / 0x0004`. Obsługuje też wariant bez listy tekstów oraz pusty blok ServUO. Sprawdzamy, czy opóźniona dekompresja nie przywraca zamkniętego okna ani nie zasłania nowszej wersji. Polecenie `node scripts/smoke-atmosphere.mjs` dodatkowo sprawdza zamknięcie prawdziwego okna Silverglass w przeglądarce po wyeksportowaniu zasobów.
- Lokalnymi punktami odniesienia są `templates/ServUO/Server/Network/Packets.cs`, w szczególności `WorldItem`, `WorldItemSA`, `WorldItemHS`, `MobileIncoming` i `DisplayGumpPacked`, oraz `PacketHandlers.cs` i `PacketsTable.cs` w `templates/ClassicUO/src/ClassicUO.Client/Network`. Test zawiera własne przykładowe bajty i nie wymaga tych katalogów.
