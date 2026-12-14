# Siedem portów

## Pierwszy wieczór w grze

1. Otwórz **Folio** na górnym pasku. Na klawiaturze możesz użyć **Alt + Shift + F**. W **Appearance** wybierz motyw i rozstaw okna. **Save** przy nazwie roli zapamięta położenie otwartych okien klienta. **Recall** przeliczy pozycje względem aktualnego rozmiaru ekranu.
2. Na Trammel udaj się do Vesper, w okolice **2895, 676**. Zapisz miejsce ze zdjęciem w **Travels → Pin with picture**. W **Shard → The last lighthouse** albo poleceniem `[vesper` otwórz okno latarni. **Ring the bell** rozpoczyna wspólną, dwugodzinną wachtę dla całego serwera.
3. Przeszukaj nabrzeża przy 2876, 657 i 2875, 700. Poproś rzemieślnika o pryzmat z `[craft 36007` albo wystaw zlecenie przez `[commission`. Wróć do latarni, zamontuj pryzmat i ustaw lustra. Jeśli załoga nie zdąży, przemytnicy przejmą kanał. Wtedy możesz negocjować rozejm. W gazecie `[ports` sprawdzisz zaopatrzenie i cło.
4. Odwiedź miejscowy warsztat i wpisz `[mentor`. Wybór mistrza i sposób rozstrzygnięcia rodzinnego sporu wpływają na dostępne pieczęcie wyrobów. Przez `[council` zapisz się do rady. Po wykonaniu obowiązku oddaj głos na program kolejnego tygodnia.
5. Otwórz księgę **Arcane Schema Codex** w plecaku. W edytorze wybierz szablon, sprawdź efekt i opublikuj czar. **Scribe scroll** tworzy przedmiot do nauki, użycia albo sprzedaży. Przeciągnij zwój na księgę i użyj **Cast spell**.

## Co działa na jakim połączeniu

| Połączenie | Możliwości |
|---|---|
| Klient UO ze standardowymi pakietami i serwer NodeUO | Kampania Vesper, gospodarka, wiadomości, rady, zlecenia, warsztaty, rolnictwo, hodowla, archeologia, listy, nauka i rzucanie opublikowanych czarów, uczestnictwo w próbach domu i propozycje współwłaścicieli |
| Klient NodeUO i zgodny emulator | Lokalne zakładki Folio, wyszukiwanie w poznanych pojemnikach, zrzuty, powtórki na obsługiwanych urządzeniach, przymierzanie wyposażenia, czytnik, własny słownik, motywy i zapis układu okien |
| Klient i serwer NodeUO z wynegocjowanymi rozszerzeniami | Karty dostępnych poleceń, ilustrowane okna wybranych wydarzeń, sceny Director, edytor grafu czaru i przestrzenny edytor reguł domu |
| Panel administracyjny NodeUO | Director, edycja i testy skryptów, rewizje dialogów, analiza zadań, próbne przejście po wycinku mapy, narzędzia edycji terenu |

Przeglądarka potrzebuje połączenia WebSocket. Emulator obsługujący wyłącznie TCP wymaga mostu. Dostępne miasta, mapy, mechaniki, wersje pakietów i zasoby zależą od emulatora. Karty **Shard** pojawiają się po odebraniu katalogu poleceń dla danego gracza. Kliknięcie karty wysyła zwykłe polecenie serwera. Uprawnienia i wynik działania sprawdza serwer.

## Próba w akademii

Własny dom powinien mieć co najmniej dwie przypisane na stałe dekoracje. Otwórz **Arcane Codex → House magic** i wybierz budynek.

- **Academy trial** dodaje strażnika i zależną od niego regułę. Ustaw zagadkę, poprawną odpowiedź i liczbę uczestników. Dla próby grupowej potrzeba odrębnych kont.
- W **Link on plan** po lewej wybierasz regułę. Wybierz poziom Z i kliknij punkt dekoracji. Jeśli kilka przedmiotów stoi na jednym polu, wyświetli się lista. **Link object** i **Unlink object** zmieniają przypisanie. Cyfry na planie odpowiadają regułom. Złota linia prowadzi od próby do zależnego obiektu na tej wysokości.
- Aby przygotować przejście, ustaw drugą regułę jako **Awaken** z jednym przewodnikiem, zależnym od pieczęci pierwszego strażnika. Wybierz osobny znacznik w linii prostej 2–11 pól dalej na tym samym poziomie i kliknij **Set arrival**. Zielona linia pokazuje proponowaną drogę. Skorzystać mogą przyjaciele domu i wyższe role z odpowiednią pieczęcią. Serwer ponownie sprawdza trasę i prawo podróży przed przejściem.
- **Discard** odrzuca zmiany z planu. **Apply to draft** aktualizuje tylko otwarty szkic. Dopiero **Bind to house** publikuje reguły i sprawdza rewizję domu. Zmiana zapisanych zaklęć może zresetować pieczęcie odwiedzających. Przed potwierdzeniem przeczytaj komunikat.

Iluzja domu zmienia widok wybranych osób. O rzeczywistym prawie wejścia nadal decydują ustawienia domu. Plan wyświetla położenie dekoracji i zależności między nimi. Kolizje sprawdza serwer.

## Prywatność i obciążenie klienta

- **Travels** mieści do 60 wpisów w pamięci przeglądarki. Dane są przypisane do profilu postaci na serwerze. Usunięcie danych witryny usuwa też wpisy. Zdjęcie obejmuje widok świata bez HUD.
- **Pack** pokazuje bieżącą zawartość otwartych pojemników i ostatnio widzianą zawartość zamkniętych. Gwiazdka prosi o potwierdzenie podnoszenia w tym kliencie. Nie blokuje operacji wykonanych na serwerze.
- **Reader** powiększa widoczny tekst aktywnej strony gumpa albo wpisy dziennika. **Dictionary** wczytuje własny plik JSON, na przykład `{"Travel destinations":"Cele podróży"}`. Oryginalny tekst i tłumaczenie są wyświetlane osobno. Formularz i odpowiedzi serwerowe pozostają bez zmian.
- **Studio** zawiera dwa utwory. Głośność zależy od suwaków muzyki i głośności głównej. Możesz osobno wyłączyć karty fabularne i detale otoczenia. **Appearance** pozwala wyłączyć ilustracje w oknach zadań.
- **Record game** nagrywa do dwóch minut. **Enable instant replay** rozpoczyna osobny bufor do 30 sekund, maksymalnie 16 MiB skompresowanego wideo VP8 przy 20 klatkach na sekundę i rozdzielczości do 1280 × 720. Obie funkcje zapisują płótno gry wraz z widocznymi na nim komunikatami, bez dźwięku i mikrofonu. Materiał pozostaje lokalny. Pobierz go przed wyłączeniem powtórek lub wylogowaniem. Przyciski zależą od funkcji przeglądarki.
- Motywy **Classic**, **Royal**, **Arcane**, **Ranger** i **Minimal** obejmują m.in. pasek, Folio, wybrane nagłówki, ramkę postaci i kolejne logowanie. Ręczne pozycje paska mają pierwszeństwo przed automatycznym rozmieszczeniem. Formularze przesłane z innego serwera zachowują własny układ.

## Administracja i zasoby

W **Admin → Director** otwórz scenę `vesper-night` albo `vesper-dawn` i wybierz **Play**. Karty `seven-ports`, `mentor` i `noticeboard` mają gotowe szkice do publikacji. Edycja podglądu nie publikuje sceny. Publikacja po potwierdzeniu dotyczy bieżącego serwera. Do negocjacji nowo udostępnionej funkcji może być konieczne ponowne połączenie.

Obrazy interfejsu znajdują się w `apps/client/public/custom/ui`, a oryginalna muzyka w `apps/client/public/custom/music`. Źródło obu utworów jest w `tools/audio/vesper-score.mjs`. Ich odtworzenie w grze nie wymaga FFmpeg. Narzędzie jest potrzebne tylko do ponownego wygenerowania plików MP3. Prywatną paczkę świata można opcjonalnie rozpakować do `apps/client/public/custom/nodeuo-originals`. Ten katalog jest wykluczony z Git. Grafiki interfejsu i dialogów są od niego niezależne.

## Weryfikacja

Uruchom w katalogu projektu po instalacji zależności, przygotowaniu własnych danych gry i przeglądarki Playwright.

```powershell
pnpm audit:voyage
node tools/audit/nodeuo-quality-suite.mjs --category=voyage --full
node tools/audit/nodeuo-quality-suite.mjs --category=protocol
```

Pierwszy zestaw obejmuje logikę klienta i serwera oraz interfejsy w Chromium. Drugi dodaje sprawdzenie XML, danych świata, wyboru postaci, HUD, kompilację produkcyjną i sesje na tymczasowym serwerze w dwóch trybach. Trzeci sprawdza pakiety i granicę rozszerzeń. Kontrola łańcuchów sprawdza cele, katalog nagród i źródła przeciwników. Pełne przejście każdej misji, obciążenie długotrwałe i zgodność z konkretną wersją zewnętrznego klienta lub emulatora wymagają osobnych prób.

## Szczegółowe przewodniki

- [Żywe wybrzeże, zlecenia, uprawy i rady](living-coast.md)
- [Księga, receptury, próby i przejścia](../arcane-codex.md)
- [Listy, plany budynków i współpraca](../letters-and-plans.md)
- [Director i testy tworzone w panelu](../admin/director.md)
