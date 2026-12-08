import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { ArrowLeft, Trophy } from 'lucide-react'
import { PageHead } from '../../../shared/components'
import { apiFetch } from '../../../shared/services/api'
import { hojeIso } from '../../cadastro/lib'
import { useRevelarAoRolar } from '../animacoes'
import { montarRanking } from '../ranking'
import type { LinhaDoRanking, PessoaDoCronograma } from '../ranking'
import { PainelDeCronograma } from '../components/PainelDeCronograma'
import { SecaoColecao } from '../components/SecaoColecao'
import { SecaoPrograma } from '../components/SecaoPrograma'
import { SecaoVeteranos } from '../components/SecaoVeteranos'

type Secao = 'programa' | 'colecao' | 'veteranos'

const SECOES: { chave: Secao; rotulo: string }[] = [
  { chave: 'programa', rotulo: 'O programa' },
  { chave: 'colecao', rotulo: 'Coleção Seleta' },
  { chave: 'veteranos', rotulo: 'Veteranos' },
]

export default function TempoDeCasaPage() {
  const [secao, setSecao] = useState<Secao>('programa')
  const [painelAberto, setPainelAberto] = useState(false)
  const [pessoas, setPessoas] = useState<PessoaDoCronograma[] | null>(null)
  const [erro, setErro] = useState('')

  const carregar = useCallback(async () => {
    setErro('')
    try {
      const { pessoas } = await apiFetch<{ pessoas: PessoaDoCronograma[] }>(
        '/api/tempo-de-casa/cronograma',
      )
      setPessoas(pessoas)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar o cronograma.')
    }
  }, [])

  useEffect(() => {
    if (painelAberto && pessoas == null && erro === '') void carregar()
  }, [painelAberto, pessoas, erro, carregar])

  const linhas: LinhaDoRanking[] | null = useMemo(
    () => (pessoas == null ? null : montarRanking(pessoas, hojeIso())),
    [pessoas],
  )

  const corpoRef = useRevelarAoRolar<HTMLDivElement>(painelAberto ? 'painel' : secao)

  const abrirSecao = (chave: Secao) => {
    setSecao(chave)
    setPainelAberto(false)
  }

  const indiceAtivo = SECOES.findIndex((s) => s.chave === secao)

  return (
    <div className="wrap tdc-pagina">
      <PageHead
        title="Tempo de casa"
        subtitle="Coleção Seleta do Legado — o programa de reconhecimento por trajetória da BRL. Aberto a toda a empresa."
      />

      <div className="tdc-barra">
        <div
          className="tdc-switch"
          role="tablist"
          aria-label="Seções do Tempo de casa"
          data-ativa={painelAberto ? 'nenhuma' : secao}
        >
          <span
            className="tdc-switch-marca"
            aria-hidden="true"
            data-oculta={painelAberto ? 'sim' : undefined}
            style={{ '--tdc-i': indiceAtivo } as CSSProperties}
          />
          {SECOES.map((s) => (
            <button
              type="button"
              key={s.chave}
              role="tab"
              id={`tdc-aba-${s.chave}`}
              aria-controls={`tdc-painel-${s.chave}`}
              aria-selected={!painelAberto && secao === s.chave}
              className={`tdc-switch-op ${!painelAberto && secao === s.chave ? 'ativa' : ''}`.trim()}
              onClick={() => abrirSecao(s.chave)}
            >
              {s.rotulo}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`tdc-botao-painel ${painelAberto ? 'ativo' : ''}`.trim()}
          onClick={() => setPainelAberto((v) => !v)}
          aria-pressed={painelAberto}
        >
          {painelAberto ? <ArrowLeft aria-hidden="true" /> : <Trophy aria-hidden="true" />}
          {painelAberto ? 'Voltar ao programa' : 'Painel de cronograma'}
        </button>
      </div>

      <div ref={corpoRef}>
        {painelAberto ? (
          <PainelDeCronograma linhas={linhas} erro={erro} />
        ) : (
          <div
            role="tabpanel"
            id={`tdc-painel-${secao}`}
            aria-labelledby={`tdc-aba-${secao}`}
            key={secao}
          >
            {secao === 'programa' && <SecaoPrograma />}
            {secao === 'colecao' && <SecaoColecao />}
            {secao === 'veteranos' && <SecaoVeteranos />}
          </div>
        )}
      </div>
    </div>
  )
}
