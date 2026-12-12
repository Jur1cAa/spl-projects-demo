# SPL Projects na Oracle Cloud Computeu

Instalacija je za jedan virtualni poslužitelj i jednu SQLite bazu. U paketu su portal, Dockerfile, Compose, Caddy za HTTPS, skripte i testovi. U njemu nema poslovne baze, stvarnih korisnika, lozinki, fotografija ni VAPID ključeva privatnog pregleda. Novi portal počinje prazan. Upute za rad su u [README.md](README.md).

## 1. Pripremite poslužitelj

- U OCI Compute odaberite Ubuntu 24.04 LTS na x86-64 ili ARM64. Provjera je provedena u Dockeru na x86-64. Praktično polazište je 2 vCPU, 4 GB RAM-a i 40 GB trajnog diska. Pratite slobodan prostor zbog fotografija i dokumenata. Provjerite trošak resursa kod Oraclea.
- Poslužitelju dodijelite javnu IP adresu, po mogućnosti rezerviranu. Usmjerite A zapis svoje domene na tu adresu. AAAA zapis objavite samo ako se poslužitelju stvarno može pristupiti preko IPv6. Potrebna je javna podmreža s internetskim pristupom.
- U OCI mrežnim pravilima (NSG ili sigurnosni popis) i vatrozidu sustava omogućite dolazni TCP 80 i 443 za portal. SSH na 22 ograničite na vlastitu administratorsku adresu. Port 3000 koristi samo Dockerova interna mreža. Za preuzimanje paketa, certifikate i Web Push omogućite izlazni pristup internetu, uključujući DNS te HTTP i HTTPS.
- Na poslužitelj instalirajte [Docker Engine s dodatkom Compose za Ubuntu](https://docs.docker.com/engine/install/ubuntu/). Koristite aktualni Compose v2 s opcijom `--wait` i Docker BuildKit. Za ostale alate pokrenite sljedeće naredbe.

```bash
sudo apt update
sudo apt install -y unzip openssl
sudo docker version
sudo docker compose version
```

Provjerite da su portovi 80 i 443 slobodni i da na tom računalu već ne postoji drugi Compose projekt naziva `spl-projects`. Aplikacija se poslužuje na korijenu vlastite domene.

## 2. Prenesite ZIP i pokrenite instalaciju

Na svom računalu, u mapi s preuzetim ZIP-om, zamijenite putanju privatnog SSH ključa i IP adresu.

```bash
scp -i /put/do/kljuca SPL-Projects-Oracle.zip ubuntu@IP_ADRESA:~/
ssh -i /put/do/kljuca ubuntu@IP_ADRESA
```

Nakon prijave na novi poslužitelj pokrenite sljedeće naredbe.

```bash
mkdir -m 700 spl-projects
unzip SPL-Projects-Oracle.zip -d spl-projects
cd spl-projects
sudo bash setup.sh
```

Upišite naziv domene bez protokola i putanje, npr. `portal.primjer.hr`, te valjanu adresu e-pošte za certifikat i kontakt Web Pusha. Caddy automatski traži i obnavlja TLS certifikat. Kod prve instalacije skripta upisuje postavke u zaštićeni `.env` i ispisuje nasumično generiranu početnu lozinku. Ako prva instalacija zastane, ispravite problem pa ponovite naredbu. Početna lozinka nalazi se pod `SPL_INITIAL_PASSWORD` u `.env` i vrijedi samo do prve promjene. Nemojte dijeliti tu datoteku.

1. Otvorite portal preko HTTPS-a u pregledniku. Prijavite se kao `admin` i odmah postavite vlastitu novu lozinku.
2. U **Zaposlenici** dodajte direktora s nadimkom i ključem mu postavite privremenu lozinku. Direktor se prijavljuje svojim nadimkom i lozinkom i ima financijske ovlasti. Administrator se ne vodi kao zaposlenik.
3. Dodajte voditelje i radnike. Svakoj osobi dodijelite zasebnu prijavu. Provjerite prikaz uloga s izmišljenim podacima prije unosa stvarnih podataka.
4. Prvo provjerite jedno gradilište, raspored za dva dana, sate, VTR, obavijesti i dokumente. Prije uporabe ponuda provjerite podatke tvrtke. Portal evidentira račune izdane drugdje. Ne izdaje eRačune.

## 3. Instalirajte na mobitel i provjerite obavijesti

Otvorite konačnu HTTPS adresu u samom pregledniku. Odaberite **Instaliraj aplikaciju** na prijavi ili pod **Moj račun**.

- Na Androidu upotrijebite Chrome i, po potrebi, izbornik **Dodaj na početni zaslon → Instaliraj**.
- Na iPhoneu otvorite Safari pa **Dijeli → Dodaj na početni zaslon**. Uključite otvaranje kao web-aplikacije ako postoji taj izbor. Za Web Push treba iOS ili iPadOS 16.4 ili noviji. Pokrenite aplikaciju preko dodane ikone.
- Prijavite se vlastitim računom, otvorite zvonce, odaberite **Uključi push obavijesti**, dopustite obavijesti te odaberite **Testiraj**. Provjerite primitak na uređaju i nakon zatvaranja aplikacije. U drugom računu isprobajte izmjenu dana rada. Dodir obavijesti otvara zvonce s detaljima za prijavljenog korisnika.

Ključevi za Web Push nastaju u bazi, zasebno za novu instalaciju. Uređaji s privatnog pregleda trebaju se ponovno pretplatiti na svojoj novoj domeni. Odjava, istek prijave ili promjena lozinke prekidaju dostavu te sesije. Za čitanje i spremanje potrebna je mreža. Stranica bez veze prikazuje uputu za ponovni pokušaj.

## 4. Održavanje i kopije

Iz mape projekta provjerite rad i napravite sigurnosnu kopiju.

```bash
sudo docker compose ps
sudo docker compose logs --tail=80 portal caddy
sudo bash backup.sh
```

Skripta radi SQLite kopiju bez zaustavljanja rada, provjerava integritet i sprema datoteku te SHA-256 u mapu `backups/`. Baza uključuje privitke, lozinke u obliku sažetaka, sesije i privatne ključeve. Kopije držite šifrirane izvan poslužitelja, ograničite pristup i redovito provjeravajte obnovu. Dogovorite automatsku dnevnu kopiju i razdoblje čuvanja. Skripta sama ne zakazuje kopiranje. Čuvajte i `.env` odvojeno od javnih datoteka.

Za nadogradnju napravite kopiju i spremite dosadašnju inačicu koda. Raspakirajte novi paket u zasebnu mapu. Sačuvajte zaštićeni `.env`, isti naziv projekta i trajne Docker volumene. Pokrenite `sudo bash setup.sh` u novoj mapi nakon prijenosa `.env`. Podaci ostaju u volumenu `spl-projects_portal_data`. Nemojte pokretati `docker compose down -v` niti brisati volumene.

**Oporavak** najprije isprobajte na odvojenoj, nejavnoj instanci s praznim volumenom. Provjerite kontrolni zbroj iz mape projekta naredbom `sudo sha256sum -c backups/IME.sqlite.sha256`. Zaustavite oba servisa, osigurajte kopiju dotadašnjeg volumena i obnovite provjerenu datoteku kao `/data/portal.sqlite` u praznom volumenu portala, bez starih `-wal` i `-shm` datoteka. Korisnik spremnika `node` (UID i GID 1000) mora imati pravo pisanja u mapu i bazu. Ponovno pokrenite servise i provjerite prijavu, uloge i privitke. Lozinke vraćene kopije ostaju na snazi.

Ako HTTPS ne radi, provjerite A i AAAA zapise, pristup portovima, mrežna pravila i zapise Caddyja. Za kvar generiranja PDF-a provjerite memoriju i zapise servisa `portal`. Ako nema obavijesti, najprije provjerite dozvolu uređaja, prijavu, izlazni HTTPS i test pod zvoncem. Vanjska dostava i javni certifikat provjeravaju se na stvarnoj domeni.
