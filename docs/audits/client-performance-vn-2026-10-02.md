# Audyt wydajności klienta i rozmów — 2 października 2026

Pierwszy etap audytu oświetlenia i rozmów. Późniejszy remaster AI 4×, wygenerowane tła i portrety oraz końcowe porównanie wersji opisuje [audyt GFX v2](gfxv2-experiment-2026-10-02.md).

Naprawiono kosztowną triangulację ciemności wokół świateł oraz przebudowano rozmowy na pełnoekranowy układ visual novel. Sprawdzenie wykorzystuje prawdziwą mapę i grafiki klienta w rejonie Trinsic, pozycja 1845, 2748, 0.

## Przyczyna spadków FPS

`LightOverlay` budował cztery prostokąty z wycinanymi okręgami `Graphics.circle().cut()`. Promień i intensywność migoczących świateł zmieniały rewizję apertur, więc Pixi ponownie triangulował nakładające się otwory podczas renderowania. Takie otwory nie tworzą poprawnych, rozłącznych wielokątów.

W starym rendererze test 64 nakładających się świateł rozciągnął planowany czterosekundowy pomiar CPU do **109,1 s**. Funkcja `isValidDiagonal` zajęła **54 193 z 57 491 próbek, około 94,3%**. Przeglądarka przekroczyła również limit czasu zrzutu ekranu. Ten profil powstał w Chromium z programowym GPU; wskazuje na blokadę CPU w triangulacji, a nie na porównanie wydajności kart graficznych.

Dotychczasowy licznik `draw` mierzył `Scene.draw()`, które przygotowuje UI. Pomijał późniejszy render Pixi. Dlatego raportowane około 0 ms rysowania mogło współistnieć z kilkusetmilisekundową klatką.

## Zmiana renderowania

- Ciemność jest jedną teksturą. Maksymalnie 64 wielokrotnie używane sprite'y wymazują miękkie apertury w małej teksturze GPU, której dłuższy bok ma najwyżej 768 pikseli.
- Brak triangulacji otworów. Migotanie i ruch zmieniają tylko transformacje oraz przezroczystość sprite'ów.
- Pozostają lokalne światło postaci, kolory emiterów, cienie, sezon, noc i ograniczenie do widoku gry. Poprawiono kolejność: ciemność, następnie poświata emiterów.
- Debug mierzy rzeczywisty `pixi.render`, pełny koszt CPU klatki oraz koszt i rozmiar mapy światła.

## Wyniki końcowe

Chrome, WebGL przez ANGLE/D3D11, **NVIDIA RTX 4080**. Okno 2552×914, widok gry 1558×752, **6029 obiektów świata**. Każdy pomiar obejmuje około 241 klatek po zakończeniu streamingu mapy; profilowanie CPU było włączone.

| Scenariusz | Klatka p50 | Klatka p95 | Render CPU p50 | Render CPU p95 |
| --- | ---: | ---: | ---: | ---: |
| Zwykły widok | 16,7 ms | 16,8 ms | 8,7 ms | 10,7 ms |
| Wyłączone oświetlenie | 16,7 ms | 16,8 ms | 7,9 ms | 9,6 ms |
| 64 nakładające się, migoczące światła | 16,7 ms | 16,8 ms | 8,2 ms | 9,4 ms |

Około **60 FPS** we wszystkich trzech scenariuszach. W dużym widoku przebudowa mapy światła kosztowała ostatnio około **0,1 ms**, maksimum **2,5 ms** w całym przebiegu, łącznie z pierwszym utworzeniem zasobów.

Test kompozycji pikseli potwierdził odsłanianie świata, brak światła poza widokiem, podążanie apertury za źródłem, czyszczenie usuniętych świateł i ponowne użycie zasobów. Dla 60 kolejnych przebudów 64 apertur: p50 **0,1 ms**, p95 **0,4 ms**, maksimum **1,1 ms**, także na programowym GPU.

Pomiar używa klienta i mapy bez połączenia z serwerem. Nie odtwarza wszystkich NPC i przedmiotów z aktywnej sesji użytkownika ani dużej bitwy. Zrzut użytkownika zawierał około 7359 obiektów. Wynik 60 FPS dotyczy opisanej konfiguracji i scenariusza, nie każdej maszyny.

## Rozmowy visual novel

NPC i gracz są dużymi postaciami złożonymi z ciała, włosów i wyposażenia paperdolla. Uwzględniono warstwy, zakrywanie stroju, odcienie skóry oraz własne identyfikatory grafik wyposażenia. Portrety są renderowane tylko po zmianie wyglądu. Nie uruchamiają dodatkowego tickera animacji ani filtrów odcieni w każdej klatce.

Scena otrzymuje jednorazowy obraz aktualnego otoczenia jako pełnoekranowe tło. Tekst znajduje się na dole, a odpowiedzi na środku. Dostępne są historia, ukrywanie interfejsu, klawisze 1–9, Tab, Esc i opcjonalne własne pytania. HUD wraca po zamknięciu. Wyłączone odpowiedzi zachowują powód blokady, wysłany wybór nie może zostać powielony, a spóźnione odpowiedzi i portrety nie modyfikują zamkniętej rozmowy. Wszystkie teksty serwera trafiają do `textContent`.

Wykorzystano dostępne grafiki UO; nie było potrzeby generowania dodatkowych obrazów.

## Weryfikacja i powtórzenie

Przeszło 20 testów klienta i protokołu rozmów na serwerze, ESLint zmienionych modułów, katalog gumpów, smoke oświetlenia, pomiarów klienta, kompozycji GPU oraz produkcyjny build. Test w przeglądarce sprawdził dwa portrety, historię, ukrywanie, pojedyncze wysłanie wyboru, ekran 768×700 i sprzątanie po Esc.

Przy uruchomionym kliencie na porcie 5173:

```powershell
cd apps/client
$env:WORLD_AUDIT_BROWSER = 'chrome'
$env:WORLD_AUDIT_WIDTH = '2552'
$env:WORLD_AUDIT_HEIGHT = '914'
$env:WORLD_AUDIT_VIEW_W = '1558'
$env:WORLD_AUDIT_VIEW_H = '752'
$env:WORLD_AUDIT_DIALOGUE = '1'
pnpm client:world-audit
pnpm smoke:light-render
```

Przy innym porcie należy ustawić `WORLD_AUDIT_URL`, np. `http://127.0.0.1:5174/?runtimeAudit=1`. Bez `WORLD_AUDIT_BROWSER` Playwright używa swojego Chromium, które w tym środowisku ma programowy renderer SwiftShader; jego FPS nie należy porównywać z wynikami RTX 4080. Skrypt zapisuje profile CPU, JSON i zrzuty w `apps/client/.profiles`.

[Wyniki JSON](../../artifacts/client-performance-2026-10-02.json), [rozmowa — desktop](../../artifacts/client-dialogue-2026-10-02.png), [rozmowa — mały ekran](../../artifacts/client-dialogue-small-2026-10-02.png).
