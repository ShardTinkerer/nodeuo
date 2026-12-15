# Miasta, kroniki i święta

Wszystkie osiem poleceń działa przez zwykłe okna serwera UO. Zestaw wymaga serwera NodeUO z dołączonymi skryptami. Położenie, zapasy, terminy i członkostwo sprawdza serwer przy odpowiedzi gracza. Mechanika miast obejmuje Britain, Minoc, Vesper, Magincię, Trinsic, Yew i Moonglow na Trammel oraz osobno Green Acres.

## Rynek

Wpisz `[townlife` w pobliżu warsztatu. Wybierz kupca z listy w promieniu dziesięciu pól. Zobaczysz aktualne zajęcie, następną zmianę, powód odejścia od lady, stan zapasów i swoją dopłatę. Obsługiwani rzemieślnicy poruszają się w niewielkim obszarze wokół miejsca pracy. Korzystają z normalnego ruchu i sprawdzania przeszkód. Posiłki i powrót do domu to lokalne punkty planu dnia. Burza, atak lub pilne zamówienie zmieniają plan. Śpiące sektory nie symulują kroków.

Kupcy rozpoczynają swoje zmiany w odstępach do 24 minut czasu świata. Ich rodziny i przyjaźnie tworzą się w sąsiedztwie. Rodzeństwo potrafi podzielić się złotem i pamięta zarówno dostawę dla bliskiego, jak i napaść. Świadek przestępstwa w promieniu ośmiu pól przez godzinę pamięta sprawcę. Pomoc w warsztacie pozwala odzyskać zaufanie. Kupcy wydają pieniądze na posiłki, zużywają pszenicę, odpoczywają po długiej pracy i pamiętają sześć ostatnich zdarzeń. W karczmie można usłyszeć muzykę, rozmowę i ostatnie wieści. Podczas występu każdy słuchacz może raz wznieść toast za pięć punktów wytrzymałości.

Płatny zakup u rzemieślnika zużywa od jednej do piętnastu jednostek zapasu branży. Złoto zasila sakiewkę kupca. Odtworzenie każdej rozpoczętej partii ośmiu sztuk ograniczonego asortymentu kosztuje kupca dwa złote i jednostkę surowca. Stan równowagi to 65 ze 100. Poniżej 40 pojawia się dopłata do 30%, a kupiec wolniej odnawia ograniczone zapasy. Przy pustym magazynie uzupełnianie staje do czasu dostawy. Ceny odkupu pozostają bez zmian. Co 90 sekund zapasy wracają o trzy jednostki w stronę równowagi. Przy stanie najwyżej 24 inne miasto może wysłać 12 jednostek towaru. System rezerwuje je u nadawcy i rozlicza dostawę po 90 sekundach. Te dostawy odbywają się w księgach handlowych. Green Acres prowadzi osobne magazyny bez transportu do miast.

Podejdź na trzy pola do kupca i przekaż pięć zwykłych sztuk wskazanego surowca z jednego stosu na głównym poziomie plecaka. Dostawca oszczędza pięć punktów procentowych dopłaty, a po trzech dostawach dziesięć. Każdy kupiec pamięta swoich 256 ostatnich klientów. Wpisy o poszczególnych klientach pozostają prywatne. Lokalne wieści trafiają do `[townlife` i `[ports`. Plotki po trzech minutach mogą dotrzeć do kolejnego portu. W każdym mieście działa publiczna kronika ostatnich 32 doniesień.

## Podróżni i pomoc dla miasta

Na drodze między Vesper (2891, 680) i Minoc (2482, 442) spotkasz Alys z pocztą i Tomasa z towarem. Podróż trwa 483 kroki. Przy graczach każda z postaci idzie po mapie i próbuje ominąć przeszkody. Poza zasięgiem graczy serwer aktualizuje tylko położenie na trasie i przewożony ładunek. Alys przekazuje wiadomości, a Tomas zabiera pięć jednostek z zapasów miasta i oddaje je w miejscu docelowym, jeśli pozwala na to stan magazynów. Pozycję obojga pokazuje **Town hall**.

| Zdarzenie | Skutek | Zlecenie |
|---|---|---|
| Atak w kopalni Minoc albo na górnika lub kowala | Przerwa w pracy kopalni | 15 sztab żelaza |
| Atak na kupca albo napad stworzenia na gracza w mieście | Wojna na trakcie, wstrzymanie nowych dostaw do miasta | 20 kłód |
| Zatrucie lub niedobór pszenicy po zakupach | Epidemia | 15 korzeni mandragory |

Kryzys zabiera do 35 jednostek zapasu i zmienia pracę mieszkańców. Na uzupełnienie dostaw jest 20 minut. Przy dowolnym miejscowym kupcu wybierz **Town hall → Deliver five**. Gracz, który spowodował napaść, nie może zrealizować zlecenia. Ostatni dostawca zdobywa przydomek *Bearer of Relief*. Kolejny kryzys może wybuchnąć najwcześniej 35 minut po rozpoczęciu poprzedniego.

## Wspólne dzieła

W oknie `[wonders` sprawdź pozycję placu i bieżący etap budowy. Gracze przekazują po pięć sztuk materiału. Gotowe obiekty pojawiają się w świecie i są dostępne dla wszystkich.

| Obiekt | Kolejne dostawy | Po ukończeniu |
|---|---|---|
| The Lantern Exchange | 40 sztab żelaza, 30 kłód, 20 korzeni mandragory | Warsztaty w mieście uzupełniają ograniczone zapasy o 25% wydajniej |
| The Pilgrims’ Grove | 40 kłód, 20 bel tkaniny, 20 sztuk pszenicy | Odpoczynek przy gaju przez `[wonders` przywraca 20 wytrzymałości raz na minutę poza walką |

Wpisz `[carnival`, żeby odnaleźć wędrowny jarmark. Co 45 minut odwiedza kolejny port. Gdy ktoś zbliży się do placu, pojawia się namiot i Lumi. Podejdź na dwanaście pól i rozpocznij występ. Posłuchaj pięciu dźwięków harfy, zapamiętaj kolory lampionów, ukryj zapis i odtwórz melodię w ciągu 90 sekund. Każda postać może zdobyć jedno podpisane trofeum na turę i przydomek *Bellkeeper*. Po odjeździe serwer sprząta rekwizyty.

Przez `[society` poproś o szyfr jednego z dwóch stowarzyszeń. Masz pół godziny na odnalezienie miejsca spotkania. Rozwiąż zagadkę pomiędzy 21.00 a 6.00 czasu świata. Po inicjacji zobaczysz wyposażenie tajnej komnaty. Kliknij dwukrotnie jej wystrój, aby otworzyć księgę zakonu. Każda kolejna nocna warta wymaga powrotu do kryjówki i co najmniej 24 minut od poprzedniej. Trzy warty dają rangę Warden, siedem rangę Keeper. Członkowie widzą ostatnie cztery warty. Po wystąpieniu z zakonu znika wystrój komnaty, tracisz rangę i dostęp do wpisów.

## Historie przedmiotów i graczy

- `[legends` otwiera historie pojedynczych przedmiotów noszonych na postaci i w głównej części plecaka. Dla starszego przedmiotu rozpocznij zapis ręcznie. Kwalifikujące się wyroby od razu pamiętają twórcę. Historia zachowuje pierwszy wpis i jedenaście najnowszych, m.in. przekucie, utratę, odzyskanie oraz pokonanie potężnego przeciwnika w tym wyposażeniu. Przydomki pojawiają się w kronice.
- `[museum` pokazuje publiczne kopie historii i wspomnienia. Do trzech eksponatów na gracza, 60 w całym muzeum. Oryginał zostaje przy graczu. Możesz wycofać własne publikacje.
- Wybierz **Pass to an heir** w historii przedmiotu, żeby przekazać oryginał razem z podpisem twórcy i wpisami wylogowanej postaci z tego samego konta. Przedmiot musi być w głównej części plecaka i nadawać się do przekazania. Spadkobierca potrzebuje miejsca w plecaku i wolnego udźwigu.
- **My own museum** w `[museum` pozwala właścicielowi domu nazwać wystawę i umieścić w domu gablotę. Wymaga jednego wolnego miejsca na przytwierdzony przedmiot i co najmniej jednego publicznego eksponatu. Dwuklik z bliska pokazuje wystawę gościom uprawnionym do odwiedzin. Zmiana właściciela zamyka wystawę.
- W **Journal → Titles** włącz zdobyty przydomek widoczny po kliknięciu postaci. Po śmierci wybierz przy wpisie **Memorial**, żeby dobrowolnie dodać imię na miejskim pomniku. Wycofanie publikacji usuwa także ten wpis.
- `[guildchronicle` pozwala wybrać wpis z osobistego dziennika do udostępnienia. Za jeden pusty zwój wybierz **Bind book**, żeby oprawić wpisy w fizyczną księgę. Czytelnik musi należeć do gildii zarówno w chwili publikacji, jak i podczas lektury każdej strony.
- `[gazette` drukuje podpisaną książkę z tytułem, artykułem i ostatnimi doniesieniami portowymi. Przygotuj zwykły pusty zwój w plecaku. Kolejny egzemplarz możesz wydrukować po dziesięciu sekundach. Gotową gazetę da się sprzedać lub podarować.

## Krótka próba w GM Land

1. Na odizolowanym serwerze wybierz `[gmland market` (5782, 1132). Przygotuj zapasy i przenieś wybrane stosy z torby na główny poziom plecaka.
2. Otwórz `[townlife`, pomóż kupcowi, sprawdź relację. Przy `[wonders` sprawdź postęp jednego z dwóch projektów po pięciu sztukach.
3. Rozpocznij rundę `[carnival`. W Green Acres występ jest zawsze na miejscu. W nocy odwiedź ukrytą komnatę wskazaną przez `[society`.
4. Rozpocznij historię przedmiotu, pokaż kopię w muzeum i wydrukuj gazetę. Zapisz i odtwórz świat próbny. Sprawdź historie, magazyn i ponownie otwórz książkę.
5. Na serwerze próbnym wywołaj atak na kowala. Inną postacią dostarcz trzy partie po pięć sztab. Sprawdź przydomek w dzienniku i kronikę w ratuszu. Podczas występu karczmarza sprawdź, że ponowny toast czeka do kolejnego koncertu.

Na testowej kopii Trammel otwórz **Town hall**, odnajdź Tomasa, odejdź poza zasięg i wróć na trasę. Sprawdź stan magazynu po przybyciu i wiadomość w kronice. Osobno sprawdź uprawnienia, odwiedzając wystawę zamkniętego domu jako gość oraz komnatę zakonu przed inicjacją i po niej.

Scenariusze automatyczne obejmują powtórną odpowiedź okna, zmianę właściciela, prywatność, obie budowle, wszystkie siedem placów jarmarcznych, czternaście komnat i zapis świata. Uruchom je z katalogu `apps/server` poleceniem `pnpm exec vitest run test/living-towns.test.js`. [Kod testów](../../apps/server/test/living-towns.test.js) korzysta z osobnych światów w pamięci.
