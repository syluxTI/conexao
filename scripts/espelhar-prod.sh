#!/usr/bin/env bash
#
# Espelha o banco de PRODUÇÃO no stack Supabase local (Docker).
#
# ⚠️  Traz dado real de RH para a sua máquina: denúncia anônima, NR-1
#     psicossocial, CPF/RG/dados bancários, plano de saúde. Os arquivos ficam
#     em supabase/espelho-prod/ e supabase/seed.sql — ambos gitignored.
#     Rode `npm run db:espelhar -- --limpar` quando terminar.
#
# Uso:
#   npm run db:espelhar                # espelha prod → local
#   npm run db:espelhar -- --so-dump   # baixa de prod, não mexe no local
#   npm run db:espelhar -- --conferir  # compara schema de prod x migrations
#   npm run db:espelhar -- --limpar    # apaga os dumps do disco
#
# A senha vem de $SUPABASE_DB_PASSWORD ou do prompt. É a mesma do secret
# SUPABASE_DB_PASSWORD do GitHub Actions; no Dashboard fica em
# Project Settings → Database → Database password.

set -euo pipefail

cd "$(dirname "$0")/.."

DIR_DUMP="supabase/espelho-prod"
CONTAINER="supabase_db_conexao-brl"
MODO="${1:-}"

msg()  { printf '\n\033[1;36m▸ %s\033[0m\n' "$*"; }
erro() { printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }
ok()   { printf '\033[1;32m  ✓ %s\033[0m\n' "$*"; }
aviso(){ printf '\033[1;33m⚠ %s\033[0m\n' "$*"; }

# --limpar ----------------------------------------------------------------
if [[ "$MODO" == "--limpar" ]]; then
  rm -rf "$DIR_DUMP" supabase/seed.sql
  ok "dumps e seed.sql removidos do disco"
  exit 0
fi

# Pré-condições -----------------------------------------------------------
docker info >/dev/null 2>&1 || erro "Docker não está rodando."
docker ps --format '{{.Names}}' | grep -q "^${CONTAINER}$" \
  || erro "Stack local parado. Rode 'npx supabase start' antes."

REF="$(cat supabase/.temp/project-ref 2>/dev/null || true)"
[[ -n "$REF" ]] || erro "Projeto não linkado (supabase/.temp/project-ref vazio)."

HOST="$(sed -E 's#.*@([^:/]+).*#\1#' supabase/.temp/pooler-url 2>/dev/null || true)"
[[ -n "$HOST" ]] || erro "Não achei o host do pooler em supabase/.temp/pooler-url."

# Senha -------------------------------------------------------------------
SENHA="${SUPABASE_DB_PASSWORD:-}"
if [[ -z "$SENHA" ]]; then
  read -rsp "Senha do banco de produção (${REF}): " SENHA; echo
fi
[[ -n "$SENHA" ]] || erro "Senha vazia."

# O --db-url do CLI exige a senha percent-encoded.
SENHA_ENC="$(SENHA="$SENHA" node -e 'process.stdout.write(encodeURIComponent(process.env.SENHA))')"

PROD_URL="postgresql://postgres.${REF}:${SENHA_ENC}@${HOST}:5432/postgres"

mkdir -p "$DIR_DUMP"

# --conferir: prod x migrations -------------------------------------------
if [[ "$MODO" == "--conferir" ]]; then
  msg "Baixando schema de produção"
  npx supabase db dump --db-url "$PROD_URL" -f "$DIR_DUMP/schema-prod.sql"
  msg "Gerando schema local a partir das migrations"
  npx supabase db dump --local -f "$DIR_DUMP/schema-local.sql"
  msg "Diferenças (local ← → prod)"
  if diff -u "$DIR_DUMP/schema-local.sql" "$DIR_DUMP/schema-prod.sql"; then
    ok "prod é idêntico ao que as 81 migrations produzem"
  else
    aviso "prod divergiu das migrations — provável edição manual no SQL Editor."
    aviso "Ver CLAUDE.md: registre com 'supabase migration repair --status applied <versão>'."
  fi
  exit 0
fi

# Dump de produção --------------------------------------------------------
msg "1/4 · Baixando usuários e storage (auth, storage)"
npx supabase db dump --db-url "$PROD_URL" --data-only --use-copy \
  --schema auth,storage -f "$DIR_DUMP/data-auth.sql"
ok "$(wc -l < "$DIR_DUMP/data-auth.sql") linhas"

msg "2/4 · Baixando dados da aplicação (public)"
npx supabase db dump --db-url "$PROD_URL" --data-only --use-copy \
  -f "$DIR_DUMP/data-public.sql"
ok "$(wc -l < "$DIR_DUMP/data-public.sql") linhas"

# auth.users precisa entrar antes de public.profiles (FK).
cat "$DIR_DUMP/data-auth.sql" "$DIR_DUMP/data-public.sql" > supabase/seed.sql
ok "supabase/seed.sql montado ($(wc -c < supabase/seed.sql) bytes)"

if [[ "$MODO" == "--so-dump" ]]; then
  msg "Parando aqui (--so-dump). O banco local não foi tocado."
  exit 0
fi

# Restauração no local ----------------------------------------------------
msg "3/4 · Recriando o banco local (migrations + seed de prod)"
aviso "Isto APAGA o banco local atual."
read -rp "  Continuar? [s/N] " R
[[ "$R" =~ ^[SsYy]$ ]] || erro "Abortado."

npx supabase db reset

# Conferência -------------------------------------------------------------
msg "4/4 · Conferindo"
docker exec "$CONTAINER" psql -U postgres -d postgres -Atc \
  "select 'auth.users:  '||count(*) from auth.users
   union all select 'profiles:    '||count(*) from public.profiles
   union all select 'migrations:  '||count(*) from supabase_migrations.schema_migrations;"

printf '\n\033[1;32m✓ Espelho pronto.\033[0m\n'
printf '  Ao terminar, rode \033[1mnpm run db:espelhar -- --limpar\033[0m:\n'
printf '  os dumps com dado pessoal ficam no disco até você apagar.\n\n'
