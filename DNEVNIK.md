# SPL Projects · Pristup dnevnicima

- **Radnik** nema Dnevnik u izborniku, rasporedu ni profilu. Ne može čitati, dodavati, uređivati ni brisati zapise. Njegovi prijašnji zapisi ostaju sačuvani za direktora i administratora.
- **Voditelj** otvara **Moj račun → Moj dnevnik** ili **Gradilišta → Moj dnevnik**. Vidi i briše samo vlastite zapise. To vrijedi i kad s drugim voditeljem radi na istom gradilištu.
- **Direktor i administrator** pod **Moj račun → Svi dnevnici** vide sve zapise za odabrani datum, uključujući zapise bez gradilišta i ranije zapise radnika. Pod **Gradilišta → Dnevnik** vide zapise odabranog gradilišta. Mogu obrisati pogrešan zapis uz potvrdu. Tekst i stavke uređuje autor dok ima pristup i dok je gradilište aktivno.

Samo direktor i administrator primaju obavijesti o tuđim unosima u Dnevnik. Stare obavijesti o tuđim dnevnicima više se ne prikazuju voditeljima. Ostale obavijesti i SPL ikone ostaju iste.

## Nadogradnja postojećeg Render servisa s Neonom

Ove upute vrijede ako aplikacija već koristi Neon i u njoj vidiš svoje zaposlenike. Paket sadrži cijelu aplikaciju, bez poslovnih podataka i pristupnih ključeva.

1. Prije promjena u Neonu napravi sigurnosnu kopiju postojeće baze ili zasebnu granu s trenutnim podacima. Zabilježi i trenutnu verziju koda na Renderu. Ako nedostaju podaci koje očekuješ, prvo provjeri s kojom je granom i bazom servis povezan.
2. U **Render → tvoj servis → Environment** zadrži isti `DATABASE_URL` i postavke za push. Nakon dovršene prve instalacije ukloni `SPL_INIT_EMPTY` i `SPL_INITIAL_PASSWORD` ako su još postavljeni. Nema novih varijabli za ovu nadogradnju. Ne pokreći ponovno uvoz stare baze.
3. Raspakiraj ZIP na računalu. Na GitHubu u istu mapu prethodne inačice prenesi sadržaj, uključujući cijelu mapu `public`. Provjeri da su `model.js`, `server.js`, `package.json` i `Dockerfile` na istom mjestu kao prije. Važno je prenijeti i `model.js` jer poslužitelj u toj datoteci provjerava ovlasti. Nemoj prenositi `.env`, kopije ni ključeve. Spremi promjene na granu koju prati Render tek kad želiš pokrenuti objavu.
4. Zadrži dosadašnje okruženje. Za **Docker** ostavi **Docker Command** prazan. Za **Node 24** koristi **Build Command** `npm ci` i **Start Command** `node server.js`. Za izradu PDF-a potreban je Chromium koji je uključen u Dockerfile. Ako automatska objava nije uključena, odaberi **Manual Deploy → Deploy latest commit**.
5. Kad servis postane **Live**, provjeri `/healthz` na svojoj domeni. Trebaš dobiti `{"ok":true}`. Prijavi se postojećim nadimkom i lozinkom. Provjeri zaposlenike, ranije sate, jedan privitak i ponude. Zatvori i ponovno otvori instaliranu aplikaciju. Za redoviti Renderov Health Check koristi `/livez`.

Za ovu nadogradnju nema promjene strukture baze. Ako se prikaže prazna baza ili pogreška povezivanja, obustavi unose i provjeri izvornu Neon granu, naziv baze i `DATABASE_URL`. Nemoj ponovo uključiti `SPL_INIT_EMPTY`. Za povratak na stariji kod prije vraćanja provjeri nove unose i kopiju baze. Povratak na stariju inačicu vratio bi i prethodne ovlasti za Dnevnik.

## Dnevnik na mobitelu

Voditelj otvara **Moj dnevnik**, odabire datum i pritisne **Novi zapis**. Može ući i iz detalja dana u rasporedu. Odabire svoje gradilište ili **Bez gradilišta**, piše opis dana pa po potrebi koristi **Dodaj rad** i **Dodaj materijal**. Primjer jednog zapisa za prizemlje je sljedeći.

| Vrsta | Opis | Količina |
| --- | --- | ---: |
| Rad | Štemanje kutija | 20 kom |
| Rad | Gipsanje kutija | 20 kom |
| Materijal | Kabel 3 × 2,5 | 100 m |

Jedna osoba za svaki datum i gradilište ima jedan zapis s najviše 50 stavki. Može ga dopuniti olovkom i ukloniti pojedinu stavku. Dovoljan je i sam opis. Zapisi ne povećavaju sate, troškove ni naručene količine. **Ostali dani** otvaraju ranije zapise.

## Raspored, dokumenti i vozilo

- U **Gradilišta → Raspored i sati** izaberi prošli, današnji ili budući datum. Glavni voditelj i uprava mogu odabrati radnika ili direktora kroz **Dodaj zaposlenika**, a drugog voditelja i kroz **Dodaj voditelja**. Ispomoć vrijedi za odabrani dan. Glavni voditelj ostaje isti.
- Sati se mogu upisati prilikom dodavanja ili naknadno olovkom. Unos `7,5` znači 7 sati i 30 minuta. Budući sati prikazuju se kao planirani i automatski ulaze u zbroj odrađenih sati na odabrani datum po zagrebačkom vremenu, osim za odsutnosti. Ako želiš naknadnu potvrdu, ostavi sate prazne do završetka rada.
- Premještaj vrijedi samo za izabrani dan. Prethodno odrađeni sati ostaju na starom gradilištu, a kod budućeg premještaja novi plan zamjenjuje stari. Odsutnost i dalje sprječava dodjelu. Za aktivna gradilišta ukinuto je ograničenje od mjesec dana.
- Voditelj na svojem aktivnom gradilištu može priložiti dokument i ukloniti vlastiti prilog. U **Vozilo** uređuje podatke zaduženog vozila, kilometražu, registraciju, servis, rokove, napomene i status kvara. Dodavanje vozila i promjena zaduženja ostaju upravi.

## Brisanje i lozinke

- Košarica ili **Obriši** otvara potvrdu. Radnik i voditelj mogu ukloniti vlastite zahtjeve, uključujući već obrađene. Odsutnost koju je izravno upisala uprava uklanja uprava. Nakon brisanja odsutnosti ponovno se računaju prethodno evidentirani sati.
- Voditelj može obrisati vlastitu narudžbu na svojem gradilištu ili jednu njezinu stavku. Uprava upravlja svim narudžbama i zahtjevima. Brisanje u portalu ne otkazuje narudžbu kod dobavljača.
- Voditelj može ukloniti vlastiti zapis dnevnika, a direktor i administrator mogu ukloniti bilo koji zapis. Dostupno je i brisanje bilješki, VTR-ova i prijava kvarova u okviru ovlasti.
- U **Financijama** direktor i korisnici s dodijeljenim pravom uređivanja mogu ukloniti ponude pojedinačno ili skupno, ručne evidencije računa, partnere, stavke cjenika, poruke i priloge. Plaćanja se mogu poništiti. Kod brisanja plaćenog računa posebno se potvrđuje poništavanje povezanih plaćanja. Ranije izdane račune i troškove iz stare verzije može ukloniti iz evidencije samo direktor.
- Nakon brisanja ponude broj ostaje zauzet. Zaštićeni izvornici numeriranih dokumenata i evidencija promjena ostaju u bazi. Brisanje interne evidencije nema učinka na izdane eRačune u vanjskom sustavu. Običan radnik nema pristup Financijama.
- Lozinke računa mogu imati 8 do 128 znakova. Možeš potvrditi dosadašnju lozinku. Za promjenu u profilu i dalje treba znati trenutnu. Za prvu inicijalizaciju sasvim nove baze ostaje zasebno pravilo od najmanje 16 znakova. Preporučujemo dugu, jedinstvenu lozinku.

## Provjera na probnim podacima

`npm test` provjerava pravila, ovlasti i izračune. `npm run check:diary` i `npm run check:finance` koriste Chromium na odvojenim probnim bazama. `npm run check:postgres` koristi poseban lokalni PostgreSQL za testove prijenosa, restarta, brisanja i očuvanja privitaka. Za ovu provjeru nikad ne koristi produkcijsku vezu.
