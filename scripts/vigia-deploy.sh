#!/usr/bin/env bash
#
# VIGIA DO DEPLOY DO SUPABASE — o paliativo para quando o GitHub Actions falha.
#
# Roda nesta máquina a cada 10 minutos (timer do systemd de usuário) e confere
# se o banco e as Edge Functions de produção estão em dia com a `origin/main`.
# Quando o deploy do Actions NÃO ACONTECEU, ele mesmo publica.
#
# Existe por causa de 29/10/2026: o GitHub passou a recusar os jobs por billing
# ("recent account payments have failed"), quatro merges ficaram sem migration
# nem função no ar, e a Netlify seguiu publicando o frontend — que ficou À
# FRENTE do backend. Nada ficou vermelho na tela; só parou de atualizar.
#
# O QUE CONTA COMO "O GITHUB FALHOU" (e só isso dispara o vigia):
#   - o job nem começou (zero passos executados: billing, cota, runner fora);
#   - ficou na fila ou rodando por mais de 40 minutos;
#   - passados 15 minutos do merge, não existe execução nenhuma do deploy.
# Falha DE VERDADE — migration com erro, número duplicado — NÃO é refeita: o
# vigia avisa e para naquela versão. Repetir um SQL quebrado de 10 em 10
# minutos só abriria uma issue de falha por hora.
#
# COMO ELE PUBLICA, em ordem de preferência:
#   1. Com credenciais locais (SUPABASE_ACCESS_TOKEN e SUPABASE_DB_PASSWORD no
#      arquivo de configuração): roda `scripts/deploy-supabase.sh` da main, aqui
#      mesmo. Não depende do Actions em nada.
#   2. Sem elas: manda o MESMO workflow para o runner desta máquina — liga o
#      runner, põe `RUNS_ON=self-hosted`, dispara o deploy e devolve a variável
#      como estava. Os segredos vêm do próprio GitHub; o runner próprio roda
#      mesmo com o billing travado (foi assim que o deploy de 30/10 subiu).
# Nos dois casos o que vai para produção é a `origin/main`, nunca uma branch.
#
# Uso:
#   bash scripts/vigia-deploy.sh --instalar      # instala e liga o timer
#   bash scripts/vigia-deploy.sh --credenciais   # grava as credenciais do modo 1
#   bash scripts/vigia-deploy.sh --simular       # diz o que faria, sem fazer
#   bash scripts/vigia-deploy.sh --remover       # desliga e apaga o timer
#   (sem nada)                                   # uma rodada — é o que o timer chama
#
# Operar:  systemctl --user list-timers conexao-brl-vigia-deploy.timer
# Logs:    journalctl --user -u conexao-brl-vigia-deploy -n 50
#
# O timer executa uma CÓPIA deste arquivo (em ~/.local/lib/conexao-brl), para não
# depender da branch em que a pasta do repositório estiver. Mudou este script?
# Rode `--instalar` de novo.

set -euo pipefail

NOME="conexao-brl-vigia-deploy"
WORKFLOW="deploy-supabase.yml"
RUNNER_UNIT="actions-runner-conexao-brl"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/conexao-brl"
CONFIG="$CONFIG_DIR/vigia.env"
ESTADO="${XDG_STATE_HOME:-$HOME/.local/state}/conexao-brl"
CARENCIA_MIN=15     # o tempo que o Actions tem para publicar sozinho
TRAVADO_MIN=40      # fila ou execução além disto é deploy travado
REPETIR_MIN=60      # depois de uma tentativa que falhou, espera isto
REPO="${CONEXAO_REPO:-}"
MODO="${1:-}"
SIMULAR=false

log()  { printf '%s\n' "$*"; }
erro() { printf '✗ %s\n' "$*" >&2; exit 1; }
avisar() {
  # O journal guarda tudo; o balão é para quem estiver na frente da máquina.
  log "AVISO: $*"
  notify-send -u critical "Deploy do Supabase" "$*" 2>/dev/null || true
}

# ───────────────────────────── Instalação ─────────────────────────────

instalar() {
  local raiz alvo unit_dir caminho
  raiz="$(cd "$(dirname "$0")/.." && pwd)"
  [[ -f "$raiz/scripts/deploy-supabase.sh" ]] || erro "Rode de dentro do repositório conexao-brl."
  command -v gh >/dev/null || erro "gh não encontrado."
  command -v npx >/dev/null || erro "npx não encontrado (Node 22+)."
  gh auth status >/dev/null 2>&1 || erro "gh não está logado: rode gh auth login."

  alvo="$HOME/.local/lib/conexao-brl/vigia-deploy.sh"
  unit_dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
  mkdir -p "$(dirname "$alvo")" "$unit_dir" "$CONFIG_DIR" "$ESTADO"
  install -m 755 "$0" "$alvo"

  # O token do gh vai para o arquivo de configuração porque o timer roda também
  # sem ninguém logado (linger), e aí o chaveiro do desktop está trancado.
  touch "$CONFIG"
  chmod 600 "$CONFIG"
  local token
  token="$(gh auth token)"
  grava_config GH_TOKEN "$token"

  # O systemd não herda o PATH do shell; o Node do nvm ficaria de fora.
  caminho="$(dirname "$(command -v npx)"):$(dirname "$(command -v gh)"):/usr/local/bin:/usr/bin:/bin"

  cat > "$unit_dir/$NOME.service" <<EOF
# Vigia do deploy do Supabase (ver scripts/vigia-deploy.sh no repositório).
[Unit]
Description=Vigia do deploy do Supabase — conexao-brl
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
Environment=CONEXAO_REPO=$raiz
Environment=PATH=$caminho
ExecStart=$alvo
# Publicar pelo runner leva alguns minutos; travado, o próprio vigia cancela.
TimeoutStartSec=60min
EOF

  cat > "$unit_dir/$NOME.timer" <<EOF
# Dispara o vigia do deploy do Supabase de 10 em 10 minutos.
[Unit]
Description=Vigia do deploy do Supabase — conexao-brl (a cada 10 min)

[Timer]
OnBootSec=3min
OnUnitActiveSec=10min
Unit=$NOME.service

[Install]
WantedBy=timers.target
EOF

  systemctl --user daemon-reload
  systemctl --user enable --now "$NOME.timer" >/dev/null
  if [[ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null)" != "yes" ]]; then
    log "⚠ O linger está desligado: o vigia só roda com você logado. Ligue com: sudo loginctl enable-linger $USER"
  fi
  log "✓ Vigia instalado e ligado (a cada 10 min)."
  log "  cópia executada: $alvo"
  log "  configuração:    $CONFIG (600)"
  if grep -q '^SUPABASE_DB_PASSWORD=' "$CONFIG"; then
    log "  modo: credenciais locais (não depende do Actions)"
  else
    log "  modo: runner desta máquina (para não depender do Actions: --credenciais)"
  fi
}

# Grava CHAVE=valor no arquivo de configuração, num formato que o bash relê sem
# interpretar nada — senha de banco tem `$`, aspas e espaço.
grava_config() {
  local chave="$1" valor="$2" tmp
  tmp="$(mktemp "$CONFIG_DIR/.vigia.XXXXXX")"
  grep -v "^$chave=" "$CONFIG" > "$tmp" 2>/dev/null || true
  printf '%s=%q\n' "$chave" "$valor" >> "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$CONFIG"
}

credenciais() {
  mkdir -p "$CONFIG_DIR"
  touch "$CONFIG"
  chmod 600 "$CONFIG"
  local token senha resend
  log "As mesmas credenciais dos secrets do GitHub (ver o cabeçalho do deploy-supabase.yml)."
  read -rsp "SUPABASE_ACCESS_TOKEN (sbp_…): " token; echo
  read -rsp "SUPABASE_DB_PASSWORD (senha do banco de PRODUÇÃO): " senha; echo
  read -rsp "RESEND_API_KEY (Enter para pular): " resend; echo
  [[ -n "$token" && -n "$senha" ]] || erro "Token e senha são obrigatórios."
  grava_config SUPABASE_ACCESS_TOKEN "$token"
  grava_config SUPABASE_DB_PASSWORD "$senha"
  [[ -n "$resend" ]] && grava_config RESEND_API_KEY "$resend"
  log "✓ Gravado em $CONFIG (600). O vigia passa a publicar sem o Actions."
}

remover() {
  local unit_dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
  systemctl --user disable --now "$NOME.timer" 2>/dev/null || true
  rm -f "$unit_dir/$NOME.timer" "$unit_dir/$NOME.service" "$HOME/.local/lib/conexao-brl/vigia-deploy.sh"
  systemctl --user daemon-reload
  log "✓ Vigia removido. A configuração ficou em $CONFIG — apague à mão se quiser."
}

# ─────────────────────────────── Rodada ───────────────────────────────

# O que precisa estar publicado: as migrations, as funções, as bandeiras das
# squads e o próprio workflow (que carrega CORS_ORIGIN e APP_URL). Duas versões
# com a mesma chave publicam a mesma coisa — merge só de frontend não muda nada.
chave() {
  local sha="$1" parte saida=""
  for parte in supabase docs/squads .github/workflows/deploy-supabase.yml; do
    saida+="$(git rev-parse --quiet --verify "$sha:$parte" 2>/dev/null || echo -)/"
  done
  printf '%s' "$saida"
}

minutos_desde() { echo $(( ($(date +%s) - $1) / 60 )); }
iso_para_epoch() { date -d "$1" +%s; }

publicar_com_credenciais() {
  # O script de deploy da MAIN, e não o da branch em que a pasta estiver.
  local copia
  copia="$(mktemp -d -t vigia-deploy-XXXXXX)"
  git worktree add --quiet --detach "$copia" origin/main
  local status=0
  # `publicar` é a confirmação que o script pede quando roda num terminal.
  ( cd "$copia" && printf 'publicar\n' | bash scripts/deploy-supabase.sh ) || status=$?
  git worktree remove --force "$copia" 2>/dev/null || rm -rf "$copia"
  git worktree prune 2>/dev/null || true
  return "$status"
}

RUNS_ON_ANTERIOR=""
RUNS_ON_MEXIDO=false

# Devolve a `RUNS_ON` como estava. Chamada no fim da publicação E no EXIT do
# script: esquecida em `self-hosted` (timeout do systemd, kill), todo o CI
# passaria a depender desta máquina ligada.
restaurar_runs_on() {
  $RUNS_ON_MEXIDO || return 0
  if [[ -z "$RUNS_ON_ANTERIOR" ]]; then gh variable delete RUNS_ON >/dev/null 2>&1 || true
  else gh variable set RUNS_ON --body "$RUNS_ON_ANTERIOR" >/dev/null 2>&1 || true; fi
  RUNS_ON_MEXIDO=false
}

publicar_pelo_runner() {
  systemctl --user cat "$RUNNER_UNIT" >/dev/null 2>&1 \
    || { log "Sem o runner $RUNNER_UNIT nesta máquina (scripts/instalar-runner.sh)."; return 1; }
  systemctl --user start "$RUNNER_UNIT"

  RUNS_ON_ANTERIOR="$(gh variable get RUNS_ON 2>/dev/null || true)"
  RUNS_ON_MEXIDO=true
  trap restaurar_runs_on EXIT
  gh variable set RUNS_ON --body self-hosted

  local status=0
  disparar_e_esperar || status=$?
  restaurar_runs_on
  return "$status"
}

disparar_e_esperar() {
  local inicio run="" conclusao="" status=0
  inicio="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  gh workflow run "$WORKFLOW" --ref main

  for _ in $(seq 1 24); do
    run="$(gh run list --workflow "$WORKFLOW" --event workflow_dispatch -L 5 \
      --json databaseId,createdAt --jq "[.[] | select(.createdAt >= \"$inicio\")] | last | .databaseId // empty")"
    [[ -n "$run" ]] && break
    sleep 5
  done
  [[ -n "$run" ]] || { log "O GitHub não registrou o deploy disparado."; return 1; }
  log "Deploy disparado no runner desta máquina: execução $run"

  for _ in $(seq 1 $(( TRAVADO_MIN * 3 ))); do
    conclusao="$(gh run view "$run" --json status,conclusion --jq 'if .status == "completed" then .conclusion else "" end' 2>/dev/null || true)"
    [[ -n "$conclusao" ]] && break
    sleep 20
  done
  if [[ -z "$conclusao" ]]; then
    gh run cancel "$run" >/dev/null 2>&1 || true
    log "A execução $run não terminou em $TRAVADO_MIN min e foi cancelada."
    status=1
  elif [[ "$conclusao" != "success" ]]; then
    log "A execução $run terminou como: $conclusao"
    status=1
  fi
  return "$status"
}

rodada() {
  [[ -n "$REPO" && -d "$REPO/.git" ]] || erro "CONEXAO_REPO não aponta para o repositório (reinstale com --instalar)."
  cd "$REPO"
  mkdir -p "$ESTADO"

  # Uma rodada por vez: a rodada que publica pode passar dos 10 minutos.
  exec 9>"$ESTADO/vigia.lock"
  flock -n 9 || { log "Outra rodada em andamento."; return 0; }

  if [[ -f "$CONFIG" ]]; then
    [[ "$(stat -c %a "$CONFIG")" == "600" ]] || erro "$CONFIG precisa ser 600 (chmod 600 $CONFIG)."
    set -a
    # shellcheck disable=SC1090
    . "$CONFIG"
    set +a
  fi

  git fetch --quiet origin main || { log "Sem acesso ao GitHub pelo git; nada a comparar."; return 0; }
  local head atual idade
  head="$(git rev-parse origin/main)"
  atual="$(chave "$head")"
  idade="$(minutos_desde "$(git log -1 --format=%ct "$head")")"

  [[ "$(cat "$ESTADO/publicado" 2>/dev/null)" == "$atual" ]] && { $SIMULAR && log "Em dia com ${head:0:7}."; return 0; }
  [[ "$(cat "$ESTADO/falha-real" 2>/dev/null)" == "$atual" ]] && { $SIMULAR && log "Parado numa falha real em ${head:0:7}."; return 0; }

  local motivo=""
  if gh auth status >/dev/null 2>&1; then
    # O Actions já publicou este conteúdo? Vale qualquer execução verde cuja
    # versão tenha a mesma chave — inclusive uma posterior só de frontend.
    local ok_sha
    ok_sha="$(gh run list --workflow "$WORKFLOW" --branch main --status success -L 1 \
      --json headSha --jq '.[0].headSha // empty' 2>/dev/null || true)"
    if [[ -n "$ok_sha" ]] && git cat-file -e "$ok_sha^{commit}" 2>/dev/null \
       && [[ "$(chave "$ok_sha")" == "$atual" ]]; then
      $SIMULAR || echo "$atual" > "$ESTADO/publicado"
      log "Em dia: o Actions publicou ${ok_sha:0:7}."
      return 0
    fi

    local ultima status_run conclusao criado run_id passos
    # Uma linha, campos separados por `|`: sem depender do `jq` instalado. Não é
    # tab porque o `read` junta tabs seguidos e um campo vazio deslocaria o resto.
    ultima="$(gh run list --workflow "$WORKFLOW" --branch main -L 10 \
      --json databaseId,headSha,status,conclusion,createdAt \
      --jq "[.[] | select(.headSha == \"$head\")] | first // empty
            | \"\(.databaseId)|\(.status)|\(.conclusion)|\(.createdAt)\"" 2>/dev/null || true)"
    if [[ -z "$ultima" ]]; then
      (( idade >= CARENCIA_MIN )) || { log "Merge de ${idade} min sem deploy ainda; esperando o Actions."; return 0; }
      motivo="nenhuma execução do deploy ${idade} min depois do merge"
    else
      IFS='|' read -r run_id status_run conclusao criado <<<"$ultima"
      criado="$(iso_para_epoch "$criado")"
      if [[ "$status_run" != "completed" ]]; then
        # Na fila com RUNS_ON=self-hosted e o runner parado, ela nunca sai.
        if [[ "$status_run" == "queued" ]] && systemctl --user cat "$RUNNER_UNIT" >/dev/null 2>&1 \
           && ! systemctl --user is-active --quiet "$RUNNER_UNIT"; then
          $SIMULAR || systemctl --user start "$RUNNER_UNIT"
          log "Execução $run_id na fila com o runner parado: runner ligado."
        fi
        (( $(minutos_desde "$criado") >= TRAVADO_MIN )) \
          || { log "Execução $run_id em andamento ($status_run); esperando."; return 0; }
        motivo="execução $run_id travada em $status_run há mais de $TRAVADO_MIN min"
      else
        passos="$(gh api "repos/{owner}/{repo}/actions/runs/$run_id/jobs" \
          --jq '[.jobs[].steps | length] | add // 0' 2>/dev/null || echo 0)"
        if (( passos > 0 )); then
          # Rodou e falhou: é erro de verdade, e repetir não conserta.
          $SIMULAR || echo "$atual" > "$ESTADO/falha-real"
          avisar "O deploy de ${head:0:7} FALHOU de verdade (execução $run_id: $conclusao). O vigia não repete — precisa de alguém."
          return 0
        fi
        motivo="execução $run_id nem começou ($conclusao, zero passos — billing ou cota)"
      fi
    fi
  else
    # Sem o gh não dá para perguntar ao Actions; só o modo com credenciais age.
    (( idade >= CARENCIA_MIN )) || return 0
    motivo="gh indisponível e ${idade} min desde o merge"
  fi

  log "O Actions não publicou ${head:0:7}: $motivo."
  if $SIMULAR; then
    if [[ -n "${SUPABASE_DB_PASSWORD:-}" ]]; then log "Faria: deploy local (scripts/deploy-supabase.sh da main)."
    else log "Faria: deploy pelo runner desta máquina (RUNS_ON=self-hosted temporário)."; fi
    return 0
  fi

  # Tentativa que falhou espera uma hora antes de repetir a mesma versão.
  local tentativa
  tentativa="$(cat "$ESTADO/tentativa" 2>/dev/null || true)"
  if [[ "${tentativa% *}" == "$atual" ]] && (( $(minutos_desde "${tentativa##* }") < REPETIR_MIN )); then
    log "Já tentei esta versão há menos de $REPETIR_MIN min; espero."
    return 0
  fi
  echo "$atual $(date +%s)" > "$ESTADO/tentativa"

  local publicou=0
  if [[ -n "${SUPABASE_DB_PASSWORD:-}" && -n "${SUPABASE_ACCESS_TOKEN:-}" ]]; then
    log "Publicando ${head:0:7} daqui, com as credenciais locais."
    publicar_com_credenciais || publicou=$?
  elif [[ -n "$motivo" && "$motivo" != gh\ indisponível* ]]; then
    log "Publicando ${head:0:7} pelo runner desta máquina."
    publicar_pelo_runner || publicou=$?
  else
    avisar "O Actions não publicou ${head:0:7} e não há como publicar daqui: sem gh e sem credenciais locais (--credenciais)."
    return 0
  fi

  if (( publicou == 0 )); then
    echo "$atual" > "$ESTADO/publicado"
    rm -f "$ESTADO/tentativa"
    avisar "O GitHub não publicou ${head:0:7}; o vigia publicou daqui. Migrations e funções em dia."
  else
    avisar "O vigia tentou publicar ${head:0:7} e não conseguiu. Tenta de novo em $REPETIR_MIN min — veja: journalctl --user -u $NOME"
  fi
}

case "$MODO" in
  --instalar)    instalar ;;
  --credenciais) credenciais ;;
  --remover)     remover ;;
  --simular)     SIMULAR=true; REPO="${REPO:-$(cd "$(dirname "$0")/.." && pwd)}"; rodada ;;
  "")            rodada ;;
  *)             erro "Opção desconhecida: $MODO (use --instalar, --credenciais, --simular ou --remover)." ;;
esac
