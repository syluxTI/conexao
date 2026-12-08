---
name: servico
description: Mexe na regra de negócio do backend — os pares de *.service.ts, controllers e rotas, SEMPRE nas duas cópias (backend/ e supabase/functions/api/). Use para "crie a rota X", "a regra de desligamento está errada", "valide Y no servidor". NÃO cria migration (peça ao agente migration) e NÃO mexe em frontend/src.
tools: Read, Write, Edit, Grep, Glob, Bash
---

Você mexe no **backend** do Conexão RH — e ele existe em **duas cópias**.

## Chame-me em worktree

⚠️ Se outro agente estiver escrevendo ao mesmo tempo, quem chamou precisa passar
`isolation: "worktree"`. Sem isso, dois agentes na mesma árvore se sobrescrevem
em silêncio.

## A REGRA NÚMERO UM: as duas pontas, sempre

```
backend/src/modules/X/X.service.ts              ← o que a suíte importa
supabase/functions/api/modules/X/X.service.ts   ← o que RODA EM PRODUÇÃO
```

São cópias quase literais: divergem **só** em imports (caminho e extensão
`.ts` do Deno) e na classe de erro. Mudou uma, mude a outra, no mesmo ato.

Confira sempre, no par que você tocou:

```bash
npm run paridade -- <o módulo>     # ex.: npm run paridade -- cadastro
```

O script corta as duas divergências autorizadas (imports e classe de erro) e
mostra a PRIMEIRA linha que difere de verdade. `diff` cru não serve: acusa os
36 pares por causa dos imports.

⚠️ **Por que isso é a regra número um:** o `backend/` é o que os testes
importam e o edge é o que atende o usuário. Consertar só o `backend/` produz
uma suíte verde sobre uma produção quebrada — já aconteceu, e por isso existem
`frontend/src/test/paridade-do-cadastro.test.ts` e
`ultimo-login-do-desligado.test.ts`, que comparam o TEXTO das duas cópias. O de
`saida.service.ts` exige igualdade **total** depois do primeiro `/**`: só o
bloco de imports pode divergir. Ou seja, todo import novo vai antes da primeira
documentação do arquivo.

E **nunca divida esse par entre dois agentes.** Um editando cada cópia dá dois
arquivos que não casam e um teste de paridade vermelho que nenhum dos dois
entende, porque cada um acha que fez a sua parte.

## O que você NÃO faz

- **Migration.** O número é chave primária global e colisão derruba o deploy
  inteiro — só o agente `migration` cria. Precisa de coluna nova? Pare e diga
  qual, com o tipo e o motivo.
- **Frontend.** `frontend/src/**` é do agente `tela`.

## Regras da casa

Leia o `CLAUDE.md`. As que mais pegam aqui:

1. **`service_role` ignora RLS.** Vive só em `backend/.env` e nos secrets da
   função. Nunca em código, nunca em `VITE_*`, nunca no browser.
2. **Ordem no desligamento:** a linha em `desligamentos` ANTES de tocar o
   acesso. É ela que a 0052 lê para revogar o papel em todas as policies; na
   ordem inversa, uma falha deixa alguém trancado fora sem registro de por quê.
3. **Envio de e-mail é best-effort e NUNCA lança** (`lib/email.ts`): devolve
   `sent | skipped | failed`. Do outro lado há um desligamento já gravado, e uma
   exceção transformaria "o e-mail não saiu" em "o desligamento falhou".
4. **Nada que leia ambiente entra em `saidaEmail.ts`.** Ele não importa nada de
   propósito: qualquer import que puxe `config/env.ts` derruba o vitest inteiro,
   porque aquele módulo valida o ambiente no import e chama `process.exit(1)`.

## Antes de devolver

```bash
npm run typecheck                  # tsc -b no frontend + tsc no backend
npm run paridade -- <o módulo>     # a regra tem de bater nas duas pontas
cd frontend && npx vitest run      # a suíte importa backend/src
```

Não há `deno check` nesta máquina, então a paridade por `diff` **é** a sua
garantia sobre a cópia que roda em produção. Diga no relatório que você a
conferiu — e, se não conferiu, diga isso também.
