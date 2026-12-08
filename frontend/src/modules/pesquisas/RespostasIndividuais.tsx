import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, Search, Trash2 } from 'lucide-react'
import { EsqueletoDeLista, SmallButton } from '../../shared/components'
import { canon } from '../../shared/lib/ordenacaoDeTabela'
import { rotuloDoColaborador } from '../../shared/lib/pessoas'
import { apiFetch } from '../../shared/services/api'
import type { ResultadoPergunta } from './lib'

/**
 * AS RESPOSTAS UMA A UMA, na aba Resultados — e a exclusão de uma delas.
 *
 * O agregado (gráficos, detalhe por pergunta) responde "o que a empresa
 * acha"; aqui o RH lê o formulário inteiro de uma pessoa. As pesquisas do
 * portal são identificadas (o convite não promete anonimato), então mostrar
 * quem respondeu não muda o que já se sabia — só junta numa tela.
 *
 * EXCLUIR apaga a resposta inteira (os itens vão junto, em cascata) e libera a
 * pessoa para responder de novo enquanto a pesquisa estiver ativa. Quem chama
 * recebe `aoExcluir` para recalcular os gráficos, que contavam essa resposta.
 */

interface ItemDaResposta {
  pergunta_id: string
  valor_num: number | null
  valor_texto: string | null
  valor_opcao: string | null
  valor_opcoes: string[] | null
  comentario: string | null
}

interface RespostaIndividual {
  id: string
  user_id: string
  nome: string | null
  setor: string | null
  created_at: string
  itens: ItemDaResposta[]
}

interface Listagem {
  respostas: RespostaIndividual[]
  /** ID escolhido nas perguntas "Colaboradores" → "Nome · Setor". */
  colaboradores: Record<string, string>
}

/** O valor de um item como se lê, conforme o tipo da pergunta. */
function valorLegivel(
  pergunta: ResultadoPergunta,
  item: ItemDaResposta | undefined,
  colaboradores: Record<string, string>,
): string | null {
  if (item == null) return null
  if (pergunta.tipo === 'colaborador') {
    return item.valor_opcao == null ? null : (colaboradores[item.valor_opcao] ?? 'Colaborador removido')
  }
  if (Array.isArray(item.valor_opcoes) && item.valor_opcoes.length > 0) return item.valor_opcoes.join(', ')
  if (item.valor_opcao != null) return item.valor_opcao
  if (item.valor_num != null) {
    return pergunta.tipo === 'escala' && pergunta.escala_max != null
      ? `${item.valor_num} / ${pergunta.escala_max}`
      : String(item.valor_num)
  }
  const texto = item.valor_texto?.trim()
  if (texto) {
    // A pergunta de data grava "aaaa-mm-dd"; na tela, dd/mm/aaaa.
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto)
    return pergunta.tipo === 'data' && iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : texto
  }
  return null
}

function quando(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export function RespostasIndividuais({
  pesquisaId,
  perguntas,
  avisar,
  aoExcluir,
}: {
  pesquisaId: string
  perguntas: ResultadoPergunta[]
  avisar: (msg: string) => void
  aoExcluir: () => void
}) {
  const [listagem, setListagem] = useState<Listagem | null>(null)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  const [excluindo, setExcluindo] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setErro('')
    try {
      setListagem(await apiFetch<Listagem>(`/api/pesquisas/${pesquisaId}/respostas`))
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar as respostas.')
    }
  }, [pesquisaId])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const ordenadas = useMemo(() => [...perguntas].sort((a, b) => a.ordem - b.ordem), [perguntas])

  const filtradas = useMemo(() => {
    const todas = listagem?.respostas ?? []
    const alvo = canon(busca)
    if (alvo === '') return todas
    return todas.filter((r) => canon(`${r.nome ?? ''} ${r.setor ?? ''}`).includes(alvo))
  }, [listagem, busca])

  async function excluir(r: RespostaIndividual) {
    const quem = r.nome?.trim() || 'esta pessoa'
    if (
      !window.confirm(
        `Excluir a resposta de ${quem}? Ela sai dos resultados e não pode ser recuperada. ` +
          'Se a pesquisa estiver ativa, a pessoa poderá responder de novo.',
      )
    ) {
      return
    }
    setErro('')
    setExcluindo(r.id)
    try {
      await apiFetch(`/api/pesquisas/${pesquisaId}/respostas/${r.id}`, { method: 'DELETE' })
      setListagem((atual) =>
        atual == null ? atual : { ...atual, respostas: atual.respostas.filter((x) => x.id !== r.id) },
      )
      avisar('Resposta excluída.')
      aoExcluir()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível excluir a resposta.')
    } finally {
      setExcluindo(null)
    }
  }

  if (listagem == null && erro === '') {
    return <EsqueletoDeLista quantidade={3} rotulo="Carregando as respostas…" />
  }

  const total = listagem?.respostas.length ?? 0

  return (
    <div className="pri">
      {erro && <p className="login-err">{erro}</p>}

      {total > 0 && (
        <div className="mls-busca">
          <Search size={15} />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por nome ou setor…"
            aria-label="Buscar resposta por nome ou setor"
          />
        </div>
      )}

      {total === 0 && erro === '' && <p className="pqs-vazio">Nenhuma resposta recebida por este portal.</p>}
      {total > 0 && filtradas.length === 0 && <p className="pqs-vazio">Ninguém com esse nome respondeu.</p>}

      <ul className="pri-lista">
        {filtradas.map((r) => {
          const expandida = aberta === r.id
          const porPergunta = new Map(r.itens.map((i) => [i.pergunta_id, i]))
          return (
            <li key={r.id} className="pri-item">
              <div className="pri-cabeca">
                <button
                  type="button"
                  className="pri-alternar"
                  aria-expanded={expandida}
                  onClick={() => setAberta(expandida ? null : r.id)}
                >
                  <ChevronDown size={15} className={expandida ? 'pri-seta aberta' : 'pri-seta'} />
                  <span className="pri-quem">{rotuloDoColaborador(r)}</span>
                  <span className="pri-quando">{quando(r.created_at)}</span>
                </button>
                <SmallButton
                  tone="reject"
                  disabled={excluindo != null}
                  onClick={() => void excluir(r)}
                >
                  <Trash2 size={12} /> {excluindo === r.id ? 'Excluindo…' : 'Excluir'}
                </SmallButton>
              </div>

              {expandida && (
                <ol className="pri-respostas">
                  {ordenadas.map((p) => {
                    const item = porPergunta.get(p.id)
                    const valor = valorLegivel(p, item, listagem?.colaboradores ?? {})
                    const comentario = item?.comentario?.trim()
                    return (
                      <li key={p.id}>
                        <span className="pri-pergunta">{p.texto}</span>
                        <span className={valor == null ? 'pri-valor vazio' : 'pri-valor'}>
                          {valor ?? 'Sem resposta'}
                        </span>
                        {comentario && <span className="pri-comentario">“{comentario}”</span>}
                      </li>
                    )
                  })}
                </ol>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
