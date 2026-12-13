# SPL Projects · Evidencija računa i ponude

## Ručni unos

U **Financije → Pregled** ili **Računi** odaberite mjesec.

1. Za račun izdan klijentu odaberite **Unesi izdani račun**. Za račun dobavljača odaberite **Unesi ulazni račun**.
2. Upišite naziv. Za ranije korištene partnere odaberite rezultat prema nazivu ili OIB-u. Novi se naziv sprema među partnere. Podatke poput adrese i e-pošte poslije možete dopuniti pod **Partneri**.
3. Upišite konačan iznos u eurima, datum računa i rok plaćanja. Rok se predlaže iz postavki. Račun koji se odnosi na više gradilišta upišite jednom u punom iznosu.
4. Za već podmiren račun označite **Račun je već plaćen** i upišite datum. Za naknadno plaćanje u popisu računa odaberite **Plaćeno**. Obrazac predlaže cijeli preostali iznos. Za djelomično plaćanje smanjite iznos.
5. Kod podudaranja smjera, partnera, datuma i iznosa potvrdite drugi unos samo kad je riječ o drugom računu.

Portal vodi internu evidenciju. Račune izdajete i zaprimate u vanjskom sustavu. Ovdje nema izdavanja, slanja, fiskalizacije, novog obračuna PDV-a ni automatskog povezivanja s bankom.

## Tumačenje iznosa

**Izlazni** i **Ulazni** zbrajaju ukupne iznose prema datumu računa. **Naplaćeno** i **Plaćeno** prate novac prema datumu svakog plaćanja. Primjerice, račun od 1.200 € iz veljače s uplatom 300 € u veljači i 900 € u ožujku prikazuje 1.200 € izlaznih u veljači. Naplaćeno je 300 € u veljači i 900 € u ožujku. Razlika uplata i isplata predstavlja novčani tok.

**Otvoreni računi** prikazuju aktualno stanje svih mjeseci. U detaljima svakog računa vide se preostali dug i povijest plaćanja. Direktor i korisnik s ovlasti uređivanja mogu poništiti pogrešno plaćanje na ručnom zapisu ili ukloniti cijeli zapis uz posebnu potvrdu poništavanja povezanih plaćanja. Za ranije račune i troškove iz stare verzije to može samo direktor. Poništavanje ostaje zabilježeno.

Ranije izdani dokumenti i troškovi uključeni su u iznose, zajedno s odgovarajućim ispravcima. Nemojte ih ponovno upisivati. Izvorni dokument otvara se iz detalja. Ponude se ne pribrajaju računima.

## Ponude

U **Ponude → Nova ponuda** odaberite klijenta ili ga dodajte. Provjerite datum ponude i datum do kojeg vrijedi. Uvjeti plaćanja mogu, primjerice, predvidjeti predujam. Dodajte stavke iz cjenika ili unesite opis, količinu, jedinicu, cijenu, popust i porezni tretman. Provjerite iznos i A4 pregled. Gradilište je neobavezno. U dodatnim postavkama dostupni su način plaćanja, osoba koja priprema ponudu i tekst e-pošte.

Direktor gumbom **Spremi ponudu** dodjeljuje broj i zaključuje ponudu u jednom koraku. Ako se spremanje prekine zbog pogreške, broj ostaje slobodan. Korisnik s posebno dodijeljenim pravom unosa može pripremiti ponudu za direktora. Ranije spremljene ponude bez broja ostaju pod **Za potvrdu**. Za izmjenu zaključene ponude odaberite **Kopiraj**.

Dostupni su ispis, PDF, Word, Excel i HTML. E-pošta se može pripremiti i nakon odobrenja preuzeti kao EML, bez privitka i bez automatskog slanja. Ogledna verzija označava testne ponude. Za rad s ponudama u vlastitoj bazi prvo provjerite podatke tvrtke, klijenta i porezni tretman s knjigovođom.

Podaci su uspoređeni s [javnim predlošcima ponuda INV24](https://www.inv24.hr/hr/tplsq/) i dostavljenim prikazima. SPL koristi svoj izgled, numeraciju i predloške. Navedena polja opisuju poslovni obrazac, bez pravne potvrde za pojedinu transakciju.

## Brisanje

Ponude se mogu obrisati pojedinačno ili odabirom više ponuda i skupnom radnjom. Uklanjaju se i pripadajuće poruke i prilozi. Brojevi ostaju zauzeti, a izvornik numeriranog dokumenta ostaje zaštićen u bazi. Brisanje partnera ili artikla iz cjenika čuva podatke na postojećim dokumentima. Za brisanje upravljajte zapisom kroz njegov detaljni prikaz. Brisanjem u portalu ne stornirate eRačune u vanjskom sustavu.

## Pristup i zaštita dokumenata

Direktor upravlja financijama i dodjelom pristupa. Administrator i voditelji imaju financijski pristup samo izričitom dodjelom. Radnici ga nemaju. Poslužitelj provjerava korisnika, ovlasti i verziju podataka. Zaključene dokumente i dnevnik promjena dodatno štite pravila u PostgreSQL bazi ili u lokalnom SQLite načinu rada.

## Provjera

`npm test` provjerava poslovna pravila, sate, ovlasti, računanje, pohranu i kompatibilnost ranijih dokumenata. `npm run check:finance` pokreće izoliranu oglednu bazu i preglednik Chromium. Provjerava izvještaj sati, pretragu partnera, oba smjera računa, upozorenje na duplikat, ispravke, plaćanja po mjesecima, ponude, priloge, preuzimanje ponude i pristup različitih uloga. Namjerno ponovljen unos bez potvrde mora biti odbijen.
