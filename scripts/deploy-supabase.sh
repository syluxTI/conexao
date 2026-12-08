#!/usr/bin/env bash
#
# Deploy MANUAL do Supabase de produção: migrations + Edge Functions, sem
# depender do GitHub Actions.
#
# Faz o mesmo que .github/workflows/deploy-supabase.yml, na mesma ordem e com o
# mesmo CLI (2.109.1). Existe para quando o Actions não roda — billing, cota de
# minutos, fora do ar:
#   1. linka o projeto;
#   2. semeia as bandeiras das squads no Storage;
#   3. lista as migrations pendentes;
#   4. aplica as migrations (db push --include-all);
#   5. sincroniza o CORS_ORIGIN e os segredos do e-mail das funções;
#   6. publica cada Edge Function.
# As funções vêm DEPOIS das migrations, sempre: função nova sobre banco antigo
# faz o Postgres recusar a escrita (ver CLAUDE.md). O `set -e` garante isso — se
# a migration falhar, nenhuma função sobe.
#
# O frontend não passa por aqui: a Netlify publica sozinha a cada push na main.
#
# Uso:
#   npm run deploy:supabase                # mostra o pendente e pede confirmação
#   npm run deploy:supabase -- --dry-run   # só mostra; não muda nada em produção
#
# Precisa de:
#   SUPABASE_ACCESS_TOKEN — token pessoal (supabase.com → Account → Access
#                           Tokens) ou uma sessão de `npx supabase login`;
#   SUPABASE_DB_PASSWORD  — senha do banco (Project Settings → Database).
#                           Sem ela no ambiente, é pedida no prompt.
# Opcional:
#   RESEND_API_KEY        — a chave do Resend (0123). Sem ela no ambiente,
#                           o segredo da função fica como está e o portal
#                           só não manda o e-mail do acesso da saída.
# São os mesmos secrets do GitHub Actions. Nunca os grave em arquivo do repo.
#
# PUBLICA SEMPRE A `origin/main`, e não a pasta em que você está. O que vai para
# produção é o que passou por PR — nem a sua branch, nem alteração local. O
# deploy roda numa cópia temporária (git worktree), apagada no fim: linkar a
# SUA pasta ao projeto de produção faria o próximo `supabase db push` distraído,
# pensado para o banco local, cair em produção.

set -euo pipefail

cd "$(dirname "$0")/.."

CLI_VERSAO="2.109.1"
SUPA=(npx --yes "supabase@${CLI_VERSAO}")
MODO="${1:-}"

msg()  { printf '\n\033[1;36m▸ %s\033[0m\n' "$*"; }
erro() { printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }
ok()   { printf '\033[1;32m  ✓ %s\033[0m\n' "$*"; }
aviso(){ printf '\033[1;33m⚠ %s\033[0m\n' "$*"; }

case "$MODO" in
  ""|--dry-run) ;;
  *) erro "Opção desconhecida: $MODO. Use sem nada ou com --dry-run." ;;
esac

# Pré-condições -----------------------------------------------------------
command -v git >/dev/null || erro "git não encontrado."
command -v npx >/dev/null || erro "npx não encontrado (instale o Node 22)."

if [[ -z "${SUPABASE_ACCESS_TOKEN:-}" && ! -s "$HOME/.supabase/access-token" ]]; then
  erro "Sem credencial do Supabase. Exporte SUPABASE_ACCESS_TOKEN ou rode: npx supabase login"
fi

# Um deploy do Actions rodando ao mesmo tempo aplicaria as mesmas migrations em
# paralelo (o workflow tem `concurrency` justamente para isso).
if command -v gh >/dev/null; then
  if gh run list --workflow deploy-supabase.yml --status in_progress --limit 1 --json databaseId \
       --jq 'length' 2>/dev/null | grep -qx '1'; then
    erro "Há um deploy do GitHub Actions em andamento. Espere ele terminar."
  fi
fi

if [[ -z "${SUPABASE_DB_PASSWORD:-}" ]]; then
  read -rsp "Senha do banco de PRODUÇÃO: " SUPABASE_DB_PASSWORD
  echo
  [[ -n "$SUPABASE_DB_PASSWORD" ]] || erro "Senha vazia."
fi
export SUPABASE_DB_PASSWORD

# A cópia da origin/main ----------------------------------------------------
msg "Buscando a main do GitHub"
git fetch --quiet origin main
RAIZ="$(pwd)"
PASTA="$(mktemp -d -t deploy-supabase-XXXXXX)"
git worktree add --quiet --detach "$PASTA" origin/main
limpar() {
  # Sai da cópia antes de apagá-la: o git não remove a pasta em que se está.
  cd "$RAIZ"
  git worktree remove --force "$PASTA" 2>/dev/null || rm -rf "$PASTA"
  git worktree prune 2>/dev/null || true
}
trap limpar EXIT
cd "$PASTA"
ok "publicando $(git log -1 --format='%h %s')"

# O projeto e o CORS saem do workflow: uma fonte só, e não duas que divergem.
WORKFLOW=".github/workflows/deploy-supabase.yml"
REF="$(sed -n 's/^ *SUPABASE_PROJECT_REF: *//p' "$WORKFLOW" | head -1)"
CORS="$(sed -n 's/^ *CORS_ORIGIN: *//p' "$WORKFLOW" | head -1)"
APP_URL_PROD="$(sed -n 's/^ *APP_URL: *//p' "$WORKFLOW" | head -1)"
[[ -n "$REF" ]] || erro "SUPABASE_PROJECT_REF não encontrado em $WORKFLOW."
[[ -n "$CORS" ]] || erro "CORS_ORIGIN não encontrado em $WORKFLOW."
[[ -n "$APP_URL_PROD" ]] || erro "APP_URL não encontrado em $WORKFLOW."

# 1) Linkar -------------------------------------------------------------------
msg "Linkando ao projeto $REF"
"${SUPA[@]}" link --project-ref "$REF"

# 2) Bandeiras das squads (antes do db push: a 0040 grava o caminho delas) -----
if [[ "$MODO" != "--dry-run" ]]; then
  msg "Semeando as bandeiras das squads"
  for arquivo in docs/squads/*.jpg; do
    [[ -e "$arquivo" ]] || continue
    nome="$(basename "$arquivo")"
    if "${SUPA[@]}" storage cp "$arquivo" "ss:///documentos/squads/$nome" \
         --linked --experimental >/dev/null 2>&1; then
      ok "$nome enviada"
    else
      ok "$nome já estava no bucket, mantida"
    fi
  done
fi

# 3) O que está pendente ----------------------------------------------------------
msg "Migrations: local × produção"
"${SUPA[@]}" migration list --linked

if [[ "$MODO" == "--dry-run" ]]; then
  msg "O que seria aplicado (--dry-run: nada muda)"
  "${SUPA[@]}" db push --linked --include-all --dry-run
  msg "Funções que seriam publicadas"
  find supabase/functions -mindepth 1 -maxdepth 1 -type d ! -name '_shared' -printf '  %f\n' | sort
  exit 0
fi

echo
aviso "Isto aplica as migrations acima e publica as funções em PRODUÇÃO."
read -rp "Digite 'publicar' para continuar: " resposta
[[ "$resposta" == "publicar" ]] || erro "Cancelado — nada foi alterado depois do link."

# 4) Migrations -------------------------------------------------------------------
msg "Aplicando as migrations"
"${SUPA[@]}" db push --linked --include-all --yes
ok "migrations aplicadas"

# 5) CORS -------------------------------------------------------------------------
msg "Sincronizando o CORS_ORIGIN"
"${SUPA[@]}" secrets set "CORS_ORIGIN=$CORS" --project-ref "$REF"

# 5b) Os segredos do e-mail (0123) ------------------------------------------------
#
# A chave do Resend vem do AMBIENTE, nunca do repositório, e só é publicada se
# estiver lá. `secrets set RESEND_API_KEY=` com valor vazio sobrescreveria a
# chave posta à mão no dashboard, e o sintoma seria mudo: o desligamento segue
# funcionando e o e-mail simplesmente para de sair.
msg "Sincronizando os segredos do e-mail"
"${SUPA[@]}" secrets set "APP_URL=$APP_URL_PROD" --project-ref "$REF"
if [[ -n "${RESEND_API_KEY:-}" ]]; then
  "${SUPA[@]}" secrets set "RESEND_API_KEY=$RESEND_API_KEY" --project-ref "$REF"
  ok "RESEND_API_KEY publicada"
else
  aviso "RESEND_API_KEY não está no ambiente — o segredo da função fica como está."
fi

# 6) Funções ------------------------------------------------------------------------
# Sem Docker, o CLI empacota no servidor do Supabase (--use-api): o resultado é
# o mesmo, só muda onde o bundle é montado.
EMPACOTAR=()
docker info >/dev/null 2>&1 || EMPACOTAR=(--use-api)
while IFS= read -r fn; do
  [[ -z "$fn" ]] && continue
  msg "Publicando a função $fn"
  "${SUPA[@]}" functions deploy "$fn" --project-ref "$REF" ${EMPACOTAR[@]+"${EMPACOTAR[@]}"}
done < <(find supabase/functions -mindepth 1 -maxdepth 1 -type d ! -name '_shared' -printf '%f\n' | sort)

msg "Deploy concluído"
ok "banco e funções em dia com $(git log -1 --format='%h')"
ok "o frontend a Netlify publica sozinha a partir da main"
