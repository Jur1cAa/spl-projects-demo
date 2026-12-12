# SPL Projects · Nadimci i uklanjanje zaposlenika

## Prije nadogradnje na Renderu

1. Provjerite možete li se prijaviti kao `admin`. Taj račun ostaje isti. Nakon nadogradnje prvo se prijavite kao administrator i dodijelite nadimak direktoru. Direktor zatim može dodijeliti nadimke ostalim zaposlenicima.
2. Prije promjena u GitHubu napravite provjerenu sigurnosnu kopiju postojeće SQLite baze s privitcima. Spremite je zaštićeno izvan servisa. Automatski deploy može početi odmah nakon commita. Ako baza nije na trajnom disku, prvo sačuvajte podatke. Promjena diska ili ponovno pokretanje može učiniti dosadašnju bazu nedostupnom.
3. Na postojećem Render Web Serviceu zadržite isti disk i njegovu putanju. Zadana Docker konfiguracija koristi `/data/portal.sqlite` na trajnom disku montiranom na `/data`. Ako ste promijenili `SPL_DATA`, zadržite dosadašnju vrijednost i provjerite da je unutar trajnog diska. Nema novih obveznih varijabli.
4. Raspakirajte ZIP i prenesite sadržaj u postojeći repozitorij na granu koju Render prati. Sačuvajte strukturu mape `public`. U korijenu ostaju `Dockerfile`, `package.json`, `server.js` i ostale datoteke. Nemojte prenositi bazu ili `.env`. Prije commita usporedite eventualne vlastite izmjene na poslužitelju s ovom inačicom.
5. Kod postojećeg Docker servisa ostavite Docker Command prazan. Ako automatsko postavljanje nije uključeno, odaberite **Manual Deploy → Deploy latest commit**. Za Oracle Cloud slijedite [ORACLE.md](ORACLE.md).
6. Nakon pokretanja provjerite ima li u portalu prethodnih zaposlenika i sati. Ako se prikaže prazna baza, zaustavite unos i provjerite disk i putanju. Ponovno učitajte portal na uređajima kako bi se učitalo novo sučelje.

## Dodjela nadimaka

- **Postojeći zaposlenik** ima oznaku **Nedostaje nadimak** dok mu direktor ili administrator ne upiše nadimak. U **Zaposlenici** odaberite olovku, ispunite **Nadimak za prijavu** i spremite. Dosadašnja lozinka ostaje važeća. E-pošta se više ne prihvaća za prijavu. Ne stvarajte duplikat zaposlenika.
- **Novi zaposlenik** dobiva jedinstven nadimak i privremenu lozinku. Za lozinku odaberite ključ. Podatke za prijavu predajte zaposleniku privatno. Prilikom prve prijave zaposlenik sam mijenja privremenu lozinku.
- Nadimak ima od 3 do 32 znaka. Počinje slovom ili brojkom i može sadržavati točku, crticu ili donju crtu. Velika i mala slova smatraju se istima. `admin` je rezerviran za administratora. Nadimak nije lozinka.
- Zaposlenik vidi samo svoj nadimak u **Moj račun**. Uprava ga uređuje u **Zaposlenici**. Nadimak ne ulazi u kontakte, izvještaje ni obavijesti. E-pošta je neobavezna i služi isključivo za kontakt.
- Kod promjene postojećeg nadimka drugoj osobi, zaposlenik se odjavljuje i ponovno prijavljuje novim nadimkom i postojećom lozinkom.

## Kad zaposlenik odlazi

1. Provjerite današnje sate i upišite ih prije uklanjanja. Odaberite **Zaposlenici → olovka → Ukloni zaposlenika**.
2. Za glavnog voditelja ili zaduženo vozilo odaberite tko preuzima zaduženja. Možete ih ostaviti nedodijeljenima i naknadno urediti na gradilištu ili vozilu.
3. Potvrdite uklanjanje. Korisnik gubi pristup portalu, financijskim ovlastima i push obavijestima na svim uređajima. Nestaje iz kontakata i aktivnih ekipa. Brišu se budući rasporedi i današnji raspored bez evidentiranih sati. Otvoreni osobni zahtjevi na čekanju se poništavaju. Narudžbe materijala za gradilišta ostaju.
4. Ime i radno mjesto ostaju uz povijesne zapise, uključujući sate i izvještaje. To nije potpuno brisanje osobnih podataka. Za privremenu zabranu prijave odaberite **ključ → Onemogući pristup**.
5. Direktor i administrator mogu ukloniti radnike i voditelje. Direktora može ukloniti administrator. Nema uklanjanja vlastitog računa ni administratorskog računa.
