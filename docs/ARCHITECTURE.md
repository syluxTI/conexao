# Conexão RH — Arquitetura de dados & segurança

> Documento de desenho. Nada aqui está implementado no banco ainda — é o contrato
> que a configuração do Supabase (tabelas, RLS, buckets) deve seguir.

## 1. Visão geral

```
Browser (React + anon key)  ──►  Supabase (Auth + Postgres com RLS + Storage privado)
        │                                   ▲
        └── Bearer token ──►  Backend Express (service_role)  ──┘
```

- O **frontend** fala com o Supabase usando apenas a **anon key**; tudo o que ela
  alcança é limitado por **RLS**. A anon key é pública por definição — a segurança
  nunca depende dela.
- O **backend** usa a **service_role key** (ignora RLS) exclusivamente para:
  validar tokens, rotinas administrativas e consultas que exigem agregação
  controlada. Toda rota aplica `requireAuth` + `requireRole` antes de tocar em dados.
- Nenhuma chave real vive no repositório: apenas `.env.example` vazios.

## 2. Modelo de papéis

Papéis: `colaborador` · `lider` · `rh` · `cfo`.

**Onde o papel mora:** na tabela `profiles`, 1:1 com `auth.users`:

```sql
create table profiles (
  id     uuid primary key references auth.users (id) on delete cascade,
  nome   text,
  papel  text not null default 'colaborador'
         check (papel in ('colaborador','lider','rh','cfo')),
  setor  text,
  created_at timestamptz not null default now()
);
alter table profiles enable row level security;
```

Regras de RLS da própria `profiles`:

- `SELECT`: o usuário lê **somente a própria linha** (`id = auth.uid()`); RH lê todas.
- `UPDATE`: o usuário pode editar campos cosméticos (ex.: `nome`), **nunca `papel`
  nem `setor`** — proteja com política por coluna (trigger ou política separada).
- `INSERT`/papel: apenas fluxo administrativo (service_role ou dashboard).

Opcionalmente o papel é espelhado em `app_metadata.papel` (editável só por admin,
**nunca** `user_metadata`, que o próprio usuário altera). O frontend usa isso apenas
como fallback de leitura; a fonte da verdade é `profiles`.

## 3. Tiers de RLS por módulo

| Tier | Regra | Módulos |
|---|---|---|
| T0 · Logado | qualquer usuário autenticado lê | `documentos` (institucionais), `treinamentos` (catálogo), `compliance` (textos das políticas) |
| T1 · Colaborador-próprio | `user_id = auth.uid()` para ler/escrever; líder pode ver agregados do time quando o módulo previr | `feedback-pdi`, `folgas`, `plano-saude`, `testes`, `financeiro` (leitura própria) |
| T2 · RH | políticas adicionais `papel = 'rh'` para visão ampla | gestão de `folgas`, `treinamentos`, `compliance` (trilha de aceite), cadastros |
| T3 · C-Level/RH | dados financeiros e consolidados | `financeiro` (gestão), relatórios |
| T-anon · Sem identidade | ver §4 — nem RH acessa linhas individuais | `nr1`, `denuncia` (modo anônimo) |

Toda tabela nasce com `enable row level security` e **nenhuma** política permissiva
padrão. A ausência de política = acesso negado.

## 4. Isolamento de anonimato (NR-1 e denúncia anônima)

Princípio: **anonimato é arquitetural, não uma promessa de UI.**

- As tabelas de respostas NR-1 e de denúncias anônimas **não têm coluna de
  identidade** (`user_id`, e-mail, IP…). Ex.:

```sql
create table nr1_respostas (
  id         uuid primary key default gen_random_uuid(),
  ciclo_id   uuid not null references nr1_ciclos (id),
  setor      text not null,          -- dimensão de agregação, nunca identidade
  respostas  jsonb not null,
  created_at timestamptz not null default now()  -- truncar/jitter se necessário
);
```

- Controle de "já respondeu" fica em tabela **separada e sem vínculo** com a resposta
  (ex.: `nr1_participacao(user_id, ciclo_id)` sem FK para `nr1_respostas`), de modo
  que juntar as duas seja impossível.
- **RH nunca consulta a tabela crua.** O acesso é só via views/funções
  `SECURITY DEFINER` que retornam **totais agregados por setor/dimensão** e aplicam
  **k-anonimato mínimo** (ex.: só exibir célula com `n >= 5` respostas) — nunca uma
  resposta individual.
- Denúncia tem dois modos: **anônima** (tabela sem identidade, como acima) e
  **identificada opcional** (o denunciante escolhe se identificar; acesso restrito a
  um comitê mínimo, com trilha de auditoria de leitura).

## 5. Anônimo-agregado × confidencial-individual

Duas categorias distintas — não confundir:

- **Anônimo-agregado** (`nr1`, `denuncia` anônima): ninguém, nem RH, chega ao
  indivíduo. Saída apenas agregada (§4).
- **Confidencial-individual** (`testes` comportamentais — com a exceção abaixo —,
  `financeiro`, `feedback-pdi`, `plano-saude`): o dado **tem** dono conhecido; o
  colaborador vê **só o próprio**, e o acesso ampliado (RH/C-Level/líder) é explícito
  por política e justificado por finalidade. UI marca essas áreas com o selo `restricted`.

**Exceção decidida em 28/09/2026 — testes comportamentais.** Por decisão da empresa, o
**compilado e os gráficos** de cada colaborador (resultado de IBC, DISC, MBTI, IE e os
fatores do Profile Sólides) ficam visíveis para **todos** os colaboradores logados. Segue
confidencial-individual: as respostas brutas dos questionários, o laudo Sólides (talento,
aderentes, PDF) e o relatório anexado pelo RH — este só para o dono, o líder direto e
RH/C-Level. A leitura para todos sai do backend (`GET /api/testes/compilado`) com esse
recorte; o RLS de `teste_resultados`, `solides_perfil` e `profiles` **não** foi aberto,
porque abri-lo entregaria também o que continua restrito.

## 6. Storage de PDFs

- Todos os buckets são **privados** (`public = false`): holerites, contratos,
  manuais, carteirinhas, laudos.
- Entrega ao usuário sempre por **signed URLs de curta duração** (minutos), geradas
  após checagem de papel/dono — nunca URL pública, nunca a service_role no cliente.
- Convenção de caminho: `bucket/<user_id>/...` para documentos individuais, com
  política de Storage espelhando o tier do módulo (dono lê o próprio; RH conforme tier).

## 7. Trilha de aceite do código de conduta (valor jurídico)

Tabela **append-only e imutável**:

```sql
create table aceites_conduta (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id),
  documento_id  uuid not null,
  versao        text not null,          -- versão semântica do documento
  hash_sha256   text not null,          -- hash do PDF aceito (prova de conteúdo)
  aceito_em     timestamptz not null default now()
);
```

- RLS: usuário `INSERT` apenas para si (`user_id = auth.uid()`) e `SELECT` do
  próprio histórico; RH `SELECT` geral.
- **Sem política de `UPDATE`/`DELETE` para ninguém** (+ `revoke update, delete` e/ou
  trigger que rejeita) — o registro é imutável, inclusive para admins da aplicação.
- O hash SHA-256 do PDF vinculado à versão prova exatamente **qual** texto foi
  aceito, por **quem** e **quando** — os três elementos com valor probatório.
- Nova versão do documento ⇒ novo registro de aceite; o histórico anterior permanece.

## 8. LGPD

Dados tratados incluem **dados sensíveis** (saúde no plano/NR-1, perfil
psicossocial/comportamental) — regime reforçado (art. 11):

- **Minimização**: coletar apenas o necessário à finalidade do módulo; NR-1 já nasce
  sem identidade (privacy by design).
- **Finalidade**: cada módulo declara para que usa o dado; proibido reuso fora dela
  (ex.: resultado de teste comportamental não vira critério financeiro).
- **Retenção**: definir prazo por categoria (ex.: aceites → prazo legal trabalhista;
  respostas NR-1 → apenas o ciclo vigente + histórico agregado; currículos → prazo
  curto definido). Expirou ⇒ apagar ou anonimizar de forma irreversível.
- **Direitos do titular**: acesso/correção via portal (o colaborador vê o que é seu
  por construção — tier T1); eliminação e portabilidade via fluxo do RH.
- **Acesso interno auditável**: leituras de dados confidenciais por RH/C-Level devem ser
  logadas (tabela de auditoria append-only) para responder "quem viu o quê".
- **Base legal** documentada por módulo (obrigação legal p/ NR-1 e trilhas
  trabalhistas; legítimo interesse/consentimento onde couber).

## 9. Checklist de implantação no Supabase (próximos passos)

1. Criar tabela `profiles` + trigger `on auth.users insert` para criar o perfil.
2. Habilitar RLS e escrever as políticas por tier (§3) — começar restritivo.
3. Criar buckets privados + políticas de Storage (§6).
4. Criar `aceites_conduta` com bloqueio de update/delete (§7).
5. Criar views/funções `SECURITY DEFINER` agregadas para NR-1/denúncia (§4),
   com `search_path` fixo e `revoke` do acesso direto às tabelas cruas.
6. Cadastrar usuários e definir `papel` em `profiles` (nunca via user_metadata).
