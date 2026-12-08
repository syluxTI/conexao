import { useEffect, useMemo, useState } from 'react'
import { Copy, Pencil, RotateCcw, Save, X } from 'lucide-react'
import { Button, SmallButton } from '../../../shared/components'
import { apiFetch } from '../../../shared/services/api'
import { supabase } from '../../../shared/services/supabaseClient'
import { agruparPorDept } from '../../jd/lib'
import type { JobDescription } from '../../jd/lib'
import { anuncioVigente } from '../anuncio'

/**
 * Aba "Anúncios de vagas": o texto padrão montado para cada cargo.
 *
 * A lista lateral vem do Job Description, e não de um cadastro próprio de
 * anúncio — o que muda no catálogo muda aqui. A leitura é direta no Supabase
 * porque a policy da 0021 já restringe `job_descriptions` a RH/C-Level.
 */

/** Os asteriscos do WhatsApp viram negrito na tela; o texto copiado os mantém. */
function comNegrito(texto: string): { chave: string; partes: { texto: string; forte: boolean }[] }[] {
  return texto.split('\n').map((linha, i) => ({
    chave: `${i}`,
    partes: linha.split(/\*([^*]+)\*/g).map((parte, j) => ({ texto: parte, forte: j % 2 === 1 })),
  }))
}

interface Props {
  avisar: (msg: string) => void
}

export function AbaAnuncios({ avisar }: Props) {
  const [cargos, setCargos] = useState<JobDescription[]>([])
  const [escolhido, setEscolhido] = useState<string>('')
  const [rascunho, setRascunho] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    let ativo = true
    void supabase
      .from('job_descriptions')
      .select('*')
      .order('ordem', { ascending: true })
      .then(({ data }) => {
        if (!ativo) return
        const lista = (data ?? []) as JobDescription[]
        setCargos(lista)
        setEscolhido((atual) => (atual !== '' ? atual : (lista[0]?.id ?? '')))
      })
    return () => {
      ativo = false
    }
  }, [])

  const grupos = useMemo(() => agruparPorDept(cargos), [cargos])
  const jd = cargos.find((c) => c.id === escolhido) ?? null
  const vigente = jd != null ? anuncioVigente(jd) : { texto: '', personalizado: false }
  const editando = rascunho != null

  async function copiar() {
    if (jd == null) return
    try {
      await navigator.clipboard.writeText(vigente.texto)
      avisar(`Anúncio copiado, ${jd.cargo}.`)
    } catch {
      avisar('Não foi possível copiar. Selecione o texto e copie à mão.')
    }
  }

  async function gravar(texto: string, mensagem: string) {
    if (jd == null) return
    setSalvando(true)
    try {
      await apiFetch(`/api/jd/${jd.id}`, {
        method: 'PUT',
        body: JSON.stringify({ anuncio: texto }),
      })
      const gravado = texto.trim() === '' ? null : texto
      setCargos((lista) => lista.map((c) => (c.id === jd.id ? { ...c, anuncio: gravado } : c)))
      setRascunho(null)
      avisar(mensagem)
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível salvar o anúncio.')
    } finally {
      setSalvando(false)
    }
  }

  if (cargos.length === 0) {
    return <p className="v-empty">Job Description indisponível.</p>
  }

  return (
    <div className="an-layout">
      <aside className="an-side">
        {grupos.map((g) => (
          <div key={g.dept}>
            <div className="an-dept">{g.dept}</div>
            {g.itens.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`an-item ${c.id === escolhido ? 'active' : ''}`.trim()}
                disabled={editando}
                title={editando ? 'Salve ou cancele a edição para trocar de cargo.' : undefined}
                onClick={() => setEscolhido(c.id)}
              >
                {c.cargo}
              </button>
            ))}
          </div>
        ))}
      </aside>

      <div className="an-detail">
        <div className="an-main-bar">
          <div className="an-cargo">
            {jd?.cargo ?? ''}
            {vigente.personalizado && <span className="an-selo">Texto editado</span>}
          </div>

          {editando ? (
            <div className="an-acoes">
              <SmallButton onClick={() => setRascunho(null)} disabled={salvando}>
                <X size={13} /> Cancelar
              </SmallButton>
              {vigente.personalizado && (
                <SmallButton
                  onClick={() => void gravar('', 'Anúncio de volta ao texto padrão.')}
                  disabled={salvando}
                >
                  <RotateCcw size={13} /> Voltar ao texto padrão
                </SmallButton>
              )}
              <Button
                variant="pri"
                onClick={() => void gravar(rascunho, 'Anúncio salvo.')}
                disabled={salvando}
              >
                <Save size={16} /> {salvando ? 'Salvando…' : 'Salvar anúncio'}
              </Button>
            </div>
          ) : (
            <div className="an-acoes">
              <SmallButton onClick={() => setRascunho(vigente.texto)} disabled={jd == null}>
                <Pencil size={13} /> Editar anúncio
              </SmallButton>
              <Button variant="pri" onClick={() => void copiar()}>
                <Copy size={16} /> Copiar anúncio
              </Button>
            </div>
          )}
        </div>

        {editando ? (
          <>
            <p className="an-dica">
              O texto salvo passa a valer para todo o RH e é o que o "Copiar anúncio" entrega.
              Os asteriscos viram negrito no WhatsApp. Esvaziar o campo e salvar devolve o texto
              montado do Job Description.
            </p>
            <textarea
              className="an-edit"
              aria-label={`Texto do anúncio de ${jd?.cargo ?? ''}`}
              value={rascunho}
              onChange={(e) => setRascunho(e.target.value)}
            />
          </>
        ) : (
          <div className="an-ad">
            {comNegrito(vigente.texto).map((linha) => (
              <div key={linha.chave}>
                {linha.partes.map((p, i) =>
                  p.forte ? <strong key={i}>{p.texto}</strong> : <span key={i}>{p.texto}</span>,
                )}
                {/* Linha vazia precisa ocupar altura, senão os blocos colam. */}
                {linha.partes.every((p) => p.texto === '') && <br />}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
