#!/usr/bin/env bash
# First-time (and safe to repeat) local setup. Usage: pnpm bootstrap [--seed]
set -euo pipefail
cd "$(dirname "$0")/.."

touch .env
chmod 600 .env
[ -z "$(tail -c1 .env)" ] || echo >> .env

add_env() { # add KEY=VALUE only if KEY is missing or empty; set values are never changed
  grep -q "^$1=." .env && return 0
  sed -i "/^$1=$/d" .env
  echo "$1=$2" >> .env
}
add_env DATABASE_URL postgres://app:app@localhost:5432/subscribers
add_env REDIS_URL redis://localhost:6379
add_env SMTP_HOST localhost
add_env SMTP_PORT 1025
add_env WEB_ORIGIN http://localhost:5173
add_env MFA_ENC_KEY "$(openssl rand -hex 32)"
add_env ADMIN_EMAIL admin@subscribers.local
add_env ADMIN_NAME "Master Admin"
add_env ADMIN_PASSWORD "Aa1!$(openssl rand -hex 8)"

mkdir -p api-framework/keys api-framework/drizzle
if [ ! -f api-framework/keys/jwt_private.pem ]; then
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out api-framework/keys/jwt_private.pem
  openssl pkey -in api-framework/keys/jwt_private.pem -pubout -out api-framework/keys/jwt_public.pem
fi

pnpm install
docker compose up -d --wait

[ -f api-framework/drizzle/meta/_journal.json ] || pnpm db:generate auth-init
pnpm db:migrate
pnpm admin:create
if [ "${1:-}" = "--seed" ]; then pnpm db:seed; fi

echo "Ready. Start the API with: pnpm dev:api  (admin login is in .env)"
