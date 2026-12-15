# Archiwum Astralne

Na serwerze NodeUO wpisz `[delve`, `[dreamwalk`, `[dungeon` lub `[expedition`. W kliencie NodeUO karty tych aktywności znajdziesz również w **Folio**. Każdy ruch i każdy koszt zatwierdza serwer. Układ 4 × 4 jest rozgrywany w standardowym oknie gry. Na poligonie dostępna jest również wyprawa z fizycznymi komnatami i potworami, [Ember Vault](../admin/green-acres-vault.md).

## Pierwsza wyprawa

- `[delve` otwiera labirynt. `[dreamwalk` rozpoczyna przygodę w Śpiącej Bibliotece. Postać ma jeden wspólny zapis solowy. Przed zmianą trybu zamknij lub porzuć poprzedni rozdział.
- Strzałki prowadzą do sąsiednich komnat. Odkrywaj mapę, zbierz obie runy i dotrzyj do korony w prawym dolnym rogu. Po utracie stabilności możesz ponowić próbę.
- Na **Charge** odpowiedz **Parry**, na **Ward** wybierz **Dispel**, na **Drain** użyj **Strike**. **Parry** i **Strike** zużywają 4 punkty staminy, w czasie powodzi 5. **Dispel** kosztuje 6 many w czasie powodzi, 8 w popiele, 4 w świetle gwiazd, a we śnie zawsze 3. Błędne odpowiedzi na zagadki kosztują 3 punkty stabilności.
- **Chronicle** pokazuje warunki, cel i trzy ostatnie ruchy. W kliencie webowym z włączonymi ilustracjami zobaczysz zatopione opactwo. W Śpiącej Bibliotece jednokrotne **Fold to gate** kosztuje 5 many i przenosi do bramy po rozstrzygnięciu spotkania.
- Po rozwiązaniu szyfru w komnacie **Cipher** o najniższym numerze uwolnij przewoźnika. W grupie dwie różne osoby muszą kolejno odczytać pieczęć. Podczas rozwiązywania zagadki część graczy widzi pierwszą literę, pozostali ostatnią. Ukryte przejście prowadzi do runy o wyższym numerze. Pomoc przewoźnika dodaje dwa punkty stabilności do limitu 12 i premię do walki ze strażnikiem.
- Lustro chroni przed nieudanym starciem. We śnie możesz zużyć je na skrót do bramy. Źródło przywraca do 4 punktów stabilności. Dzwon i zachowane lustro decydują o jednym z czterech zakończeń.
- **Keep the memory** zapisuje zakończenie. Pierwsze odebranie w danej dobie UTC daje przedmiot do handlu. Limit jest wspólny dla trzech rodzajów wypraw i przypisany do postaci. Zadbaj o wolne miejsce w plecaku.

## Tworzenie labiryntu

1. Wpisz `[dungeon`. Wybierz pędzel, następnie strzałkę nad komnatą. **New layout** generuje nową propozycję.
2. Zostaw wejście i koronę w rogach. Potrzebujesz dokładnie dwóch run, co najmniej jednego strażnika i szyfru. Możesz postawić do trzech źródeł. Walidator sprawdza dostępność wymaganych pól przed wejściem do ostatniej komnaty.
3. W **Write the story** wybierz pogodę, jednego z trzech strażników i jedną z pięciu zagadek. Kolejne naciśnięcia strzałki zmieniają wybór. Wróć do mapy.
4. **Publish this map** nadaje projektowi kod. Przekaż innym `[delve KOD`. Kolejna publikacja tej samej postaci zastępuje poprzedni projekt. Katalog przechowuje do 256 projektów. Rozpoczęte rozgrywki zachowują własną kopię.

## Gildia

`[expedition` otwiera wspólną wyprawę. Potrzebujesz dwóch kont z jednej gildii. Przy wypłynięciu na każdy z trzech etapów osoba rozpoczynająca zużywa 5 kłód drewna, 3 bandaże i 2 korzenie mandragory. Druga osoba musi podpisać dziennik. Członkowie ekspedycji widzą wspólną mapę i różne podpowiedzi przy szyfrach.

Kolejny etap można zacząć najwcześniej 24 godziny po poprzednim wypłynięciu. Na całość są cztery doby od startu. Po ruchu towarzysza odśwież mapę przyciskiem **Refresh**. Serwer odrzuca odpowiedź ze starego okna, zanim naliczy koszty. Każdy, kto chce odebrać pamiątkę, musi wykonać akcję na ostatnim etapie.
