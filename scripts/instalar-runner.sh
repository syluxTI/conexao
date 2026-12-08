#!/usr/bin/env bash
#
# Instala e registra nesta máquina o RUNNER PRÓPRIO do GitHub Actions.
#
# Para quê: os jobs dos workflows (CI e deploy do Supabase) passam a rodar aqui,
# e não no runner do GitHub — runner próprio não gasta minuto do Actions, então
# o deploy não trava quando o billing ou a cota de minutos bloqueia o GitHub.
# Quem escolhe onde os jobs rodam é a variável `RUNS_ON` do repositório (ver o
# cabeçalho de .github/workflows/deploy-supabase.yml):
#   gh variable set RUNS_ON --body self-hosted   # jobs vêm para cá
#   gh variable delete RUNS_ON                   # jobs voltam para o GitHub
#
# Uso:
#   bash scripts/instalar-runner.sh             # baixa, confere o SHA e registra
#   bash scripts/instalar-runner.sh --remover   # desregistra e apaga a pasta
#
# Depois de instalar, para o runner ficar de pé SEMPRE (inclusive após reiniciar):
#   cd ~/actions-runner-conexao-brl && sudo ./svc.sh install "$USER" && sudo ./svc.sh start
# Sem o serviço, `./run.sh` na mesma pasta roda enquanto a sessão estiver aberta.
# Runner desligado não perde job: ele espera na fila (até 24 h) o runner voltar.
#
# SEGURANÇA: o runner executa, com o SEU usuário — e o seu acesso ao Docker —,
# o código dos workflows deste repositório, com os secrets do deploy. É para
# repositório PRIVADO com colaboradores de confiança. Nunca registre runner
# próprio num repositório público.
#
# Precisa do `gh` logado com admin no repositório: é ele que emite o token de
# registro (vale uma hora e é usado uma vez).

set -euo pipefail

cd "$(dirname "$0")/.."

DIR="${RUNNER_DIR:-$HOME/actions-runner-conexao-brl}"
MODO="${1:-}"

msg()  { printf '\n\033[1;36m▸ %s\033[0m\n' "$*"; }
erro() { printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }
ok()   { printf '\033[1;32m  ✓ %s\033[0m\n' "$*"; }
aviso(){ printf '\033[1;33m⚠ %s\033[0m\n' "$*"; }

command -v gh >/dev/null || erro "gh não encontrado."
gh auth status >/dev/null 2>&1 || erro "gh não está logado: rode gh auth login."
REPO="$(gh repo view --json nameWithOwner --jq .nameWithOwner)"
[[ "$(gh api "repos/$REPO" --jq .permissions.admin)" == "true" ]] \
  || erro "Sua conta do gh não é admin de $REPO — só admin registra runner."

# --remover ------------------------------------------------------------------
if [[ "$MODO" == "--remover" ]]; then
  [[ -f "$DIR/.runner" ]] || erro "Não há runner registrado em $DIR."
  if [[ -f "$DIR/.service" ]]; then
    erro "O runner está instalado como serviço. Antes: cd $DIR && sudo ./svc.sh stop && sudo ./svc.sh uninstall"
  fi
  msg "Desregistrando o runner de $REPO"
  (cd "$DIR" && ./config.sh remove --token "$(gh api -X POST "repos/$REPO/actions/runners/remove-token" --jq .token)")
  rm -rf "$DIR"
  ok "removido — se a variável RUNS_ON ainda diz self-hosted, apague: gh variable delete RUNS_ON"
  exit 0
fi
[[ -z "$MODO" ]] || erro "Opção desconhecida: $MODO. Use sem nada ou com --remover."

if [[ -f "$DIR/.runner" ]]; then
  ok "já há um runner registrado em $DIR — nada a fazer"
  exit 0
fi

# Pré-condições dos jobs --------------------------------------------------------
docker info >/dev/null 2>&1 \
  || aviso "Sem acesso ao Docker: o deploy das funções vai empacotar no servidor do Supabase."
for bin in curl tar sha256sum; do
  command -v "$bin" >/dev/null || erro "$bin não encontrado."
done

case "$(uname -m)" in
  x86_64) ARQ="x64" ;;
  aarch64|arm64) ARQ="arm64" ;;
  *) erro "Arquitetura sem runner oficial: $(uname -m)." ;;
esac

# Baixar e conferir -------------------------------------------------------------
msg "Buscando a última versão do runner"
TAG="$(gh api repos/actions/runner/releases/latest --jq .tag_name)"
VERSAO="${TAG#v}"
ARQUIVO="actions-runner-linux-${ARQ}-${VERSAO}.tar.gz"
# A release publica o SHA-256 de cada pacote no corpo, entre marcadores.
SHA_ESPERADO="$(gh api repos/actions/runner/releases/latest --jq .body \
  | sed -n "s/.*<!-- BEGIN SHA linux-${ARQ} -->\([0-9a-f]\{64\}\)<!-- END SHA linux-${ARQ} -->.*/\1/p" | head -1)"
[[ -n "$SHA_ESPERADO" ]] || erro "SHA-256 do pacote não encontrado na release $TAG."

mkdir -p "$DIR"
cd "$DIR"
curl -fsSL -o "$ARQUIVO" "https://github.com/actions/runner/releases/download/${TAG}/${ARQUIVO}"
echo "$SHA_ESPERADO  $ARQUIVO" | sha256sum -c --quiet - \
  || { rm -f "$ARQUIVO"; erro "SHA-256 não confere — download descartado."; }
ok "runner $VERSAO baixado e conferido"
tar xzf "$ARQUIVO"
rm -f "$ARQUIVO"

# Registrar ---------------------------------------------------------------------
msg "Registrando em $REPO"
TOKEN="$(gh api -X POST "repos/$REPO/actions/runners/registration-token" --jq .token)"
./config.sh --unattended --replace \
  --url "https://github.com/$REPO" \
  --token "$TOKEN" \
  --name "$(hostname)-conexao-brl" \
  --labels conexao-brl
ok "registrado como $(hostname)-conexao-brl"

msg "Próximos passos"
echo "  1. Deixar de pé sempre:  cd $DIR && sudo ./svc.sh install \"\$USER\" && sudo ./svc.sh start"
echo "     (ou, só nesta sessão:  cd $DIR && ./run.sh)"
echo "  2. Mandar os jobs para cá:  gh variable set RUNS_ON --body self-hosted"
