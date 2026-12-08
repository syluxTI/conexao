# CLAUDE.md

Orientações para o Claude Code (claude.ai/code) trabalhar neste repositório.

## Comandos

```bash
npm run dev            # frontend (5173) + backend (3001), Supabase HOSPEDADO
npm run dev:local      # idem, mas contra o stack Supabase local (portas 5434x)
npm test               # suíte inteira, uma vez — o mesmo que o CI roda
npm run test:watch     # reexecuta ao salvar; deixe rodando enquanto trabalha
npm run test:coverage  # com relatório de cobertura
npm run lint           # oxlint no frontend
npm run typecheck      # tsc -b no frontend (inclui os testes) + tsc no backend
npm run build          # typecheck + vite build do frontend

npm --prefix frontend exec vitest run src/shared/lib/__tests__/mascaras.test.ts  # um arquivo só
```

⚠️ Rode o vitest **de dentro de `frontend/`** ou pelos scripts acima. Chamado da
raiz sem o script, ele não carrega o `frontend/vitest.config.ts`, cai em ambiente
Node sem DOM e **todo teste de componente falha de uma vez** — o sintoma clássico
de config não carregado, não de código quebrado.

## Antes de publicar

Rode `npm test` antes de abrir PR ou empurrar para a `main`. Um hook
(`.claude/hooks/testes-antes-de-publicar.sh`) cancela esses comandos se a suíte
estiver vermelha; ele existe porque exigir status verde no GitHub depende de
branch protection, indisponível em repositório privado no plano gratuito. Push de
branch de trabalho não é bloqueado — vermelho em trabalho em andamento é normal.

Toda mudança entra por **PR para a main**, nunca por push direto.

## Testes

Vitest 4 + jsdom + Testing Library. Arquivos em `__tests__/` ao lado do código.

- **Vitest 4, não 3** — o frontend usa Vite 8 e o vitest@3 depende de `vite ^5|^6|^7`.
- **Sem `@testing-library/user-event`**, só `fireEvent`. O `keypress` que o
  user-event emite não seta `which`, que é o que o fallback do React exige.
- Nomes de `it()` em **português**, descrevendo a regra e não a mecânica
  ("preserva o X final paulista", não "testa somenteRg").
- Escreva o teste **vermelho antes** da correção. Teste que nasce verde não está
  medindo o que se pensa.
- Cobertura sem threshold; o `include` do coverage aponta só para o que a suíte
  cobre de verdade.
- O `tsc` do `npm run build` **não** confere os testes: o Railway builda só a
  pasta `frontend/`, e há teste que importa `backend/src`. O tipo deles é
  conferido por `npm --prefix frontend run typecheck:testes`, que o CI roda.

Cuidado conhecido: `formatarBRL` usa `toLocaleString('pt-BR')`, que devolve
**espaço não-quebrável** — `toBe('R$ 3.500,00')` com espaço normal falha.

## Arquitetura

Monorepo **sem npm workspaces**: a raiz orquestra com `npm --prefix`. Por isso
`npm ci` na raiz não instala os filhos — são três invocações (ver `.github/workflows/ci.yml`).

- `frontend/` — Vite + React 19 + TypeScript + Tailwind v4. Publicado pela
  integração git da Netlify (`netlify.toml`).
- `backend/` — Node + Express + TypeScript. **Não roda em produção.**
- `supabase/functions/api/` — o backend de verdade em produção (Deno + Hono).
  **Os `*.service.ts` são cópias quase literais dos de `backend/`** (divergem só
  em imports e classe de erro). Mudou um, mude o outro, e confira com:
  `diff backend/src/modules/X/X.service.ts supabase/functions/api/modules/X/X.service.ts`
- `supabase/migrations/` — SQL numerado e idempotente, colável no SQL Editor.

O deploy de migrations e edge functions é automático via
`.github/workflows/deploy-supabase.yml`, e o job das funções **depende** do de
migrations: função nova sobre banco antigo faz o Postgres recusar a escrita.
Nunca inverta essa ordem.

Sem o Actions (billing, cota de minutos), há duas saídas, e as duas publicam
a `origin/main`: a variável `RUNS_ON=self-hosted` do repositório manda os jobs
para o runner próprio (`scripts/instalar-runner.sh`), e `npm run deploy:supabase`
faz o mesmo deploy do terminal, na mesma ordem.

O **vigia** (`scripts/vigia-deploy.sh --instalar`) faz isso sozinho: um timer de
usuário que, a cada 10 min, confere se a `origin/main` está publicada e, se o
job do Actions nem começou (billing, cota) ou travou, publica pelo runner
próprio — ou pelo `deploy-supabase.sh`, se houver credenciais locais
(`--credenciais`). Deploy que **rodou e falhou** ele não repete: avisa e para.
Mexeu no script? `--instalar` de novo — o timer executa uma cópia.

Migration aplicada à mão pelo SQL Editor **não fica registrada** no histórico do
CLI — registre com `npx supabase migration repair --status applied <versão>`,
senão o CI tenta reaplicá-la.

**O número da migration é único no repositório.** Ele é o `version` da tabela de
histórico do CLI, que é primary key: dois arquivos com o mesmo prefixo fazem o
`db push` abortar — e leva junto as migrations seguintes e o deploy das edge
functions, que depende dele. Antes de numerar, confira o maior número **em todas
as branches**, não só na sua. Quem já quebrou: as duas `0085` de 24/09/2026
(ver `frontend/src/test/migracoes-numeradas.test.ts`). Renumere sempre a mais
nova: número já registrado no remoto sem arquivo local faz o `db push` recusar
até alguém rodar `migration repair`.

## Tema claro e escuro

O tema é um atributo do `<html>` (`data-tema="claro" | "escuro"`), escrito por
`frontend/src/shared/lib/tema.ts` e trocado pela chave na lateral (seção
"Aparência"). O `index.html` pinta antes do React, num script inline — sem isso
a página nasce branca e pisca para o escuro.

**TODA tela tem a chave, e isso já é automático.** Dentro do portal ela está na
lateral; fora dele (login, primeiro acesso, convite, candidatura, banco de
talentos, formulários de saída) quem a monta é a `Raiz` do roteador
(`shared/layouts/Raiz.tsx`), como pílula flutuante — o mesmo componente
`ChaveDeTema`, só com outro pouso. **Tela nova não precisa fazer nada**: entre
em `ROTAS` (`routes/index.tsx`) e a chave vem junto. Só quem criar um LAYOUT
novo com chave própria marca a rota dele com `handle: CHAVE_NA_LATERAL`, senão
a tela fica com duas — e duas chaves têm o mesmo nome acessível. A regra é
guardada por `shared/components/__tests__/chave-de-tema-flutuante.test.tsx`,
que lê a tabela de rotas: rota pendurada fora da `Raiz` nasce vermelha.

**Cor nova vai em token, nunca na mão.** O escuro é uma redefinição dos tokens
do `:root` (ver `[data-tema='escuro']` no fim do `index.css`), e cor escrita
direto na regra não vira — fica clara dentro da tela escura. Os pares de
etiqueta já têm nome: `--ok-*`, `--aviso-*`, `--erro-*`, `--info-*`,
`--neutro-*`, `--rosa-*`, `--teal-*`, `--roxo-*`; superfícies são `--canvas`,
`--card`, `--campo` e `--flutuante`, nessa ordem de elevação.

`--blue`/`--navy` são **cor de texto** e clareiam no escuro; preenchimento
sólido com texto branco em cima usa `--fundo-acento`/`--fundo-navy`, que não
clareiam. Trocar um pelo outro é o jeito mais rápido de apagar um botão.

Em string de SVG ou `style` inline (gráficos do People, radar dos Testes), use
`var(--token, #corAntiga)`: o segundo valor é o que o **PDF** imprime, porque a
janela do relatório tem folha própria e não conhece os tokens.

`shared/lib/__tests__/tema.test.ts` lê o `index.css` e mede o contraste de cada
token de texto contra as quatro superfícies (AA: 4.5, e 3.0 para `--muted` e
`--placeholder`). Escureceu um token de texto e a suíte ficou vermelha? É esse
teste, e ele está certo.

## Imagem

Nenhuma tela baixa arquivo de imagem cheio do Storage. Quem assina é o helper
`backend/src/lib/imagem.ts` (par em `supabase/functions/api/_shared/imagem.ts`,
arquivos **idênticos byte a byte**, sem import nenhum), e cada chamada diz a
MEDIDA do uso: `rosto` (160px, avatar de lista), `rostoGrande` (480px, ficha e
Minha conta), `arte` (1080px, Criativos), `capa`, `conteudo`, `bandeira`,
`miniatura` — ou `original`, que é o único jeito de sair o arquivo como entrou.

⚠️ **O recorte vive no token da URL assinada**, e isso manda em três coisas:

1. **`createSignedUrls` (lote) IGNORA `transform`.** Devolve `/object/sign/…`
   com um token sem transformações — silenciosamente, sem erro. Por isso lista
   usa `urlsDeImagens`, que assina uma por uma (8 em paralelo) com cache de
   memória. Parece desperdício e não é: numa foto de ficha real medida,
   `original` = 4.244.304 bytes e `rosto` = 4.324.
2. **Reescrever a URL no cliente de `/object/sign/` para `/render/image/sign/`
   não recorta.** Os `width`/`height` do query são descartados quando o token
   não os traz; o que se ganha é só o reencode em WebP (a mesma foto: 186.776
   bytes). Já houve uma versão assim no tempo de casa — não volte a ela.
3. **O WebP vem do `Accept` do navegador.** Nunca passe `format: 'origin'`: ele
   desliga a conversão e devolve PNG, 6× maior.

Na entrada, o navegador comprime ANTES de subir (`frontend/src/shared/lib/imagem.ts`):
redimensiona pelo lado maior e reencoda em WebP. Falta de canvas, formato que o
canvas estragaria (SVG, GIF) ou resultado maior que o original devolvem o
arquivo intacto — compressão nunca bloqueia envio.

Duas exceções deliberadas: **anexo de teste sai em JPEG**, porque
`testes.service.ts` confere os magic bytes e só conhece PDF/PNG/JPEG; e
**documento de ficha (RG, comprovante) não é comprimido** — é arquivo de
conferência, não ilustração.

## E-mail transacional (0123)

O portal manda **dois** e-mails, e a diferença entre eles é o que importa:

1. **O acesso da entrevista de saída** (link de uso único, login e senha) para
   quem acaba de ser desligado no Cadastro. **Carrega credencial.**
2. **O convite de uma pesquisa da empresa** — o "Link de formulário" da aba
   Pesquisas: o RH marca colaboradores ativos e dispara `/formulario/<id>` para
   cada um. **Não carrega credencial nenhuma**: quem recebe está no quadro e
   entra com o login de sempre; o link é o mesmo para todos os destinatários, e
   quem identifica a resposta é a sessão de quem abre.

Os dois saem por fora do Auth, via Resend, na conta e no domínio já verificados
do BRL Labs (`mail.brleducacao.com.br`) — os dois projetos Supabase são
separados, o que se reaproveita é a conta e o padrão de envio.

```
backend/src/lib/email.ts                        transporte + ambiente (process.env)
supabase/functions/api/_shared/email.ts         o mesmo, com Deno.env
backend/src/modules/pesquisas/saidaEmail.ts     o conteúdo da saída    — SEM imports, nas duas pontas
backend/src/modules/pesquisas/pesquisaEmail.ts  o conteúdo do convite  — idem
```

A divisão não é estética: os dois arquivos de conteúdo não importam nada para
que a suíte possa **executar** os templates. Qualquer import que puxe
`config/env.ts` derruba o vitest inteiro, porque aquele módulo valida o
ambiente no import e chama `process.exit(1)`.

⚠️ **Não copie um template no outro para "ficar igual".** `saidaEmail.ts` tem a
caixa de credencial (login e senha em monoespaçada); copiá-la para o convite
distribuiria senha para a empresa inteira num clique.
`convite-de-pesquisa-por-email.test.ts` guarda essa fronteira.

**O SMTP do Auth continua desligado** — recuperação de senha segue sendo o RH
gerando uma nova pela ficha.

Variáveis (todas **opcionais**; sem elas o portal sobe, o desligamento funciona
e a pesquisa é criada, só não sai e-mail — o envio devolve
`skipped`/`no_resend_key`, e cada tela cai no plano B de copiar à mão: a da
saída mostra link, login e senha; a do convite mostra o link do formulário e
diz nominalmente quem ficou sem):

| Variável | Onde | Default |
| --- | --- | --- |
| `RESEND_API_KEY` | `backend/.env` e `supabase secrets set` | vazia = não manda |
| `EMAIL_FROM` | idem | `Conexão RH · BRL <noreply@mail.brleducacao.com.br>` |
| `APP_URL` | idem | a primeira origem de `CORS_ORIGIN` |

Em produção os segredos são da **função**, não do repositório — o passo
"Sincronizar os segredos do e-mail" do `deploy-supabase.yml` publica
`RESEND_API_KEY` (de `secrets`) e `APP_URL` em cada deploy.

## Agentes e trabalho em paralelo

Há quatro agentes em `.claude/agents/`, e a divisão entre eles **não é por
assunto, é por risco de colisão**:

| Agente | Território | Em paralelo? |
| --- | --- | --- |
| `tela` | `frontend/src/**` | sim, em worktree |
| `servico` | os pares `*.service.ts`, controllers e rotas | sim, em worktree |
| `migration` | `supabase/migrations/**` | **NUNCA dois** |
| `revisor` | nada (só lê e roda a suíte) | sim, quantos quiser |

### Para escrever em paralelo, `isolation: "worktree"`

Dois agentes com `Write`/`Edit` na mesma árvore se sobrescrevem **em silêncio**:
cada um leu o arquivo antes do outro gravar, e o segundo `Write` apaga o
primeiro sem conflito e sem aviso. Quem chama precisa passar
`isolation: "worktree"` — cada agente ganha uma cópia git do repositório, e as
mudanças voltam para você mesclar.

Agente só de leitura (`revisor`, ou o `Explore` embutido) **não** precisa de
worktree e pode ser disparado à vontade, vários de uma vez.

### As três colisões que worktree NÃO resolve

1. **Número de migration.** É o `version` da tabela de histórico do CLI, que é
   primary key. Dois agentes isolados leem o mesmo `0125` como último e criam
   `0126` cada um — e o `db push` aborta levando junto todas as migrations
   seguintes e o deploy das funções. Foi o incidente das duas `0085`. **Só o
   agente `migration` cria migration, e um por vez.**
2. **Os pares `*.service.ts`.** Um agente editando a cópia do `backend/` e
   outro a do edge produz dois arquivos que não casam e um teste de paridade
   vermelho que nenhum dos dois entende. **O par é uma unidade: um agente só,
   editando os dois.**
3. **`frontend/src/index.css`.** Dezessete mil linhas num arquivo só. Dois
   agentes mexendo nele em worktrees diferentes dá conflito de merge na certa —
   quem precisar acrescentar estilo, acrescenta **no fim**, em bloco com
   cabeçalho, e não reorganiza o que já está lá.

### `npm run paridade`

Mapa das duas cópias do backend: corta o bloco de imports e a classe de erro (as
divergências que este arquivo autoriza) e mostra a primeira linha que difere de
verdade.

⚠️ **É mapa, não veredicto.** Medindo os 36 pares, 22 divergem por diferenças
legítimas de plataforma que não estavam documentadas em lugar nenhum:
`req.user` (Express) x `usuário` (Hono), `randomUUID()` de `node:crypto` x
`crypto.randomUUID()` global do Deno, o tipo do arquivo do multer x o
`Uint8Array` do edge. Olhe o par que você editou; ignore o resto. O script sai 1
apenas quando diverge um par da lista `ESTRITOS` — hoje
`pesquisas/saida.service.ts`, que tem teste exigindo igualdade total.

## Segurança

Ver [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) antes de criar tabela ou bucket.

- A chave **service_role ignora RLS** e vive só em `backend/.env`. Nunca em
  código, nunca em variável `VITE_*`, nunca no browser.
- **RLS sempre ativo**; o frontend usa apenas a anon key.
- **Nunca commitar `.env`/`.env.local`.**
- Anonimato (NR-1, denúncia) e confidencialidade por papel são requisitos de
  arquitetura, não detalhe de implementação.

## Dado legado

As fichas antigas guardam texto livre em campos hoje mascarados — `'a combinar'`
num telefone, `'M'` num tamanho de calça, `'Itau'` num banco. **Normalizar isso
devolveria vazio e o próximo save gravaria NULL, sem erro e sem log.**

`cabeNaMascara()` existe para isso: valor que não cabe na máscara é mantido como
está, e só converte se o usuário reescrever o campo. Qualquer código novo que
normalize campo de ficha precisa respeitar essa regra — foi a origem de dois bugs
reais.
