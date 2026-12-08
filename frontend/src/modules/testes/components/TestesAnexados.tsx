import { useEffect, useState } from 'react'
import { FileText } from 'lucide-react'
import { EsqueletoDeCards } from '../../../shared/components'
import { apiFetch } from '../../../shared/services/api'
import { ROTULO_ANEXAVEL, TESTES_ANEXAVEIS, formatarData } from '../lib'
import type { TesteAnexado } from '../lib'

/**
 * Os relatórios de testes feitos fora do portal que o RH anexou a uma pessoa,
 * agrupados por teste. Imagem aparece inteira — é para ser lida na conversa de
 * PDI —, e PDF vira um botão.
 *
 * Duas telas usam: a aba "Anexar testes" (RH, com remover) e o PDI, onde os
 * anexos são a base da análise comportamental (dono, líder direto, RH/C-Level —
 * quem `listarAnexos` deixa ver).
 */

interface Props {
  userId: string
  /** Muda quando a tela anexa algo novo: a lista é pedida de novo. */
  versao?: number
  /** Só a aba Anexar, do RH. No PDI ninguém remove. */
  podeRemover?: boolean
  /** O que dizer quando a pessoa não tem anexo. */
  vazio: string
  avisar?: (msg: string) => void
}

/** A lista do servidor, com os links assinados (300 s) de cada arquivo. */
async function buscarAnexos(userId: string): Promise<TesteAnexado[]> {
  const resposta = await apiFetch<{ anexos?: TesteAnexado[] }>(`/api/testes/anexos/${userId}`)
  return Array.isArray(resposta?.anexos) ? resposta.anexos : []
}

function ehImagem(a: TesteAnexado): boolean {
  return a.mimetype?.startsWith('image/') === true && a.url != null
}

export function TestesAnexados({ userId, versao = 0, podeRemover = false, vazio, avisar }: Props) {
  const [anexos, setAnexos] = useState<TesteAnexado[] | null>(null)
  const [erro, setErro] = useState('')
  const [removendo, setRemovendo] = useState<string | null>(null)

  useEffect(() => {
    if (userId === '') return
    // Trocar de pessoa no meio da leitura não pode pôr os anexos de uma na
    // tela da outra.
    let vivo = true
    setAnexos(null)
    setErro('')
    buscarAnexos(userId)
      .then((lista) => {
        if (vivo) setAnexos(lista)
      })
      .catch((e: unknown) => {
        if (vivo) setErro(e instanceof Error ? e.message : 'Não foi possível carregar os anexos.')
      })
    return () => {
      vivo = false
    }
  }, [userId, versao])

  /**
   * O link é pedido FRESCO a cada clique: o da lista vale 300 s, e a tela do PDI
   * fica aberta bem mais que isso. Mesmo padrão do PDF do Sólides.
   */
  async function abrir(anexo: TesteAnexado) {
    setErro('')
    try {
      const lista = await buscarAnexos(userId)
      setAnexos(lista)
      const url = lista.find((a) => a.id === anexo.id)?.url
      if (url == null) {
        setErro(`O arquivo "${anexo.arquivo_nome}" não está mais disponível.`)
        return
      }
      window.open(url, '_blank', 'noopener')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir o anexo.')
    }
  }

  async function remover(anexo: TesteAnexado) {
    if (!window.confirm(`Remover "${anexo.arquivo_nome}"? O arquivo é apagado.`)) return
    setErro('')
    setRemovendo(anexo.id)
    try {
      await apiFetch(`/api/testes/anexos/${anexo.id}`, { method: 'DELETE' })
      setAnexos((atual) => atual?.filter((a) => a.id !== anexo.id) ?? null)
      avisar?.('Anexo removido.')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível remover o anexo.')
    } finally {
      setRemovendo(null)
    }
  }

  if (anexos == null) {
    return erro !== '' ? (
      <p className="login-err">{erro}</p>
    ) : (
      <EsqueletoDeCards quantidade={3} altura={64} minimo={200} rotulo="Carregando os anexos…" />
    )
  }

  return (
    <>
      {erro !== '' && <p className="login-err">{erro}</p>}
      {anexos.length === 0 && <p className="flow-note">{vazio}</p>}
      {TESTES_ANEXAVEIS.map((teste) => {
        const doTeste = anexos.filter((a) => a.teste === teste)
        if (doTeste.length === 0) return null
        return (
          <div key={teste} className="tanx-grupo">
            <h4>{ROTULO_ANEXAVEL[teste]}</h4>
            <div className="tanx-grade">
              {doTeste.map((a) => (
                <figure key={a.id} className="tanx-item">
                  {ehImagem(a) ? (
                    <button
                      type="button"
                      className="tanx-img"
                      title="Abrir em tamanho real"
                      onClick={() => void abrir(a)}
                    >
                      <img
                        src={a.miniatura ?? a.url ?? undefined}
                        alt={a.arquivo_nome}
                        loading="lazy"
                        decoding="async"
                      />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="tanx-doc"
                      aria-label={`Abrir ${a.arquivo_nome}`}
                      onClick={() => void abrir(a)}
                    >
                      <FileText size={22} />
                      <span>{a.mimetype === 'application/pdf' ? 'Abrir PDF' : 'Abrir arquivo'}</span>
                    </button>
                  )}
                  <figcaption>
                    <span className="tanx-nome" title={a.arquivo_nome}>
                      {a.arquivo_nome}
                    </span>
                    <span className="tanx-data">anexado em {formatarData(a.created_at)}</span>
                    {podeRemover && (
                      <button
                        type="button"
                        className="anexos-del"
                        aria-label={`Remover ${a.arquivo_nome}`}
                        title="Remover"
                        disabled={removendo === a.id}
                        onClick={() => void remover(a)}
                      >
                        ×
                      </button>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        )
      })}
    </>
  )
}
