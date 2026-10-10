# Jakość grafik, dzielenie atlasów i upscale

> Ten dokument opisuje analizę przed pełnym eksperymentem. Aktualne wdrożenie, eksport całej biblioteki oraz ocenę 4× / 16× opisuje [raport GFX v2](gfxv2-experiment-2026-10-02.md).

Stan: 2 października 2026. Analiza rzeczywistych manifestów, plików i kodu tego klienta. Dane można odtworzyć przez `node apps/client/scripts/audit-asset-quality.mjs`; wynik zapisuje się w `artifacts/asset-quality-2026-10-02.json`.

## Wniosek

Tak, można rozciąć atlasy na pojedyncze grafiki i dopiero je powiększać. To właściwa kolejność dla obróbki offline: wycięcie → upscale → kontrola krawędzi i warstw → ponowne pakowanie w atlasy HD. Rozcięcie nie odzyskuje jednak szczegółów i nie usuwa kosztu większej liczby pikseli. Luźne pliki powinny być materiałem roboczym; do gry warto dostarczać małe, ładowane na żądanie atlasy. Osobne obrazy sprawdzają się przy tłach rozmowy, wyjątkowych portretach i pojedynczych nadpisaniach.

Rekomendacja dla tego projektu: najpierw portrety visual novel i wybrane grafiki interfejsu; następnie próbka elementów świata w 2×. Pełne 4× dla wszystkich animacji ma bardzo duży koszt i wymaga zaprojektowania wariantów jakości, pamięci i streamingu. To analiza tego wariantu, nie wdrożony pakiet HD świata.

## Co faktycznie mamy

Obrazy nie są dziś ładowane osobno dla każdego itemu. `asset-manager.js` ładuje stronę atlasu PNG/KTX2, a wiele obiektów korzysta z wycięć tej samej tekstury. Animacje mają mały indeks i 25 shardów metadanych, po 64 numery body na zakres; pobierane są tylko potrzebne shardy i strony. Pliki mapy są dodatkowo strumieniowane zakresami bajtów. To różne rodzaje podziału danych, nie setki tysięcy osobnych żądań o PNG.

| Grupa | Używane strony | Wymiary strony | Grafiki / klatki | PNG, MiB | KTX2, MiB | Cała biblioteka RGBA, GiB |
|---|---:|---|---:|---:|---:|---:|
| Ziemia | 6 | 2048² | 4 244 | 4,05 | 2,57 | 0,094 |
| Statics / budynki / przedmioty | 135 | 2048² | 39 171 | 59,92 | 44,40 | 2,109 |
| Gumpy i paperdoll | 58 | 2048² | 5 482 | 55,34 | 44,44 | 0,906 |
| Tekstury terenu | 6 | 2048² | 4 116 | 21,97 | 14,97 | 0,094 |
| Animacje postaci i wyposażenia | 258 | 4096² | 860 580 | 1 138,65 | 1 083,89 | 16,125 |

Łącznie 463 strony, około 1,25 GiB PNG i 1,16 GiB KTX2. Liczby obejmują pliki wskazane przez aktualne manifesty, bez starych kopii animacji i osieroconych plików. Manifest ziemi podaje `pageCount: 8`, ale używa 6 stron — dwa indeksy są puste. Animacje zawierają 1 021 body oraz 4 392 puste miejsca w sekwencjach; przy eksporcie nie wolno przez przypadek usunąć tych pozycji i zmienić numeracji klatek.

Kolumna RGBA to matematyczna suma wszystkich stron bez mipmap, **nie aktualne zużycie VRAM**. Klient nie ładuje całej biblioteki naraz. KTX2 może pozostać skompresowane na GPU; PNG i WebP po dekodowaniu nie zachowują w pamięci rozmiaru pliku na dysku.

Paperdoll ludzkiego / elfiego ciała ma tylko **260 × 237 pikseli**, z przezroczystym miejscem wokół sylwetki. W dialogu jest wyświetlany wielokrotnie większy. To główne źródło mało szczegółowej twarzy i ubrania w rozmowie. Złożenie warstw w większym canvasie albo zmiana DPI nie stworzy nowych detali.

## Rozcinanie atlasów: co pomaga, a czego nie rozwiązuje

Osobna grafika pozwala dobrać metodę do materiału, zachować alpha i sprawdzić wynik. Model nie widzi przypadkowego sąsiedniego miecza, ściany czy innej klatki; nie miesza ich krawędzi. Można ponownie pakować tylko wybrane zasoby HD i odrzucić nieudane wyniki. Najlepiej brać oryginalne piksele dekodera MUL/UOP albo kanoniczne PNG, zanim dojdzie do stratnej kompresji KTX2.

Eksport powinien zachować sidecar z: rodzajem zasobu, ID, pierwotnym prostokątem atlasu, logicznymi `w/h`, skalą, numerami body/action/direction/frame oraz `cx/cy`. Zachowujemy także kolejność klatek, odbicia kierunków, ID wyposażenia i warstwy. Alpha-crop musi zapisać offset kadrowania, inaczej warstwy przestaną się pokrywać.

Wysyłanie 860 580 klatek jako osobnych plików do przeglądarki pogorszyłoby sytuację: więcej żądań, dekodowań, uploadów, obiektów tekstur i zmian tekstury w renderowaniu. HTTP/2 nie usuwa tych kosztów. Atlasy sprzyjają batchowaniu; konkretna liczba draw calli zależy także od kolejności, masek i hue. Dobre wyjście to luźne pliki robocze oraz ponownie spakowane strony 2048²/4096², grupowane według potrzebnych cykli animacji i rodzaju grafiki.

Mamy też miejsce na lepsze pakowanie: suma prostokątów statics zajmuje około **31,7%** powierzchni stron; ziemia 32,6%, gumpy 73,6%, animacje 64,0%, texmap 94,1%. To nie procent nieprzezroczystych pikseli. Dla statics czysto powierzchniowe minimum to około 43 strony zamiast 135, ale realny wynik będzie większy przez układ prostokątów, marginesy i grupowanie streamingu. To konkretna możliwość optymalizacji przed HD, wymagająca benchmarku; nie deklaracja gotowej redukcji.

## Koszt upscale

Skala dotyczy obu osi. 2× daje 4× więcej pikseli, a 4× daje 16×. Zwykłe rozcięcie atlasu tego nie zmienia.

| Strona | Oryginał | Upscale 2× | Upscale 4× |
|---|---:|---:|---:|
| Atlas 2048², RGBA8 | 16 MiB | 4096² / 64 MiB | 8192² / 256 MiB |
| Atlas animacji 4096², RGBA8 | 64 MiB | 8192² / 256 MiB | 16384² / 1 GiB |
| Cała biblioteka, RGBA8 | 19,33 GiB | 77,31 GiB | 309,25 GiB |

To wartości bez mipmap i tymczasowych buforów dekodowania. Komplet mipmap dodaje około 1/3 powierzchni. Rozmiar plików PNG/WebP/KTX2 nie musi rosnąć dokładnie w tym samym stosunku, ponieważ zależy od kompresji i nowych szczegółów. Spadek FPS także nie jest proporcjonalny: zależy od aktywnych zasobów, przepustowości, cache, GPU i liczby uploadów.

Obecne budżety atlasów to około 384 MiB dla low, 768 MiB balanced i 1036,8 MiB high. Zliczanie jest ostrożne: również KTX2 szacujemy jako `pixelWidth * pixelHeight * 4`. Strony używane przez żywe sprite'y są chronione przed wyrzuceniem, więc budżet nie stanowi bezwzględnego limitu pamięci. Większe tekstury mogą zwiększyć churn i przycięcia przy przechodzeniu między obszarami. Luźne customowe obrazy wymagają osobnego zliczania bajtów, ponieważ dziś nie uczestniczą w budżecie stron atlasu.

Nie należy tworzyć jednej strony 16384² i zakładać jej obsługi na każdym urządzeniu. Limit trzeba odczytać z `MAX_TEXTURE_SIZE`, a bibliotekę przepakować w mniejsze strony. Zachowanie KTX2 jest przydatne: format umożliwia dostarczanie tekstur w formatach obsługiwanych przez GPU, lecz dokładny koszt zależy od celu transkodowania. Nie rozwiązuje automatycznie problemu wielkości stron. [Khronos KTX](https://www.khronos.org/ktx/), [przewodnik deweloperski](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXDeveloperGuide.md).

## Jakość: dostępne podejścia

| Metoda | Efekt | Sens w tym kliencie |
|---|---|---|
| Nearest-neighbor | Większe kwadraty, bez dodatkowych informacji | Zachowanie klasycznego pixel artu; nie realizuje celu „mniej pikselowate” |
| Linear / bicubic / Lanczos | Wygładzenie / interpolacja, czasem rozmycie lub obwódki | Tani wariant porównawczy; nie odtworzy twarzy |
| xBRZ | Regułowe wygładzanie pixel artu | Kandydat do testu 2× dla statics i UI; faktury UO mogą stracić charakter |
| Real-ESRGAN lub podobny model | Nowe, przewidywane szczegóły | Kandydat dla portretów i wybranych grafik; wymaga kontroli alpha, hue i spójności klatek |
| Nowe ilustracje HD | Kontrola stylu i czytelności | Najlepszy efekt dla tła VN i autorskich postaci; zastąpienie dynamicznych strojów wymaga osobnych warstw |

Opcje xBRZ i modeli AI opisują ich źródła: [xbrzscale](https://github.com/atheros/xbrzscale), [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN). Wnioski o dopasowaniu do UO są oceną na podstawie naszej struktury zasobów; w tej zmianie nie uruchamialiśmy tych modeli na bibliotece świata. Nie ma jeszcze pomiaru jakości ani FPS pakietu HD.

Upscale AI nie odzyskuje pewnych oryginalnych detali: model je przewiduje. Przy niezależnej obróbce klatek włosy, twarz albo fałdy materiału mogą zmieniać wygląd między klatkami. Taki wynik trzeba ocenić jako animację, a nie tylko oglądając jeden PNG. Dla portretu VN warto najpierw złożyć i pokolorować kompletną postać, a dopiero potem obrabiać spójny portret. Przy dynamicznych zmianach wyposażenia potrzebujemy cache po wyglądzie albo HD dla zgodnych warstw, bez generowania w czasie gry.

## Co trzeba zmienić w loaderze przed HD

1. **Oddzielić gęstość pikseli od wymiaru w świecie.** Przykład: obraz ściany 45 × 74 staje się 90 × 148 przy 2×, ale nadal zajmuje logicznie 45 × 74. W Pixi `TextureSource.resolution` może reprezentować tę zależność. Trzeba konsekwentnie wyrażać prostokąty atlasu w jednostkach logicznych i zaktualizować manifest po przepakowaniu. [Dokumentacja TextureSource](https://pixijs.download/release/docs/rendering.TextureSource.html).
2. **Naprawić semantykę customowych nadpisań.** `asset-overrides.js` przechowuje deklarowane width/height, lecz `loadGraphicOverride` ładuje obraz bez przeliczenia resolution i ustawia nearest. Większy PNG nie jest dziś gotowym zamiennikiem HD. Animacje zachowują `cx/cy/w/h` w metadanych, ale musimy również dopasować fizyczną teksturę do tych jednostek.
3. **Zachować pozycjonowanie i hue.** Sprawdzić anchory, alpha picking, sortowanie, styki dachów/ścian, romb ziemi 44 × 44 oraz wyposażenie wszystkich płci i ras. Partial hue klasyfikuje szarość progiem różnicy kanałów 0,04 i używa 32 poziomów palety. Nowe kolorowe piksele z AI mogą zmienić obszar farbowania; bezpieczny pakiet HD powinien zachować neutralne materiały lub mieć osobną maskę tintowania.
4. **Dodać marginesy i ochronę alpha.** Nie upscale'ować całej strony jako fotografii. Obrabiać sprite'y oddzielnie, zachować przezroczystość i wypełnić kolor pod krawędzią alpha, żeby uniknąć czarnych obwódek. Przy pakowaniu dodać extrusion/padding odpowiedni do filtrowania i mipmap. Land/texmap wymagają kontroli powtarzalności i braku szczelin.
5. **Zapewnić wybór jakości i budżety.** Classic jako bezpieczny wariant, HD 2× na żądanie, selektywne 4× tylko tam, gdzie daje widoczny efekt. Manifesty z wersją/hashami, osobny katalog autorskich HD, KTX2 plus PNG fallback, ograniczona kolejka dekodowania i uploadów. Nie pobierać HD całego świata przy logowaniu.

## Proponowana kolejność wdrożenia

Najpierw próbka offline: dwa kompletne portrety, około 50 statics o różnym materiale, zestaw stykających się ścian i ziemi, oraz pełny cykl chodzenia z warstwami wyposażenia. Wyciąć według metadanych, porównać 2× i 4×, sprawdzić krawędzie, tintowanie i animację. Wybrać metodę dopiero po obejrzeniu wyników w docelowej skali.

Następnie wdrożyć gęstość pikseli w loaderze, przepakować próbkę i porównać ją z Classic w tych samych miejscach: Trinsic, las, wnętrze domu i tłum z wyposażeniem. Mierzyć zimny / ciepły start, p50/p95 czasu klatki, uploady, liczbę i bajty rezydentnych stron oraz powrót do poprzedniego obszaru. Warunkiem rozszerzenia pakietu jest brak rozjechanych warstw i szczelin oraz akceptowalny koszt na docelowym słabszym urządzeniu. Nie wyciągać wniosków tylko z RTX 4080.

## Wdrożony klimat rozmowy

W tej zmianie wygenerowano dwa autorskie tła narzędziem `image_gen.imagegen`: bank przy świecach i kamienne miasto o zmierzchu. Źródła PNG oraz pełne prompty: `apps/client/art/custom/npc-dialog/`; pliki dostarczane klientowi: `apps/client/public/custom/npc-dialog/`. Rozdzielczości to 1672 × 940 i 1672 × 941, nie 4K. WebP quality 90 bez zmiany wymiarów: 358 570 i 428 912 bajtów, razem 769,0 KiB. WebP ogranicza transfer; jeden zdekodowany obraz ma około 6 MiB pikseli RGBA.

Bank wybierany jest po tytule NPC / usłudze bankowej, pozostałe rozmowy mają ogólne tło miejskie. To ilustracje kontekstowe, nie wierne zrzuty konkretnego budynku. Kod obsługuje też lokalne identyfikatory scen `bank` / `town`; bieżący serwer nie wysyła tego pola. Dowolne URL z danych dialogu nie są ładowane. Po błędzie obrazu pozostaje działający fallback ze świata. Nowe tło jest ujawniane po dekodowaniu; standardowa ścieżka nie kopiuje obrazu świata. Paperdoll nadal odzwierciedla wyposażenie i nadal ma oryginalną rozdzielczość. Dodano cieplejsze obramowanie, typografię i panel rozmowy; postać gracza jest przyciemniana bez efektu przezroczystego „ducha”.

Test Chrome / RTX 4080, 2552 × 914, offline Trinsic i 6 029 obiektów: dialog z nowym tłem około 60 FPS, p50 16,7 ms i p95 16,8 ms przez 4 s. Potwierdzono oba tła, mały ekran, wybór wysyłany raz, historię, ukrywanie UI, fallback po błędzie obrazu i zamknięcie bez pozostałego modala. To test aktualnej prezentacji, nie dowód wydajności przyszłego pakietu HD ani realnego zatłoczonego serwera. Testy jednostkowe klienta i dialogu serwera: 21; build i smoke dystrybucji oraz lint przeszły.
