# SPL Projects · Portal zaposlenika

**Za nadogradnju na postojećem Neonu slijedite [DNEVNIK.md](DNEVNIK.md).** Prije objave sačuvajte kopiju baze. Zadržite isti `DATABASE_URL`.

Portal objedinjuje osobni raspored, šihtaricu, dnevnik rada, gradilišta, vozila, zahtjeve i financije. Administrator je zaseban račun izvan imenika i evidencije sati.

**Za Oracle Cloud slijedite [ORACLE.md](ORACLE.md).** Instalacija za tvrtku pokreće portal s praznom bazom i generira jednokratnu početnu lozinku. Aplikaciju možete instalirati na mobitel pri prijavi ili pod **Moj račun → Instaliraj aplikaciju**.

**Render i Neon** · [Prvo sačuvajte podatke pa pokrenite prijenos](RENDER-NEON.md). Na Renderu je obvezan `DATABASE_URL`. Prije kopije nemojte mijenjati servis ni GitHub granu povezanu s automatskom objavom.

## Lokalna provjera Financija

**Ogledna verzija za direktorov pregled.** U raspakiranoj mapi pokrenite `npm ci`, zatim `npm run demo:finance`. Otvorite [ogledni portal](http://127.0.0.1:3051/) i prijavite se kao `petra.maric` s oglednom lozinkom `Primjer2026!`. Kliknite **Financije**. Za PDF treba Chromium. Za automatsku provjeru kroz Chromium pokrenite `npm run check:finance`.

U oglednoj verziji koristite izmišljene podatke. [Upute za direktora](FINANCIJE.md) opisuju unos već izdanih i zaprimljenih računa, plaćanja i izradu ponuda. Portal ne izdaje i ne šalje račune. [Plan](PLAN.md) opisuje nadogradnju.

## Pokretanje osnovnog portala

Potreban je Node.js 22.13 ili noviji. Provjera je provedena uz Node.js 24.22.3 i Chromium.

1. U raspakiranoj mapi pokrenite `npm ci`.
2. Za provjeru pokrenite `npm test`.
3. Naredba `npm start` otvara postojeću bazu. U lokalnom razvoju bez `DATABASE_URL` pri prvom pokretanju priprema lokalnu SQLite datoteku. Naredba `npm run preview` pokreće oglednu verziju s izmišljenim podacima u zasebnoj bazi.
4. Otvorite [portal na ovom računalu](http://127.0.0.1:3000/). Za druge uređaje potreban je poslužitelj kojem korisnici imaju pristup i HTTPS.

## Prva prijava i računi

- Glavni račun je `admin`. Za Oracle Cloud početnu lozinku ispisuje `setup.sh`. Samo za lokalni razvoj bez zadane lozinke vrijedi `admin`. Početnu lozinku potvrdite ili zamijenite prije pristupa modulima. Samo za prvu praznu instalaciju postavite jedinstvenu početnu lozinku kroz varijablu okruženja `SPL_INITIAL_PASSWORD`. Lozinku promijenite prije otvaranja pristupa mreži.
- U **Zaposlenici** direktor ili administrator upisuje nadimak pri dodavanju zaposlenika. E-pošta je neobavezna i služi za kontakt. Nakon spremanja ključem postavite privremenu lozinku. Zaposlenik se prijavljuje nadimkom i lozinkom. Pri prvoj prijavi može zadržati privremenu lozinku ili odabrati novu. Lozinke korisničkih računa imaju od 8 do 128 znakova. Za direktorske račune lozinku postavlja administrator.
- Nadimak vidi zaposlenik u **Moj račun**. Urediti ga mogu samo direktor i administrator. Nadimak se ne prikazuje u imeniku kontakata, rasporedu ili izvještajima. Olovkom uredite nadimak bez promjene lozinke. Promjena već dodijeljenog nadimka drugoj osobi odjavljuje je sa svih uređaja.
- U **Zaposlenici → olovka → Ukloni zaposlenika** potvrdite odlazak. Odrađeni sati i povijesni zapisi ostaju. Ključem se pristup može i privremeno onemogućiti bez uklanjanja iz ekipe.
- **Isprobaj uloge** dostupan je samo administratoru u oglednom načinu. Promjene iz tih profila zapisuju se u istu oglednu bazu. Za provjeru istovremenog rada upotrijebite odvojene preglednike i različite račune.
- Postojeći podaci stare jednokorisničke demonstracije nisu automatski uvezeni. Izvorni paket ne sadrži podatke, ključeve ni aktivne sesije.

## Zaposlenici i izvještaj sati

U **Zaposlenici → Izvještaj sati** uprava odabire mjesec ili datumski raspon te jednog ili sve zaposlenike. Klik na ime prikazuje datum, gradilište, planirani početak i kraj rada i odrađene sate. Upisano vrijeme rada zbraja se u minutama za osobu i cijelu tvrtku. Nula znači da je upisano nula sati. Nedostajući unos označen je zasebno. U izvještaj ulaze i završena gradilišta te odsutnosti bez radnog rasporeda. Gumb **Ispis** otvara sve odabrane zaposlenike. Gumb **CSV** preuzima iste podatke za rad u tabličnom programu.

## Rad s gradilištima

Direktor i administrator dodaju gradilišta, dodjeljuju glavnog voditelja, dodatne voditelje i ekipu te zadužuju vozila. Pod **O gradilištu** nalaze se naziv, adresa, kontakti investitora i drugih tvrtki te završetak gradilišta. Završetak je konačan. Prije završetka upišite sate za danas. Uklanjaju se svi budući planovi i današnji zapisi bez evidentiranih sati. Povijesni zapisi i datoteke ostaju dostupni upravi u prikazu **Završena**.

- Pod **Raspored i sati** odaberite gradilište i datum. U **Radno vrijeme** jednom upišite početak i kraj rada za cijelu ekipu. Planirani rad završava unutar istog dana. Promjena vremena ne mijenja stvarno odrađene sate.
- Odaberite zaposlenika za upis sati. Broj 7,5 znači sedam sati i trideset minuta. Za sate i količine dopušteni su decimalni zarez i točka. Ako uprava rasporedi radnika izvan njegove stalne ekipe, voditelj tog gradilišta može upisati sate za dodijeljeni dan. Prazno polje znači da sati još nisu upisani. Voditelj i uprava na aktivnim gradilištima mogu uređivati sate i ekipu za prošle, današnje i buduće datume. Buduće sate portal prikazuje kao planirane i automatski ih računa kao odrađene na datum rada. Glavni voditelj može rasporediti i direktora. Zamjenom zaposlenika možete prenijeti zapis ili zamijeniti sate dvojice zaposlenika na istom gradilištu.
- **Dodaj okupljanje** omogućuje voditelju i upravi da za određeni dan zadaju vrijeme i mjesto sastanka. Dogovor je neobavezan. Vidljiv je u rasporedu svima koji taj dan rade na gradilištu i članovima ekipe koji još nemaju raspored drugdje. Odaberite **Okupljanje** za izmjenu ili uklanjanje dogovora. Ekipa dobiva obavijest o promjenama.
- Za stalnu ekipu odaberite **Uredi gradilište**. Dovoljno je odabrati glavnog voditelja. Novi član prelazi iz drugih stalnih ekipa na aktivnim gradilištima. Njegovi već upisani dnevni rasporedi ostaju sačuvani.
- Za pojedini dan odaberite **Raspored i sati → Dodaj zaposlenika** ili **Dodaj voditelja**. Oznaka „premjesti” znači da je osoba već raspoređena. Spremanje je odmah premješta za taj dan. Glavni voditelj i prava pristupa ostaju isti. Odsutni zaposlenici ne mogu se rasporediti dok traje odsutnost. Voditelj u ispomoći može upisati svoje sate kroz **Detalji dana**.
- Premještaj za sutra ostavlja današnje sate i upis na dosadašnjem gradilištu. Ako se premještaj radi za danas, već upisani sati ostaju na prethodnom gradilištu. Tamošnji ih voditelj može ispraviti. Na novome upišite samo dodatno odrađene sate. Za istu osobu ukupno je moguće najviše 24 sata dnevno.
- U **VTR → Novi VTR** voditelj ili uprava bilježi zatražene izvantroškovničke radove. Upišite naziv, opis, datum i po potrebi tko ih je zatražio. Za završetak odaberite **Završi rad**, datum izvedbe, ukupne sate ekipe i utrošak. Za svaku stavku materijala dodajte naziv, količinu i jedinicu. Sate rada svakog zaposlenika upišite u redovitu šihtaricu. VTR je zasebna evidencija i ne povećava zbroj sati zaposlenika ni iznose računa.
- **Dnevnik** je dostupan voditeljima, direktoru i administratoru. Voditelj vidi samo svoje zapise, čak i na zajedničkom gradilištu. Direktor i administrator kroz **Moj račun → Svi dnevnici** vide sve zapise, uključujući prethodne unose radnika. Radnici više nemaju pristup Dnevniku.
- **Dokumenti** prihvaćaju PDF, DWG, DXF, DOCX, XLSX, ZIP i podržane fotografije. Postavljaju ih uprava i voditelji svojih gradilišta. **Galerija** prihvaća JPG, PNG i WebP. Fotografije dodaju voditelji i uprava. Ograničenje je 20 MB po datoteci. Datoteke se preuzimaju nakon provjere prava na gradilište. Provjera formata ne uključuje antivirusno skeniranje.
- **Bilješke** su razgovor između uprave i dodijeljenih voditelja. Neobjavljeni tekst pamti se zasebno za svako gradilište do ponovnog učitavanja stranice ili odjave. U **Materijal** upišite stavku, količinu i jedinicu. Gumb **Dodaj stavku** proširuje narudžbu. Samo autor i uprava vide narudžbu. Portal nema automatsko slanje narudžbi dobavljačima.
- **Analitika** prikazuje evidentirane sate za sva gradilišta, uključujući završena. Odaberite mjesec ili sve vrijeme. Klik na gradilište prikazuje zbrojeve po zaposleniku.

Ako netko drugi istodobno uređuje isti zapis, portal zaustavlja spremanje i prikazuje gumb **Prikaži zadnje podatke**. Prije nastavka provjerite novu vrijednost. Nepovezane promjene, kao što je zahtjev drugog zaposlenika, ne traže ponovno otvaranje obrasca za sate.

## Vozila

U **Vozila** odaberite vozilo, a zatim u **Rokovi i napomene** pritisnite **Dodaj**. Uprava ili zaduženi voditelj mogu odabrati primjer poput zamjene guma ili upisati vlastiti naziv. Dodajte datum, napomenu ili oboje. Uz datum možete navesti točno vrijeme. Zaduženi voditelj vidi informacije na kartici vozila i prima obavijest o promjeni. Rokovi u sljedećih 14 dana posebno su označeni. Uprava i zaduženi voditelj mogu uređivati podatke vozila, rokove, napomene i prijave kvarova. Uprava određuje tko je zadužen za vozilo.

## Odsutnost i oprema

Uprava u **Gradilišta → Raspored i sati** bira dan pa **Upiši odsutnost**. Gumb je dostupan i nakon odabira raspoređenog zaposlenika te u **Zahtjevi → Odsutnosti**. Odaberite zaposlenika, razlog i datum ili razdoblje. Dostupni su slobodan dan, godišnji odmor, bolovanje i liječnički pregled. Pojedini dan ima isti početni i završni datum. Upis vrijedi odmah, uključujući buduće datume. Zaposleniku preko zvonca stiže poveznica na odgovarajući tjedan. Za ispravak poništite cijeli unos pa upišite ispravne datume. Provjerite da se novi unos ne preklapa s već upisanom odsutnošću ili neriješenim zahtjevom.

Zaposlenik šalje zahtjev kroz **Zahtjevi**. Godišnji odmor i slobodan dan ulaze u evidenciju nakon odobrenja. Bolovanje se odmah prikazuje u osobnoj šihtarici. Voditelju je dostupna samo oznaka odsutnosti. Odsutnost privremeno isključuje upisane sate iz zbroja rada. Ako uprava poništi odsutnost, prethodni sati ponovno se vide. Ne unosite dijagnoze. Evidencija prikazuje odsutnosti po danima i ne obračunava naknade. Odjeću, obuću i alat zaposlenici traže pod **Oprema**.

## Obavijesti

Zvonce prikazuje osobne obavijesti. Podaci otvorene stranice redovito se osvježavaju. Na pojedinom uređaju odaberite **Uključi push obavijesti**, potvrdite dozvolu preglednika i odaberite **Testiraj**. Potreban je HTTPS ili lokalni razvoj na localhostu. Na iPhoneu dodajte portal na početni zaslon i otvorite ga iz te ikone prije uključivanja obavijesti.

Izvan stranice šalje se samo općenita obavijest. Sadržaj je dostupan nakon prijave. Za dostavu su potrebni aktivna sesija, podržan preglednik, mrežni pristup push usluzi i dozvola uređaja. Prijava vrijedi sedam dana. Odjava, promjena lozinke ili istek sesije prekidaju dostavu za tu sesiju. Nakon ponovne prijave ponovno uključite push. Stvarna dostava do telefona ovisi o pregledniku i vanjskoj usluzi.

## Pohrana i održavanje

Na Renderu sve poslovne podatke, privitke, ključeve i korisnike trajno čuva PostgreSQL na Neonu. Poslužitelj se spaja preko `DATABASE_URL`, bez zamjenske lokalne baze. [Detaljne upute](RENDER-NEON.md).

Lokalni razvoj i Oracle Compose bez `DATABASE_URL` koriste SQLite. U produkciji izvan Rendera taj način rada treba izričito uključiti s `SPL_STORAGE=sqlite`. Priloženi Compose već ima tu postavku. Zadane mape su `portal-data` i `preview-data`. Varijabla `SPL_DATA` mijenja putanju. Svaki način rada treba vlastitu mapu. Baza također sadrži datoteke, privatni VAPID ključ i sažetke lozinki. Čuvajte je na trajnom zaštićenom disku izvan mape `public`. Za sigurnosnu kopiju upotrijebite SQLite backup ili nakon urednog zaustavljanja kopirajte cijelu mapu. Prije stvarne uporabe provjerite obnavljanje kopija i prava pristupa.

Poslužitelj koristi `HOST` i `PORT`. Zadane vrijednosti su `127.0.0.1` i `3000`. Za HTTPS koristite pouzdani obrnuti proxy koji prosljeđuje protokol u zaglavlju `X-Forwarded-Proto` i prihvaća prijenose do 20 MB. Za kontakt push usluge postavite `SPL_PUSH_CONTACT` na valjani HTTPS URL ili mailto adresu.

Službeni logotip preuzet je s [web-stranice SPL Projects](https://splprojects.hr/wp-content/uploads/2024/09/Logo-SPL.png). Licencije za font Manrope i ikone Lucide nalaze se u mapi `public`.
