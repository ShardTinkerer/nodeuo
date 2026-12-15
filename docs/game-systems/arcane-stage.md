# Pracownia szkła i Teatr Latarni

Wpisz w grze `[prism`. Na dole okna znajdziesz sześć zakładek. Do podglądu szkła, budowy modelu domu, obserwacji nieba i obu prób solowych wystarczy żywa postać. Realne wydatki, stan domu, atrament oraz rezerwacje obsługuje serwer. Do eksperymentów najlepiej użyć postaci w GM Landzie.

| Komenda | Zakładka | Co wypróbować |
|---|---|---|
| `[prism` | Glass | Kliknij taflę, przesuń słońce przez **Advance** i wybierz **Project at my feet**. |
| `[clockwork` | Wires | Zbuduj zależność między światłem, dostępem, próbą z Kodeksu i dekoracją. |
| `[demesne` | House | Ustaw mebel przez **Paint this tile**, następnie wybierz **Find gate** i **Enter next room**. |
| `[epochs` | Eras | W **Solo rehearsal** zmieniaj epokę przez **Switch era**. We dwoje każda osoba widzi inną wersję miasta. |
| `[observatory` | Sky | Sprawdź obie fazy księżyca i wybierz **Trace constellation**. |
| `[theatre` | Stage | **Start rehearsal** uruchamia gotowy spektakl na 21 sekund. |

## Od światła do ruchomej figury

1. W swoim domu stań przynajmniej dwa pola od południowej ściany. Wyjdź z trybu projektowania. Poleceniem `[house lock` przypnij w pobliżu dekorację. Pozostań w zasięgu dwóch pól od niej.
2. W **Glass** wybierz **Reset mosaic**. Bursztynowy środek domyślnego witraża trafia w runę przesuniętą o X = 0, Y = 2 o godzinie 12 czasu świata. **Contacts** pokazuje początki pasujących dwugodzinnych przedziałów. Podgląd nie zużywa many i nie wyzwala mechanizmu.
3. Przejdź do **Wires**. Ustaw **WHEN** na *Sunbeam*, **THEN** na *Sentinel*. Wskaż nazwę przypiętej dekoracji. Jeśli chcesz dodatkowo wymagać zaliczenia próby z Kodeksu domu, zmień **After** na nazwę wcześniejszej, aktywnej próby. Bez wybranej pieczęci działa od razu.
4. **Install at my feet** pobiera 12 many i zasila mechanizm sześcioma ładunkami. Wróć do urządzenia w odpowiednim czasie. Przy zmianie przedmiotu trzeba widzieć go na tej samej kondygnacji. Efekt działa dla uprawnionego obserwatora przez wybrany czas. Kształt i kolizja prawdziwego przedmiotu pozostają bez zmian.

Żeby sprawdzić mechanizm od razu, ustaw **WHEN** na *Entry* i **IF** na *All hours*. Opuszczenie zasięgu siedmiu pól i ponowne wejście wyzwala go po upływie czasu odnowienia. Wyzwalacze astronomiczne reagują raz na cykl świata. Zegar w podglądzie jest niezależny od prawdziwego zegara serwera.

Dom mieści jeden mechanizm i maksymalnie 36 ładunków. **Pause** zatrzymuje dalsze aktywacje. **Load installed pattern** przywraca ustawienia w edytorze. **Replace at my feet** przenosi i zastępuje instalację. Transformacja przedmiotu zajmuje jedno z ośmiu miejsc w Kodeksie domu. Jak przy innych zmianach reguł Kodeksu, zmiana reguły może wyzerować pieczęcie zaliczonych prób. Edycja wymaganej próby unieważnia poprzednią zależność. Wskaż ją ponownie i zainstaluj zmieniony projekt.

**Scribe** zużywa pusty zwój z plecaka. Gotowy wzór możesz dać innej osobie lub sprzedać jak przedmiot. Nabywca wybiera zwój w **Wires** i używa **Learn scroll**. Odczytanie zużywa zwój i wczytuje projekt do prywatnego szkicownika. Przed instalacją w nowym domu trzeba samodzielnie wskazać dekorację, warunki dostępu i ewentualną pieczęć. Ładunki zostają w domu autora.

## Dom za progiem

**House** pokazuje cztery powiązane izometryczne pokoje po 7 × 7 pól. Złoty znacznik pokazuje Twoją pozycję, turkusowy pozycje gości. To wspólna przestrzeń wewnątrz gumpa. Postać w świecie pozostaje przy wejściu, a szafy i ozdoby są elementami modelu. Ruch po planszy nie zmienia współrzędnych świata i nie omija zabezpieczeń budynku.

W prywatnym modelu wybierz styl pomieszczenia i pędzel, następnie **Paint this tile**. *Empty* usuwa obiekt. Brama na polu 7,7 jest stała. Możesz dołożyć własne bramy, wejść na pole z harfą i na niej zagrać. Zmiany w prywatnym szkicu obowiązują w bieżącym połączeniu. **Bind portal in house** utrwala model przy pozycji właściciela. Po publikacji zmiany właściciela widzą też goście.

Gość powinien stanąć w tym samym domu, na tej samej kondygnacji, najwyżej trzy pola od wejścia i wpisać `[demesne`. Dostęp ustawia właściciel przez **Access**. Tryby obejmują właściciela, znajomych ze współwłaścicielami, gildię oraz gości domu publicznego. Zakaz wstępu ma pierwszeństwo. Zmiana właściciela unieważnia poprzednią instalację.

## Dwie epoki i obserwatorium

Stańcie dwiema postaciami z różnych kont w odległości do sześciu pól. Pierwsza otwiera `[epochs` i wybiera **Invite a partner**, druga otwiera `[epochs` i **Enter the ruins**. Gracz z przyszłości odczytuje kierunki i naciska **Signal the past**. W przeszłości ustawcie oba lustra przez **Rotate I** oraz **Rotate II**. W przyszłości wybierzcie **Open the cache**. Pomyślna współpraca przyznaje każdemu bohaterowi kroplę atramentu, najwyżej raz na 24 godziny i przy wolnym miejscu. Próba solowa służy ćwiczeniu zagadki.

W **Sky** można też pozyskać atrament samodzielnie. Podczas zaćmienia od 12 do 13 potrzeba siarki (*sulphurous ash*), a podczas przelotu komety od 23 do 1 czarnej perły (*black pearl*). **Distil stellar ink** zużywa jeden składnik i 4 many. Mieści się osiem kropli. **Attune** zużywa jedną kroplę i przez pięć minut zwraca po dwie jednostki brakującej many za kolejne trzy rozpatrzone czary. Alternatywnie jedna kropla doładuje mechanizm o 12 aktywacji.

## Przedstawienie

W **Stage** ustaw tytuł do 26 znaków, po jednej kwestii do 66 znaków na akt, role, scenerię i trzydźwiękowy motyw. **Edit next act** przechodzi do następnego aktu. **Save** zachowuje sztukę na postaci. **Invite audience** otwiera kasę na pięć minut z ceną 0, 5, 25 albo 100 złotych monet. Od tej chwili cena i program spektaklu są stałe.

Do 16 widzów w odległości sześciu pól otwiera `[theatre` i wybiera **Reserve**. Żeby zrezygnować, użyj **Leave performance** przed rozpoczęciem. Samo schowanie okna pozostawia rezerwację. **Raise the curtain** pobiera opłatę za obecnych widzów i przekazuje ją reżyserowi. Każdy z trzech aktów trwa siedem sekund. Pozostańcie przy scenie przez całe przedstawienie. Próby, rezerwacje i przedstawienia są tymczasowe.

## Zgodność i grafika

Serwer wysyła zwykłe gumpy z przyciskami, tekstem i grafikami UO. Kolorowe wzory na podłodze wykorzystują wynegocjowany kanał `nodeuo.effects`. Pozostałym klientom serwer wysyła standardowy barwiony efekt UO. Wyłączenie ilustrowanych gumpów przywraca widok klasyczny. Do zakładek nie jest potrzebna opcjonalna paczka Originals.

## Wersja i kontrola opcjonalnej paczki Originals

Po ręcznej instalacji w `apps/client/public/custom/nodeuo-originals` wybierz **NodeUO Originals · 4×** przy logowaniu. Klient pokazuje wersję formatu i czas publikacji UTC. Błędny lub nieobsługiwany indeks powoduje powrót do Classic. Przy braku paczki opcja pozostaje ukryta.

W głównym katalogu repozytorium działają poniższe polecenia. Kontrola odczytuje opublikowane pliki bez ich modyfikacji.

| Polecenie | Zakres |
|---|---|
| `pnpm originals:check` | Kontrola manifestów, liczników i próbki obrazów z każdej grupy. Zwraca SHA-256 indeksu. Brak katalogu jest dozwolony. |
| `pnpm originals:check --required --full` | Wymaga paczki, sprawdza każdy wskazany PNG, geometrię 4× i skrót, gdy jest zapisany w nazwie. Może potrwać długo. |
| `pnpm originals:check --expect <SHA256>` | Wymaga dokładnej rewizji `index.json`. Skopiuj 64 znaki skrótu z wyniku sprawdzenia paczki u wydawcy. |
| `pnpm originals:check --root "D:\Paczki\nodeuo-originals" --json` | Sprawdza inną lokalizację przed instalacją i zwraca raport maszynowy. |

Skrót indeksu identyfikuje konkretną publikację. Kontrola próbki nie gwarantuje obecności wszystkich plików. Przy rozsyłaniu paczki na dysku sieciowym udostępnij także jej skrót i wykonaj pełną kontrolę kopii przed publikacją.
