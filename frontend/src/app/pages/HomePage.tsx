import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, CheckCheck } from 'lucide-react'
import { Block, PageHead } from '../../shared/components'
import { useAuth } from '../../modules/auth/useAuth'
import { useDocumentTitle } from '../../shared/hooks'
import { ROLE_LABEL, isFuncao } from '../../shared/lib/roles'
import { DashDestaques } from '../inicio/DashDestaques'
import { DashRanking } from '../inicio/DashRanking'
import { DashMural } from '../inicio/DashMural'
import { DashQa } from '../inicio/DashQa'
import { DashStats } from '../inicio/DashStats'
import { DashTodo } from '../inicio/DashTodo'
import { DashWeek } from '../inicio/DashWeek'
import { buscarFontes } from '../inicio/fontes'
import { montarDashboard } from '../inicio/lib'
import type { DashFontes } from '../inicio/lib'
import { funcaoNaFolga } from '../../modules/folgas/lib'

/** 'AAAA-MM-DD' de hoje no fuso local. */
function hojeIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Painel de início. Orquestra: busca as fontes e desenha o modelo — nenhum
 * cálculo aqui, tudo em `inicio/lib.ts`, que é puro e testado.
 */
export default function HomePage() {
  useDocumentTitle('Início')
  const { session, role, realRole, funcao } = useAuth()

  const meuId = session?.user.id ?? ''

  /**
   * O Início é sempre o painel do PAPEL da pessoa — nunca o da função.
   *
   * A função específica não tem dashboard: quem tem o acesso do financeiro
   * continua sendo colaborador, e é o painel de colaborador que faz sentido
   * mostrar (as folgas dela, o PDI dela). Os mapas de `app/inicio/lib.ts` são
   * indexados por papel, e uma função ali não teria caso.
   *
   * Desde que o acesso passou a ser derivado do MÓDULO, o Início — que não é
   * módulo — nunca recebe um. Esta linha virou guarda defensiva, e é para
   * ficar: ela custa nada e segura o dia em que alguém acrescentar um jeito
   * novo de a visão chegar aqui. Não apague por parecer morta.
   */
  const papelDoPainel = isFuncao(role) ? realRole : role
  const previaAtiva = papelDoPainel != null && papelDoPainel !== realRole

  const [fontes, setFontes] = useState<DashFontes | null>(null)
  const [falhas, setFalhas] = useState<string[]>([])

  useEffect(() => {
    let vivo = true
    setFontes(null)
    // A busca segue o papel REAL: é ele que o RLS aplica. O papel efetivo só
    // decide o layout — ver o filtro de prévia em `montarDashboard`.
    buscarFontes(realRole, papelDoPainel, meuId, funcao).then((r) => {
      if (!vivo) return
      setFontes(r.fontes)
      setFalhas(r.falhas)
    })
    return () => {
      vivo = false
    }
  }, [realRole, papelDoPainel, meuId, funcao])

  /**
   * AS FONTES AINDA NÃO CHEGARAM, e é uma bandeira só para os três blocos.
   *
   * `role != null` é o que distingue "carregando" de "sem sessão": sem papel
   * não há busca nenhuma em voo, e o painel não espera por nada.
   *
   * Antes isto era um `fontes == null && role != null` escrito na mão só para
   * os KPIs — e as pendências e a semana, que vêm da MESMA busca, nasciam
   * dizendo "Nada aguardando você por aqui. Bom trabalho." para quem tinha
   * aprovações esperando.
   */
  const carregando = fontes == null && role != null

  const modelo = useMemo(
    () =>
      montarDashboard(fontes ?? {}, {
        papel: papelDoPainel,
        // A função VERDADEIRA, e não a da prévia: ela não desenha o painel
        // (ver o comentário acima), só alimenta a regra de quem decide folga —
        // e nessa regra o CRO não entra (`funcaoNaFolga`).                 
        funcao: funcaoNaFolga(funcao),
        meuId,
        hoje: hojeIso(),
        previaAtiva,
      }),
    [fontes, papelDoPainel, funcao, meuId, previaAtiva],
  )

  return (
    <div className="wrap">
      {/* O subtítulo já vem completo do modelo, como no original — prefixar o nome
          produzia frases como "Teste, Painel do RH." */}
      <PageHead title="Início" subtitle={modelo.subtitulo} />

      {modelo.omitidoPorPrevia && (
        <p className="dash-previa">
          Prévia de layout do papel{' '}
          <b>{papelDoPainel != null ? ROLE_LABEL[papelDoPainel] : '—'}</b>. Os indicadores
          de time ficam de fora porque o banco responde sempre com as permissões reais de{' '}
          <b>{realRole != null ? ROLE_LABEL[realRole] : '—'}</b> — mostrá-los aqui seria inventar o
          que esse papel enxerga.
        </p>
      )}

      <DashStats cards={modelo.cards} carregando={carregando} />

      {/* O pódio dos Destaques do ano é só do RH (0149): o banco devolve vazio
          aos demais, e a tela nem monta o painel. Segue o papel REAL, que é o
          que o banco confere. */}
      {realRole === 'rh' && <DashRanking />}

      <DashDestaques />

      {/* Mural do mês: aniversariantes e quem chegou. Some sozinho em mês sem
          ninguém, e por isso não tem estado de carregando nem de vazio aqui. */}
      <DashMural />

      <div className="dash-cols">
        <Block number={<CheckCheck size={15} />} title={modelo.pendenciasTitulo} subtitle={modelo.pendenciasSubtitulo}>
          <DashTodo itens={modelo.pendencias} carregando={carregando} />
        </Block>

        <Block
          className="dash-week"
          number={<CalendarDays size={15} />}
          title={modelo.semanaTitulo}
          subtitle={modelo.semanaSubtitulo}
        >
          <DashWeek itens={modelo.semana} vazio={modelo.semanaVazio} carregando={carregando} />
        </Block>
      </div>

      <DashQa acoes={modelo.acoes} />

      {falhas.length > 0 && (
        <p className="priv-note">
          Alguns indicadores não puderam ser carregados e ficaram de fora: {falhas.join(' · ')}
        </p>
      )}
    </div>
  )
}
