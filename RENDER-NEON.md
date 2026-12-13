# SPL Projects na Renderu i Neonu

**Prvo sačuvajte podatke koji su još dostupni.** Dok kopija nije na vašem računalu, nemojte pokretati Restart, mijenjati servis ili plan, dodavati disk ni slati kod na granu koja automatski pokreće Deploy. Zamolite kolege da do završetka prijenosa ne upisuju promjene. Ostavite servis pokrenut.

## 1. Pronađite i sačuvajte staru bazu

Stara verzija u `storage.js` otvara `portal.sqlite` u mapi `SPL_DATA`. U Dockeru je zadana puna putanja `/data/portal.sqlite`. Kod izravnog pokretanja naredbom `node server.js` bez te varijable radi se o `portal-data/portal.sqlite` unutar radne mape aplikacije. Provjerite **Render → Web Service → Environment** i **Disks**. Samo putanja unutar montiranog trajnog diska preživljava zamjenu instance.

Stari kod pri pokretanju stvara tablice koje nedostaju. Kad nema retka stanja, upisuje početno stanje i administratora. Ako nedostaju ključevi za push, generira ih. Na privremenom disku Render nakon restarta ili deploya može dobiti potpuno praznu mapu. Aplikacija tada izgleda kao nova instalacija.

Zaposlenici, gradilišta, sati i ostali poslovni zapisi nalaze se u tablici `state`. Fotografije i dokumenti su u `uploads`, a financije, privitci i prilagođeni logotip u `fin_data` i `fin_blobs`. Ista baza sadrži i račune za prijavu, nadimke, ključeve za push i dnevnik. Nema zasebne mape s korisničkim privitcima.

**Ako već imate ispravnu kopiju**, sačuvajte original na sigurnome. Za prijenos koristite drugu kopiju. Ako imate skup `portal.sqlite`, `portal.sqlite-wal` i `portal.sqlite-shm`, držite ih zajedno pod izvornim nazivima. Za aktivnu bazu potrebna je usklađena kopija opisana u nastavku.

### Ako imate Shell na trenutačnoj instanci

U Render Dashboardu otvorite postojeći servis i **Shell** na aktivnoj instanci. Nemojte koristiti privremenu instancu. Uđite u radnu mapu stare aplikacije. Ako je stari servis pokrenut u Dockeru iz paketa, to je `/app`. Pokrenite sljedeći blok u cijelosti. Koristi Node.js s podrškom za `node:sqlite.backup`, primjerice Node 24. Izvor se otvara samo za čitanje. Skripta ne ispisuje osobne podatke, ključeve ili lozinke.

```bash
umask 077
node --input-type=module <<'JS'
import { DatabaseSync, backup } from 'node:sqlite'
import { resolve } from 'node:path'
import { mkdtempSync, createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
const file = resolve(process.env.SPL_DATA || 'portal-data', 'portal.sqlite')
console.log('Izvor', file)
const src = new DatabaseSync(file, { readOnly: true })
const dest = mkdtempSync('/tmp/spl-backup-') + '/portal.sqlite'
await backup(src, dest)
src.close()
const db = new DatabaseSync(dest, { readOnly: true })
if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('Neispravna kopija')
const state = JSON.parse(db.prepare('SELECT body FROM state WHERE id=1').get().body)
console.log('Zaposlenici', state.people.length, 'Gradilišta', state.sites.length, 'Dokumenti i slike', state.files?.length || 0)
db.close()
const h = createHash('sha256')
for await (const chunk of createReadStream(dest)) h.update(chunk)
console.log('Kopija OK', dest, 'SHA256', h.digest('hex'))
JS
```

Provjerite odgovaraju li brojevi očekivanima. Ako skripta ne nalazi bazu, nemojte je stvarati. Provjerite radnu mapu i `SPL_DATA`. Ako piše nula, a očekujete zaposlenike, potražite drugu kopiju. Nemojte prenositi praznu preko potrebne evidencije.

**Odmah preuzmite kopiju iz /tmp.** I ta je mapa privremena. Dodajte svoj javni SSH ključ u Render **Account Settings → SSH Public Keys**. U **Connect → SSH** kopirajte dio oblika `srv-…@ssh.…render.com`. Na svome računalu u novoj privatnoj mapi pokrenite sljedeću naredbu s točnim korisnikom, poslužiteljem i ispisanom putanjom kopije.

```bash
scp -s ID_SERVISA@ssh.REGION.render.com:/tmp/spl-backup-XXXXXX/portal.sqlite ./spl-backup.sqlite
```

Moderni OpenSSH već koristi SFTP pa ako `-s` nije podržan, izostavite ga na aktualnoj verziji. Ako imate više instanci, nakon ID-a servisa dodajte crticu i oznaku iste instance od pet znakova prema [Renderovim SSH uputama](https://render.com/docs/ssh). Provjerite svaku instancu s mogućim različitim podacima. Različite kopije traže zasebnu usporedbu. Skripta ih ne spaja.

Na Windowsu usporedite `Get-FileHash .\spl-backup.sqlite -Algorithm SHA256` s ispisom iz Shella. Na Linuxu koristite `sha256sum spl-backup.sqlite`, a na macOS-u `shasum -a 256 spl-backup.sqlite`. Sačuvajte provjerenu kopiju i izvan računala, šifrirano. Nemojte je staviti u GitHub ili u mapu `public`.

### Ako je servis na besplatnom planu bez pristupa Shellu

[Render Free](https://render.com/docs/free) nema Shell, SSH ni trajni disk. Ako podaci još postoje, odmah sačuvajte izvještaje, popise i dostupne dokumente kroz portal i obratite se Render podršci prije bilo kakve izmjene. Prelazak na drugi plan može zamijeniti instancu. Ručno preuzeti dokumenti i CSV sami po sebi nisu kopija cijele baze. Ako prethodna instanca više ne postoji, provjerite stare lokalne kopije i dostupne snimke trajnog diska. Bez sačuvanog izvora izgubljene podatke nije moguće vratiti ovim ažuriranjem.

## 2. Pripremite Neon

1. U [Neon Console](https://console.neon.tech/) odaberite **New Project**, primjerice `spl-projects`, PostgreSQL 17 ili noviji i regiju blizu Rendera. Ako koristite Frankfurt, odaberite europsku regiju Frankfurt. Za SPL je praktična zasebna baza u zasebnom projektu.
2. U **Connect** provjerite granu, bazu i ulogu. Za prvi prijenos odaberite vlasnika te baze koji može stvarati shemu. Možete koristiti zadanu bazu i vlasnika novog projekta. Nemojte ručno stvarati tablice ili shemu `spl_projects`.
3. Isključite **Connection pooling** i kopirajte izravni **Connection string** za jednokratni prijenos. Poslije ga ponovno uključite i kopirajte adresu s `-pooler` za Render. Obje veze moraju voditi na **istu granu, istu bazu i istu ulogu**. Sačuvajte cijeli niz, uključujući TLS parametre koje Neon prikazuje, poput `sslmode=require` i `channel_binding=require`.
4. Adresa u sebi ima lozinku. Čuvajte je u upravitelju lozinki ili u Renderovoj tajnoj varijabli. Ne lijepite je u razgovor, kod, javni terminalski zapis ni Git. Ako je izložena, promijenite lozinku uloge u Neonu i ažurirajte Render.

## 3. Prenesite podatke jednom

### A. Imate kopiju na računalu

Raspakirajte ZIP. U mapi u kojoj su `package.json`, `migrate.js` i `server.js` otvorite terminal. Instalirajte Node.js 24 LTS. Kopiju stavite izvan repozitorija, primjerice u mapu iznad mape aplikacije. Naredbe ispod koriste takav raspored.

**Windows PowerShell 7** traži vezu u skrivenom upitu. Po potrebi prilagodite putanju kopije.

```powershell
npm ci
$env:DATABASE_URL = Read-Host "Neon direct connection string" -MaskInput
try {
  node migrate.js "..\spl-backup.sqlite"
} finally {
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
}
```

**Linux i macOS, u Bashu** koriste isti izravni niz veze.

```bash
npm ci
read -r -s -p 'Neon direct connection string: ' DATABASE_URL
echo
export DATABASE_URL
node migrate.js ../spl-backup.sqlite
unset DATABASE_URL
```

Nastavite tek kad piše **Prijenos u PostgreSQL je potvrđen**. Pregledajte brojeve redaka tablica. Tablica `state` ima jedan zajednički redak za sve zaposlenike. Broj zaposlenika zasebno provjerite u koraku 5.

Prijenos otvara SQLite samo za čitanje. Provjerava integritet, povezanost privitaka, broj redaka i SHA-256 sadržaja pri prijenosu. Ako provjera ne prođe, transakcija se poništava. Ako odredište već ima SPL podatke, prijenos se odbija. U slučaju gubitka veze neposredno pri potvrdi prvo provjerite stanje u Neonu. Ne brišite shemu. Ako ste slučajno pokrenuli novu praznu instalaciju, upotrijebite drugu praznu bazu za prijenos i prije prebacivanja usporedite obje evidencije.

### B. Stara baza postoji na trajnom Render disku

I ovdje prije promjene napravite kopiju iz koraka 1. Možete upotrijebiti prijenos A. Ako ga preskočite, ostavite isti disk montiran na istoj putanji te zadržite `SPL_DATA`. Pri prvom pokretanju s `DATABASE_URL` i bez postojeće SPL sheme nova verzija prenosi dostupni `portal.sqlite`. Za velike baze sigurnije je unaprijed provesti A kako se ne bi prekoračilo vrijeme za pokretanje servisa. Nakon uspješnog prijenosa svako iduće pokretanje koristi PostgreSQL i ostavlja SQLite na miru.

### C. Samo ako želite krenuti potpuno ispočetka

Ako ste provjerili da nema kopije koju treba spasiti i želite praznu instalaciju, u koraku 4 uz `DATABASE_URL` postavite `SPL_INIT_EMPTY` na `1` i `SPL_INITIAL_PASSWORD` na novu nasumičnu lozinku od 16 do 128 znakova. Upraviteljem lozinki generirajte barem 24 slučajna znaka. Prijavite se kao `admin` i odmah promijenite lozinku. Zatim uklonite obje početne varijable i ponovno pokrenite servis uz isti `DATABASE_URL`. Ako postoji dostupna lokalna baza, prijenos ima prednost. Ove varijable ne mijenjaju postojeću administratorsku lozinku.

## 4. Postavite Render i objavite tek kad ste spremni

U **Render Dashboard → postojeći Web Service → Environment → Edit** unesite vrijednosti bez dodatnih navodnika. Dok pripremate kod, odaberite **Save only**. To čuva nove postavke za sljedeći deploy. Ako postoji automatski deploy, nakon sigurnosne kopije možete ga privremeno isključiti do završetka svih postavki.

| Naziv | Što upisati |
| --- | --- |
| `DATABASE_URL` | Obvezno. Cijeli Neon pooled connection string iz koraka 2. |
| `NODE_ENV` | `production`. Dockerfile već postavlja tu vrijednost. |
| `HOST` | `0.0.0.0`. Dockerfile to već postavlja. |
| `PORT` | Prepustite Renderu. Aplikacija čita dodijeljeni port. |
| `SPL_PUSH_CONTACT` | Neobavezno. Zadržite valjani kontakt za push, primjerice `mailto:` s adresom firme. |
| `SPL_DATA` | Za prvi automatski prijenos B sačuvajte dosadašnju putanju mape. Docker koristi `/data`. Nakon prijenosa za rad s Neonom nije potrebna. |
| `SPL_INIT_EMPTY` i `SPL_INITIAL_PASSWORD` | Izostavite ako uvozite postojeću bazu. Obje su potrebne samo za novu praznu instalaciju C. |

Nemojte uključivati `SPL_STORAGE=sqlite` na Renderu. Ne treba poseban Render disk za PostgreSQL ni zasebno spremište dokumenata. Zadržite stari disk i kopije za oporavak.

**Postavke za Docker** u **Settings → Build & Deploy** odgovaraju verziji s Chromiumom za izradu PDF-a.

- Runtime je **Docker**. Root Directory je prazan ako je `Dockerfile` u korijenu repozitorija. Inače unesite točnu podmapu s njim.
- Dockerfile Path je `./Dockerfile` i Docker Build Context Directory je `.` u odnosu na root servisa.
- **Docker Command ostavite prazan**. Dockerfile izvršava `node server.js`.
- **Health Check Path** postavite na `/livez`. Servis otvara port tek nakon uspješne pripreme baze. Ta ruta provjerava proces bez stalnog buđenja Neona. Za ručnu provjeru stvarne veze s bazom otvorite `/healthz`.
- Ako je postojeći runtime **Node**, koristite Node 24, **Build Command** `npm ci` i **Start Command** `node server.js`. Za PDF treba instalirani Chromium i njegova putanja u `SPL_CHROMIUM`. Docker to već uključuje. Python i `requirements.txt` nisu dio projekta.

Prenesite raspakirani sadržaj u postojeći repozitorij. U istoj mapi trebaju biti `package.json`, `package-lock.json`, `server.js`, `database.js`, `postgres.js`, `storage.js`, `migrate.js`, `Dockerfile` i ostatak paketa s mapom `public`. Izostavite `node_modules`, datoteke baze, kopije, `.env` i druge tajne. Nakon provjere izmjena napravite commit i push na spojenu granu, a ako je automatski deploy isključen, odaberite **Manual Deploy → Deploy latest commit**.

## 5. Provjera prije nastavka rada

1. U **Logs** potražite `Pohrana PostgreSQL · postojeća baza` nakon uvoza A ili `Pohrana PostgreSQL · prenesena SQLite baza` nakon automatskog uvoza B. Oznaka `prva instalacija` pripada praznoj instalaciji C. Ako veza nije valjana ili je odredište prazno bez dopuštenja, servis prekida pokretanje.
2. U Neon **SQL Editoru** na istoj grani i bazi pokrenite ovaj upit. Ispisuje samo brojeve, bez osobnih podataka.

```sql
SELECT jsonb_array_length(body::jsonb->'people') AS zaposlenici,
       jsonb_array_length(body::jsonb->'sites') AS gradilista,
       (SELECT count(*) FROM spl_projects.uploads) AS dokumenti_i_slike,
       (SELECT count(*) FROM spl_projects.fin_blobs) AS financijski_privitci
FROM spl_projects.state WHERE id = 1;
```

3. Na svojoj domeni otvorite `/healthz`. Očekujte `{"ok":true}`. Prijavite se postojećim računom. Usporedite zaposlenike, sate, gradilišta, financije i preuzmite poznati dokument. Ako ste prešli s vrlo stare inačice bez nadimaka, administrator najprije dodjeljuje nadimke u **Zaposlenicima**. Ne otvarajte dvostruke račune.
4. Tek nakon uspješne provjere i uz očuvanu kopiju odaberite **Restart Service**. Ponovno provjerite iste zapise i sadržaj dokumenta. U logu sad mora biti `postojeća baza`. Potom dopustite nove unose.
5. Kod neslaganja zadržite obje baze, obustavite unose i provjerite granu, naziv baze, ulogu i putanju izvora. Nemojte uključiti praznu instalaciju kao popravak. Nakon novih upisa u Neon stara SQLite kopija ih nema. Nemojte vraćati staru verziju aplikacije koja bi ponovno pisala u SQLite.

## Održavanje i ograničenja

Privitci se spremaju kao PostgreSQL `bytea`. Pojedini dokument ili slika gradilišta može imati do 20 MiB, a financijski privitak do 10 MiB uz posebna ograničenja za logotip. Pratite prostor i potrošnju u Neonu, posebice ako redovito dodajete fotografije. Kod velikog rasta razmotrite odvojenu objektnu pohranu.

Trajna pohrana ne zamjenjuje sigurnosne kopije. Provjerite Neonov **Restore window** prema svojem planu, dogovorite redovite šifrirane kopije pomoću `pg_dump` u custom formatu preko izravne veze i povremeno provjerite povrat u zasebnu bazu. Za lozinku koristite zaštićeni PostgreSQL password file ili skriveni upit alata. `backup.sh` vrijedi samo za SQLite u Oracle Composeu.

Za razvoj su dostupni `npm test` i `npm run check:finance` uz Chromium. Dodatna naredba `npm run check:postgres` traži `SPL_TEST_DATABASE_URL` isključivo za lokalni testni PostgreSQL s ovlasti stvaranja baza. Stvara odvojene testne baze s izmišljenim podacima. Za taj test koristite privremeni lokalni poslužitelj. Nikada ne unosite produkcijsku vezu.

Službene upute za [Renderove diskove i SCP](https://render.com/docs/disks), [postavke okruženja](https://render.com/docs/configure-environment-variables), [pristup Shellu](https://render.com/docs/ssh), [ograničenja besplatnih servisa](https://render.com/docs/free) i [Neonove veze](https://neon.com/docs/connect/connect-from-any-app).
