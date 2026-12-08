/**
 * Busca das fontes do dashboard. É a camada IMPURA: só lê e devolve;
 * toda decisão vive em `lib.ts`, que é puro e testado.
 *
 * Duas escolhas que valem explicação:
 *
 * · SEM rota agregadora nova. Com `service_role` ela viraria o lugar onde a
 *   autorização de nove módulos é rederivada à mão — a classe de bug que
 *   `podeDecidir` gasta 35 linhas prevenindo e que o RLS resolve de graça. Sem
 *   `service_role` seria a mesma leitura, um hop mais longe. Some-se que todo
 *   `*.service.ts` existe em duas cópias (Express + Edge). O padrão do projeto é
 *   ler direto com a anon key; `PeoplePage` já dispara 13 queries.
 *
 * · `allSettled` e não `all`: o builder do supabase-js RESOLVE com
 *   `{data: null, error}` em erro de RLS, mas `apiFetch` LANÇA (inclusive quando
 *   falta VITE_API_URL). Com `all`, a única fonte que lança derrubaria as outras
 *   oito. Fonte que falha deixa seu campo `undefined`, e `montarDashboard` remove
 *   os cards dela em vez de mostrar travessão.
 *
 * Pedimos só o que o papel alcança. Isso não é segurança — o RLS é —, é economia
 * e ausência de erro decorativo no console.
 */
import type { Funcao, Role } from '../../shared/lib/roles'
import { vePainelDeAprovacoes } from '../../modules/folgas/decisao'
import { funcaoNaFolga } from '../../modules/folgas/lib'
import { supabase } from '../../shared/services/supabaseClient'
import { apiFetch } from '../../shared/services/api'
import type { DashFontes, SaldoDash, ValorMensalDash } from './lib'

export interface ResultadoFontes {
  fontes: DashFontes
  falhas: string[]
}

type Coletor = { nome: string; aplicar: (f: DashFontes) => Promise<void> }

/** Contagem sem trazer linha: o Postgres nunca serializa o registro. */
async function contar(tabela: string, coluna: string, valor: string): Promise<number> {
  const { count, error } = await supabase
    .from(tabela)
    .select('id', { count: 'exact', head: true })
    .eq(coluna, valor)
  if (error) throw new Error(error.message)
  return count ?? 0
}

/**
 * Conta as linhas cuja coluna está em QUALQUER um dos valores.
 *
 * Existe por causa das três etapas do adiantamento (0127): "pendente" deixou de
 * ser um status só e passou a ser um conjunto deles.
 */
async function contarEm(tabela: string, coluna: string, valores: readonly string[]): Promise<number> {
  const { count, error } = await supabase
    .from(tabela)
    .select('id', { count: 'exact', head: true })
    .in(coluna, valores as string[])
  if (error) throw new Error(error.message)
  return count ?? 0
}

/** Envelopa uma leitura direta: erro de RLS vira exceção, para o allSettled pegar. */
async function linhas<T>(nome: string, promessa: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await promessa
  if (error) throw new Error(`${nome}: ${error.message}`)
  return data ?? []
}

/**
 * `papelReal` decide as fontes AGREGADAS (é ele que o RLS aplica) e `papelExibido`
 * decide as PRÓPRIAS (own é own em qualquer papel, e o RLS libera).
 *
 * Sem essa distinção a prévia "ver como colaborador" mostrava um único card, o que
 * engana tanto quanto inflar números: sugere que a tela do colaborador é pobre,
 * quando ela tem até seis indicadores. E as agregadas não são buscadas durante a
 * prévia porque `montarDashboard` as descarta de todo jeito — seria requisição à toa.
 */
export async function buscarFontes(
  papelReal: Role | null,
  papelExibido: Role | null,
  meuId: string,
  funcao: Funcao | null = null,
): Promise<ResultadoFontes> {
  const fontes: DashFontes = {}
  const falhas: string[] = []
  if (papelReal == null) return { fontes, falhas }

  const previaAtiva = papelExibido != null && papelExibido !== papelReal
  const ehGestao = !previaAtiva && (papelReal === 'lider' || papelReal === 'rh' || papelReal === 'cfo')
  const papel = papelReal
  const coletores: Coletor[] = []

  /* ---------- comum a todos ---------- */

  coletores.push({
    nome: 'ausencias',
    aplicar: async (f) => {
      f.ausencias = await linhas(
        'ausencias',
        supabase
          .from('ausencias')
          .select('id, user_id, tipo, data_inicio, data_fim, periodo, status, dias'),
      )
    },
  })

  /* ---------- só do colaborador (métricas próprias) ---------- */

  if (papelExibido === 'colaborador') {
    coletores.push(
      {
        nome: 'saldo de recesso',
        aplicar: async (f) => {
          f.saldoRecesso = await apiFetch<SaldoDash>(`/api/folgas/saldo?userId=${meuId}`)
        },
      },
      {
        nome: 'politicas',
        aplicar: async (f) => {
          const [pol, ace] = await Promise.all([
            linhas('politicas', supabase.from('politicas').select('id, chave, titulo, ativo, obrigatoria, versao_atual_id')),
            linhas('aceites_conduta', supabase.from('aceites_conduta').select('id, user_id, politica_id, politica_versao_id')),
          ])
          f.politicas = pol as DashFontes['politicas']
          f.aceites = ace as DashFontes['aceites']
        },
      },
      {
        nome: 'testes',
        aplicar: async (f) => {
          const res = await linhas<{ teste: string }>(
            'teste_resultados',
            supabase.from('teste_resultados').select('teste').eq('user_id', meuId),
          )
          f.testesFeitos = res.map((r) => r.teste)
        },
      },
      {
        nome: 'NR-1',
        aplicar: async (f) => {
          const ciclos = await linhas<{ id: string }>(
            'nr1_ciclos',
            supabase.from('nr1_ciclos').select('id').eq('status', 'aberto'),
          )
          f.cicloNr1Aberto = ciclos.length > 0
          if (ciclos.length === 0) {
            f.nr1Respondido = true
            return
          }
          const part = await linhas<{ ciclo_id: string }>(
            'nr1_participacao',
            supabase.from('nr1_participacao').select('ciclo_id').eq('user_id', meuId),
          )
          f.nr1Respondido = part.some((p) => p.ciclo_id === ciclos[0].id)
        },
      },
    )
  }

  /* ---------- gestão ---------- */

  if (ehGestao) {
    coletores.push(
      {
        nome: 'profiles',
        aplicar: async (f) => {
          f.perfis = await linhas('profiles', supabase.from('profiles').select('id, nome, papel, gestor_id'))
        },
      },
      {
        nome: 'vagas',
        aplicar: async (f) => {
          f.vagasAbertas = await contar('vagas', 'status', 'aberta')
        },
      },
      {
        nome: 'metas',
        aplicar: async (f) => {
          // Com o dono: é por ele que `semDesligados` tira a meta de quem saiu.
          f.metas = await linhas('metas', supabase.from('metas').select('user_id, status, data_venc'))
        },
      },
    )
  }

  /*
   * Só os NOMES, e só para quem alcança a fila de folgas sem ser gestão.
   *
   * É o caso das duas funções do financeiro: elas decidem ausência desde a
   * mudança em `decisao.ts`, mas não leem vaga nem meta. Entrar no `ehGestao`
   * acima traria os três coletores juntos e os dois últimos voltariam 403 do
   * RLS — erro decorativo no console e duas linhas em `falhas` que a tela
   * mostraria ao usuário sem que nada estivesse errado.
   */
  if (!previaAtiva && !ehGestao && vePainelDeAprovacoes(papel, funcaoNaFolga(funcao))) {
    coletores.push({
      nome: 'profiles',
      aplicar: async (f) => {
        f.perfis = await linhas('profiles', supabase.from('profiles').select('id, nome, papel, gestor_id'))
      },
    })
  }

  if (!previaAtiva && papel === 'lider') {
    coletores.push({
      nome: 'destaques',
      aplicar: async (f) => {
        const competencia = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`
        const meus = await linhas<{ id: string }>(
          'destaques',
          supabase.from('destaques').select('id').eq('autor_id', meuId).eq('competencia', competencia),
        )
        f.destaqueDoMesEnviado = meus.length > 0
      },
    })
  }

  /*
   * A etapa do CRO (0099): só para quem tem a função — quantas diárias de evento
   * esperam por ele. O RLS da 0099 entrega as diárias ao CRO.
   */
  if (!previaAtiva && funcao === 'aprovador_cro') {
    coletores.push({
      nome: 'diarias_do_cro',
      aplicar: async (f) => {
        // Sem as do próprio CRO: ninguém decide o que pediu ou recebe, e contá-las
        // acenderia uma pendência sem botão do outro lado.
        const { count, error } = await supabase
          .from('solicitacoes_financeiras')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'aguardando_cro')
          .neq('solicitante_id', meuId)
          .neq('beneficiario_id', meuId)
        if (error) throw new Error(`diarias_do_cro: ${error.message}`)
        f.diariasAguardandoCro = count ?? 0
      },
    })
  }

  /*
   * QUEM FOI DESLIGADO, para todo mundo que enxerga o time — e não só RH/C-Level.
   *
   * Até aqui isto lia a tabela `desligamentos` direto, e só para RH/C-Level: a
   * policy (0004) devolve zero linhas ao líder e às funções do financeiro. Sem a
   * lista, o líder via o pedido de folga e a ausência de um liderado que já saiu
   * — o RLS de `ausencias` não esconde a linha do desligado, e nem deveria.
   * `desligados_ids()` (0049) entrega só os ids a qualquer autenticado, sem
   * motivo, data ou observação da saída; é a mesma porta do calendário de Folgas
   * e do seletor do PDI. O corte em si é de `semDesligados`, em `lib.ts`.
   */
  if (!previaAtiva && (ehGestao || vePainelDeAprovacoes(papel, funcaoNaFolga(funcao)))) {
    coletores.push({
      nome: 'desligados',
      aplicar: async (f) => {
        const res = await linhas<{ user_id: string }>('desligados_ids', supabase.rpc('desligados_ids'))
        f.desligados = res.map((r) => r.user_id)
      },
    })
  }

  if (!previaAtiva && papel === 'rh') {
    // Exclusivo do RH: a policy de `adiantamentos` (0007_financeiro.sql:56) usa
    // `current_papel() = 'rh'` e não `in ('rh','cfo')` como todas as outras. Para o
    // C-Level a tabela volta VAZIA sem erro — pedir aqui só produziria um card zerado
    // e permanentemente errado. Correção pendente em migration própria.
    coletores.push({
      nome: 'adiantamentos',
      aplicar: async (f) => {
        /*
         * AS TRÊS ETAPAS, e não o antigo 'solicitado' (0127).
         *
         * O card conta o que ainda espera decisão, e isso deixou de ser um
         * status só: o pedido espera o CRO, depois o CFO, depois o Financeiro.
         * Contar só 'solicitado' daria ZERO para sempre depois da migration,
         * que converteu as linhas — um card permanentemente vazio, sem erro
         * nenhum para avisar. `solicitado` fica na lista pela janela de deploy,
         * em que a edge function antiga ainda o grava.
         */
        f.adiantamentosSolicitados = await contarEm('adiantamentos', 'status', [
          'aguardando_cro',
          'aguardando_cfo',
          'aprovado_para_pagamento',
          'solicitado',
        ])
      },
    })
  }

  if (!previaAtiva && (papel === 'rh' || papel === 'cfo')) {
    // Aqui NÃO se repete a limitação dos adiantamentos logo acima: a policy de
    // `solicitacoes_financeiras` (0056) libera `current_papel() in ('rh','cfo')`,
    // como quase todas as outras, então o C-Level recebe as mesmas linhas.
    //
    // Traz-se `status` e `prazo_em` em vez de duas contagens: o painel precisa
    // saber QUANTAS estouraram o prazo de 48h, e isso não sai de um `count`.
    // São poucas linhas — a fila do CFO é a fila do que ninguém decidiu ainda.
    coletores.push({
      nome: 'solicitações',
      aplicar: async (f) => {
        f.solicitacoes = await linhas<{ status: string; prazo_em: string }>(
          'solicitacoes_financeiras',
          supabase
            .from('solicitacoes_financeiras')
            .select('status, prazo_em')
            .in('status', ['aguardando_aprovacao', 'aprovada'])
            // A NOTA FISCAL NÃO ENTRA NA CONTA. Ela nasce
            // 'aguardando_aprovacao' como todas, mas deixou de passar pela mesa
            // do CFO (0077): quem a "decide" é o Financeiro registrando o
            // pagamento, na aba dela. Contada aqui, o painel diria "12
            // aguardando decisão" e a fila da aba Aprovações abriria vazia — e
            // o relógio das 48h ficaria vermelho por um prazo que não vale
            // para ela.
            .neq('tipo', 'nota_fiscal'),
        )
      },
    })
  }

  if (!previaAtiva && papel === 'cfo') {
    coletores.push({
      nome: 'fichas',
      aplicar: async (f) => {
        // Com o dono: é por ele que `semDesligados` tira o contrato de quem saiu
        // do custo mensal — a ficha do desligado continua no banco, e deve.
        f.valoresMensais = await linhas<ValorMensalDash>(
          'fichas',
          supabase.from('fichas').select('user_id, valor_mensal'),
        )
      },
    })
  }

  const resultados = await Promise.allSettled(coletores.map((c) => c.aplicar(fontes)))
  resultados.forEach((r, i) => {
    if (r.status === 'rejected') {
      falhas.push(`${coletores[i].nome}: ${r.reason instanceof Error ? r.reason.message : 'falha na leitura'}`)
    }
  })

  return { fontes, falhas }
}
