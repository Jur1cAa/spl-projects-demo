#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
docker compose version >/dev/null
docker info >/dev/null
new=0
if [[ ! -f .env ]]; then
  read -rp "Domena portala (npr. portal.primjer.hr) " domain
  read -rp "E-pošta za TLS i push " email
  [[ "$domain" =~ ^([a-zA-Z0-9][a-zA-Z0-9-]*\.)+[a-zA-Z]{2,}$ ]] || { echo "Upišite naziv domene bez https ili putanje."; exit 1; }
  [[ "$email" =~ ^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$ ]] || { echo "Provjerite adresu e-pošte."; exit 1; }
  secret=$(openssl rand -hex 18)
  printf 'SPL_DOMAIN=%s\nSPL_EMAIL=%s\nSPL_INITIAL_PASSWORD=%s\n' "$domain" "$email" "$secret" >.env
  new=1
fi
chmod 600 .env
docker compose config -q
docker compose up -d --build --wait --wait-timeout 180
if [[ "$new" = 1 ]]; then
  printf 'Otvorite https://%s/ i prijavite se kao admin.\nPrivremena lozinka %s\nOdmah promijenite lozinku.\n' "$domain" "$secret"
else
  printf 'Portal je pokrenut s postojećim postavkama. Prva privremena lozinka je u .env i vrijedi samo do prve promjene.\n'
fi
docker compose ps
