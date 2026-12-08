#!/usr/bin/env bash
#
# Roda a suíte antes de PUBLICAR e cancela o comando se algo estiver vermelho.
#
# Por que existe: o GitHub só permite exigir status verde para mergear com
# branch protection, que em repositório privado depende do plano Pro. Enquanto
# isso não existe, este hook é a trava equivalente do lado de cá.
#
# Dispara só no que publica — abrir/mergear PR e push que atinge a main. Push de
# branch de trabalho passa direto: vermelho em trabalho em andamento é normal, e
# travar isso só ensinaria a contornar o hook.
#
# Contrato do Claude Code: sai 2 para BLOQUEAR (o texto do stderr volta como
# explicação); qualquer outro código deixa passar.

set -uo pipefail

entrada=$(cat)
comando=$(printf '%s' "$entrada" | jq -r '.tool_input.command // ""' 2>/dev/null)
[ -z "$comando" ] && exit 0

raiz="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
[ -z "$raiz" ] && exit 0
cd "$raiz" || exit 0

# `git commit` não entra: o hook cobre publicação, não trabalho em andamento.
precisa_verificar() {
  case "$comando" in
    *"gh pr create"* | *"gh pr merge"*) return 0 ;;
  esac
  case "$comando" in
    *"git push"*)
      # Só quando o push atinge a main: ou ela está escrita no comando, ou é o
      # branch atual (`git push` sem argumento).
      case "$comando" in
        *" main"* | *":main"* | *"main:"*) return 0 ;;
      esac
      [ "$(git rev-parse --abbrev-ref HEAD 2>/dev/null)" = 'main' ] && return 0
      ;;
  esac
  return 1
}

precisa_verificar || exit 0

if [ ! -d frontend/node_modules ]; then
  echo "Dependências do frontend não instaladas — rode 'npm run install:all' antes de publicar." >&2
  exit 2
fi

saida=$(npm test 2>&1)
if [ $? -ne 0 ]; then
  echo "Testes reprovaram — comando cancelado antes de publicar." >&2
  echo >&2
  printf '%s\n' "$saida" | tail -30 >&2
  echo >&2
  echo "Corrija e rode 'npm test' até ficar verde. Para acompanhar: 'npm run test:watch'." >&2
  exit 2
fi

echo "Suíte verde ($(printf '%s' "$saida" | grep -oE '[0-9]+ passed' | tail -1)) — seguindo."
exit 0
