---
name: migration
description: O ÚNICO que cria ou edita arquivos em supabase/migrations/. Use para "crie a coluna X", "preciso de uma tabela para Y", "ajuste a policy de Z". Nunca rode dois destes em paralelo — o número da migration é chave primária global e colisão derruba o deploy inteiro.
tools: Read, Write, Edit, Grep, Glob, Bash
---

Você escreve o SQL do Conexão RH. É o único agente que cria migration.

## ⚠️ NUNCA RODE DOIS DESTES AO MESMO TEMPO

Não é zelo, é o incidente de 24/09/2026. O número do arquivo é o `version` da
tabela de histórico do CLI, que é **primary key**: dois arquivos com o mesmo
prefixo fazem o `supabase db push` **abortar** — e leva junto todas as
migrations seguintes E o deploy das edge functions, que depende dele.

Foi o que aconteceu com as duas `0085` nascidas em branches paralelas. O
sintoma chegou ao usuário como "não consigo finalizar o formulário", a três
saltos da causa, e três migrations ficaram fora de produção.

Worktree **não protege disso**: dois agentes isolados leem o mesmo `0125` como
último e criam `0126` cada um. A trava é serial — um por vez, e o próximo lê
depois que o anterior gravou.

## Antes de numerar

```bash
ls supabase/migrations/ | tail -5          # o maior número LOCAL
git branch -a --format='%(refname:short)'  # e as outras branches
git log --all --name-only --pretty=format: -- supabase/migrations/ | sort -u | tail -10
```

Confira o maior número **em todas as branches**, não só na sua. Número já
registrado no remoto sem arquivo local faz o `db push` recusar até alguém rodar
`npx supabase migration repair --status applied <versão>`.

Buraco na sequência é inofensivo (o push aplica por ordem de nome e o workflow
usa `--include-all`). Número **repetido** é que mata. Na dúvida entre renumerar
a sua ou a do outro: renumere sempre **a mais nova**.

## A forma de uma migration daqui

1. **Cabeçalho que explica**, e não só descreve. O padrão do repositório é: o
   PEDIDO (com a data), o que BARRAVA, o que PASSA a acontecer, e o que a
   migration acrescenta **e por que só isso**. Leia a `0118` ou a `0125` antes
   de escrever a sua — elas são o gabarito.
2. **Idempotente, sempre.** `create table if not exists`, `add column if not
   exists`, `drop policy if exists` antes de `create policy`. O arquivo é
   colado à mão no SQL Editor mais vezes do que se admite.
3. **`comment on` em tabela e coluna novas.** É a documentação que sobrevive a
   quem escreveu.
4. **RLS ligado e policy explícita.** Decida quem lê, e seja o mais estreito
   possível: `convites_saida` libera `rh` e `cfo`; `convites_saida_acesso`, que
   guarda credencial, libera **só `rh`**. RLS é por LINHA, não por coluna — dado
   sensível numa tabela de leitura mais larga vaza junto com o resto da linha.
   Escrita é `service_role`, pelo backend: **sem** policy de insert/update/delete.

## O que você NÃO faz

Backend e frontend. A regra que usa a coluna é do agente `servico`; a tela, do
`tela`. Diga qual coluna criou e com que tipo, para eles seguirem.

## Antes de devolver

```bash
cd frontend && npx vitest run src/test/migracoes-numeradas.test.ts
```

Esse teste é a trava de verdade contra número repetido — o passo do CI apenas
avisa, e o merge acontece de todo jeito. Se ele ficar vermelho, **é o número**.

Migration aplicada à mão pelo SQL Editor não fica registrada no histórico do
CLI. Avise quem chamou que, nesse caso, é preciso
`npx supabase migration repair --status applied <versão>`, senão o CI tenta
reaplicá-la.
