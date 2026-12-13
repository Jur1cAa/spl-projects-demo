#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p backups
file="backups/SPL-$(date -u +%Y%m%d-%H%M%S).sqlite"
test ! -e "$file"
docker compose exec -T portal node --input-type=module <<'JS' >"$file.part"
import { DatabaseSync,backup } from 'node:sqlite'
import { createReadStream, unlinkSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { randomUUID } from 'node:crypto'
if (process.env.DATABASE_URL) throw Error('Ovaj alat je namijenjen samo SQLite bazama. Za PostgreSQL koristi pg_dump.')
const dest = '/tmp/' + randomUUID() + '.sqlite'
const db = new DatabaseSync('/data/portal.sqlite',{readOnly:true})
try {
 await backup(db,dest)
 const check=new DatabaseSync(dest,{readOnly:true})
 if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Provjera baze nije prošla.')
 check.close()
 await pipeline(createReadStream(dest),process.stdout)
} finally {
 db.close()
 unlinkSync(dest)
}
JS
test -s "$file.part"
mv "$file.part" "$file"
sha256sum "$file" > "$file.sha256"
printf 'Kopija spremljena u %s\n' "$file"
