# Conexão RH

Portal interno de RH da **BRL Educação**. Monorepo com frontend (Vite + React +
TypeScript + Tailwind v4) e backend (Node + Express + TypeScript), usando Supabase
como Auth/banco/Storage.

## Módulos

| Módulo | Descrição |
|---|---|
| `auth` | Login (Supabase Auth), sessão e papel do usuário (`colaborador` · `lider` · `rh` · `cfo`) |
| `denuncia` | Canal de denúncia com modo anônimo (sem vínculo de identidade) |
| `compliance` | Código de conduta, políticas e trilha de aceite imutável |
| `documentos` | Documentos institucionais (PDFs em buckets privados + signed URLs) |
| `feedback-pdi` | Ciclos de feedback 1:1 e PDI individual |
| `financeiro` | Holerites e dados financeiros individuais (confidencial) |
| `folgas` | Folgas, recessos e aprovações |
| `nr1` | Avaliação psicossocial NR-1 — respostas 100% anônimas, RH vê só agregados |
| `plano-saude` | Plano de saúde e dependentes (dado sensível LGPD) |
| `testes` | Testes comportamentais (resultado individual confidencial) |
| `treinamentos` | Trilhas de treinamento |

Os módulos estão como placeholders roteados e protegidos por papel; a fundação
(auth, layout, RLS por desenho, API) está pronta para recebê-los.

## Pré-requisitos

- **Node 22** (npm 10)
- Um projeto no [Supabase](https://supabase.com) (para preencher os `.env`)
- Docker — só se for usar o [stack Supabase local](#supabase-local-opcional-precisa-de-docker)

## Setup

```bash
git clone git@github.com:GitBRL/conexao-brl.git
cd conexao-brl
npm install            # instala o concurrently da raiz
npm run install:all    # instala frontend e backend
```

### Variáveis de ambiente (obrigatório)

Os arquivos `.env` reais **não vão para o git**. Crie-os a partir dos exemplos:

```bash
cp backend/.env.example  backend/.env
cp frontend/.env.example frontend/.env.local 
```

Preencha com os valores do painel do Supabase (**Settings → API**):

- `backend/.env`
  - `SUPABASE_URL` → Project URL
  - `SUPABASE_SERVICE_ROLE_KEY` → chave `service_role` (⚠️ só no backend)
  - `PORT=3001` · `CORS_ORIGIN=http://localhost:5173`
- `frontend/.env.local`
  - `VITE_SUPABASE_URL` → Project URL
  - `VITE_SUPABASE_ANON_KEY` → chave `anon public` (a única que pode ir ao browser)

O backend **não sobe** se faltar variável (validação fail-fast em
`backend/src/config/env.ts`); o frontend lança erro claro na mesma situação.

## Rodando

```bash
npm run dev            # frontend (5173) + backend (3001) juntos
# ou separadamente:
npm --prefix frontend run dev
npm --prefix backend run dev
```

Sanity check da API: `GET http://localhost:3001/health` → `{"status":"ok"}`.
Rota autenticada de prova: `GET /api/me` com `Authorization: Bearer <access_token>`.

## Supabase local (opcional, precisa de Docker)

Alternativa ao projeto hospedado: sobe Postgres + Auth + Storage + Studio na
máquina via Supabase CLI e aplica `supabase/migrations/` do zero. Bom para testar
migration e RLS sem sujar o banco compartilhado.

```bash
npm run db:start       # sobe o stack e aplica as migrations
npm run dev:local      # frontend + backend apontados para o stack local
npm run db:reset       # recria o banco e reaplica as migrations
npm run db:stop        # derruba (mantém os dados; --no-backup para zerar)
npm run db:status      # URLs e chaves do stack
```

| Serviço | URL |
| --- | --- |
| API / gateway | http://127.0.0.1:54341 |
| Postgres | `postgresql://postgres:postgres@127.0.0.1:54342/postgres` |
| Studio | http://127.0.0.1:54343 |
| E-mails (Mailpit) | http://127.0.0.1:54344 |

Detalhes que fogem do padrão do CLI:

- **Portas 5434x, não 5432x.** Havia outro projeto Supabase local nesta máquina
  ocupando 54321-54327; o deslocamento está em `supabase/config.toml`.
- **`npm run dev` continua apontando para o Supabase hospedado.** O stack local é
  sempre explícito, via `dev:local`. O backend escolhe o arquivo por `ENV_FILE`
  (`backend/.env.supabase-local`); o frontend por modo do Vite
  (`--mode supabase-local` → `frontend/.env.supabase-local.local`, cujo sufixo
  `.local` duplicado é o que vence o `.env.local` do projeto hospedado).
- **`api.auto_expose_new_tables = true`** em `supabase/config.toml`: as migrations
  0001/0002 só fazem `revoke` de privilégios, presumindo o `grant` automático do
  comportamento legado. ⚠️ Esse campo é removido em **2026-10-30** — antes disso as
  migrations precisam de `GRANT` explícito para `anon`/`authenticated`, senão a Data
  API passa a responder 401 `permission denied`.
- As chaves do stack local são as de demonstração fixas do CLI (issuer
  `supabase-demo`), válidas só em 127.0.0.1 — não são segredos, mas os arquivos
  ficam fora do git como todos os outros `.env`.

## Deploy

Três coisas sobem por caminhos diferentes a cada merge na `main`:

| O quê | Como sobe |
|---|---|
| Frontend | Integração git da Netlify (`netlify.toml`) |
| Migrations (`supabase/migrations/`) | GitHub Actions → `supabase db push` |
| Edge Function `api` | GitHub Actions → `supabase functions deploy` |

As duas últimas ficam em `.github/workflows/deploy-supabase.yml`, e o deploy da
função **depende** do job de migrations. Isso não é detalhe de organização: o
backend grava a ficha por `upsert` com a lista de colunas do código, então uma
função nova em cima de um banco antigo faz o Postgres recusar a escrita e
**quebra todo save de ficha**. Com a dependência, migration que falha impede o
deploy da função e produção continua consistente.

Só as funções cujos arquivos mudaram no merge sobem; mudança em
`supabase/functions/_shared/` sobe todas, porque afeta todas.

O workflow precisa de dois secrets do repositório
(**Settings → Secrets and variables → Actions**):

- `SUPABASE_ACCESS_TOKEN` — Personal Access Token (`sbp_…`), em
  [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens)
- `SUPABASE_DB_PASSWORD` — senha do Postgres, em **Project Settings → Database**

> ⚠️ O `db push` aplica o que estiver **pendente segundo o histórico do CLI**
> (`supabase_migrations.schema_migrations` no projeto remoto). Se uma migration
> for aplicada à mão pelo SQL Editor, registre-a também com
> `supabase migration repair --status applied <versão>` — senão o Actions tenta
> reaplicá-la no próximo merge.

## Nota de segurança

- A chave **service_role ignora RLS** e vive apenas em `backend/.env`. Nunca em
  código, nunca em variável `VITE_*`, nunca no browser.
- **RLS sempre ativo** em todas as tabelas; frontend usa somente a anon key.
- **Nunca commitar `.env`/`.env.local`** — o `.gitignore` já bloqueia, não contorne.
- Anonimato (NR-1/denúncia) e confidencialidade por papel são requisitos de
  arquitetura: ver [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) antes de criar
  qualquer tabela ou bucket.
