import { useCallback, useEffect, useRef, useState } from 'react'
import { FileText, FolderLock, Plus } from 'lucide-react'
import {
  Block,
  Button,
  Esqueleto,
  EsqueletoDeCards,
  Field,
  Modal,
  PageHead,
  RestrictedBadge,
  SmallButton,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { CATEGORIAS, formatarData } from '../lib'
import type { Documento } from '../lib'

/** Campos do formulário de documento (Modal de enviar/editar), tudo como string. */
interface DocForm {
  titulo: string
  descricao: string
  categoria: string
}

const DOC_FORM_VAZIO: DocForm = { titulo: '', descricao: '', categoria: CATEGORIAS[0] }

/**
 * Módulo Documentos: cofre de documentos institucionais, restrito ao RH/C-Level
 * (RoleRoute + RLS). Reaproveita a tabela `documentos` e o bucket privado do
 * módulo Cultura, mas SÓ das categorias fora de 'cultura'. Leitura direto no
 * Supabase (o RLS da 0022 libera as demais categorias apenas ao RH/C-Level);
 * escritas e download (signed URL) via backend em /api/documentos.
 */
export default function DocumentosPage() {
  useDocumentTitle('Documentos')
  const { role } = useAuth()
  const podeGerir = role === 'rh' || role === 'cfo'

  const [documentos, setDocumentos] = useState<Documento[] | null>(null)
  const [erroLista, setErroLista] = useState('')
  const [agindoId, setAgindoId] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  // Modal de enviar/editar documento
  const [modalAberto, setModalAberto] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [form, setForm] = useState<DocForm>(DOC_FORM_VAZIO)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [erroForm, setErroForm] = useState('')
  const [salvando, setSalvando] = useState(false)
  const inputArquivoRef = useRef<HTMLInputElement>(null)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leitura via supabase (anon key): o RLS da 0022 libera o cofre só ao RH/C-Level. */
  const recarregar = useCallback(async () => {
    const { data, error } = await supabase
      .from('documentos')
      .select('*')
      .neq('categoria', 'cultura')
      .order('categoria', { ascending: true })
      .order('ordem', { ascending: true })
    if (error) {
      setErroLista('Não foi possível carregar os documentos.')
      setDocumentos([])
      return
    }
    setErroLista('')
    setDocumentos((data ?? []) as Documento[])
  }, [])

  useEffect(() => {
    void recarregar()
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  /* ─────────────────────────── Handlers (RH/C-Level) ─────────────────────────── */

  function abrirNovo() {
    setEditandoId(null)
    setForm(DOC_FORM_VAZIO)
    setArquivo(null)
    setErroForm('')
    setModalAberto(true)
  }

  function abrirEdicao(d: Documento) {
    setEditandoId(d.id)
    setForm({ titulo: d.titulo, descricao: d.descricao ?? '', categoria: d.categoria })
    setArquivo(null)
    setErroForm('')
    setModalAberto(true)
  }

  function setCampo<K extends keyof DocForm>(campo: K, valor: string) {
    setForm((f) => ({ ...f, [campo]: valor }))
  }

  async function salvar() {
    setErroForm('')
    if (!form.titulo.trim()) {
      setErroForm('Informe o título do documento.')
      return
    }
    if (editandoId == null && arquivo == null) {
      setErroForm('Anexe o arquivo do documento.')
      return
    }
    setSalvando(true)
    try {
      // Multipart via FormData: o apiFetch NÃO define Content-Type nesse caso —
      // o browser define o boundary sozinho.
      const formData = new FormData()
      formData.append('titulo', form.titulo.trim())
      formData.append('descricao', form.descricao.trim())
      formData.append('categoria', form.categoria)
      if (arquivo) formData.append('arquivo', arquivo)
      if (editandoId == null) {
        await apiFetch('/api/documentos', { method: 'POST', body: formData })
        avisar('Documento enviado.')
      } else {
        await apiFetch(`/api/documentos/${editandoId}`, { method: 'PUT', body: formData })
        avisar('Documento atualizado.')
      }
      setModalAberto(false)
      await recarregar()
    } catch (e) {
      setErroForm(e instanceof Error ? e.message : 'Não foi possível salvar o documento.')
    } finally {
      setSalvando(false)
      if (inputArquivoRef.current) inputArquivoRef.current.value = ''
    }
  }

  async function remover(d: Documento) {
    if (!window.confirm(`Remover o documento "${d.titulo}"? O arquivo será apagado definitivamente.`)) {
      return
    }
    setErroLista('')
    setAgindoId(d.id)
    try {
      await apiFetch(`/api/documentos/${d.id}`, { method: 'DELETE' })
      avisar('Documento removido.')
      await recarregar()
    } catch (e) {
      setErroLista(e instanceof Error ? e.message : 'Não foi possível remover o documento.')
    } finally {
      setAgindoId(null)
    }
  }

  /** Signed URL fresca (300s) do backend → abre em nova aba. */
  async function abrir(d: Documento) {
    setErroLista('')
    setAgindoId(d.id)
    try {
      const { url } = await apiFetch<{ url: string }>(`/api/documentos/${d.id}/arquivo`)
      window.open(url, '_blank', 'noopener')
    } catch (e) {
      setErroLista(e instanceof Error ? e.message : 'Não foi possível gerar o link do documento.')
    } finally {
      setAgindoId(null)
    }
  }

  // Agrupa por categoria preservando a ordem da query (categoria, ordem).
  const grupos: { categoria: string; docs: Documento[] }[] = []
  for (const d of documentos ?? []) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo != null && ultimo.categoria === d.categoria) ultimo.docs.push(d)
    else grupos.push({ categoria: d.categoria, docs: [d] })
  }

  return (
    <div className="wrap">
      <PageHead
        title="Documentos"
        subtitle="Cofre de documentos institucionais: manuais, formulários, modelos e contratos, servidos por links assinados do bucket privado."
        right={<RestrictedBadge>Acesso restrito ao RH e C-Level</RestrictedBadge>}
      />

      <Block
        number={<FolderLock size={15} />}
        title="Cofre institucional"
        subtitle="Documentos agrupados por categoria"
        headerRight={
          podeGerir ? (
            <Button variant="pri" onClick={abrirNovo}>
              <Plus size={16} /> Enviar documento
            </Button>
          ) : undefined
        }
      >
        {erroLista && (
          <p className="login-err" style={{ marginBottom: 12 }}>
            {erroLista}
          </p>
        )}
        {documentos == null && !erroLista && (
          <>
            {/* O título da categoria e, embaixo, os cards dela. */}
            <Esqueleto altura={16} largura={180} style={{ marginBottom: 12 }} />
            <EsqueletoDeCards
              quantidade={3}
              altura={96}
              minimo={280}
              rotulo="Carregando os documentos…"
            />
          </>
        )}
        {documentos != null && documentos.length === 0 && !erroLista && (
          <p className="cult-empty">
            Nenhum documento no cofre até agora. Use “Enviar documento” para publicar o primeiro.
          </p>
        )}
        {grupos.map(({ categoria, docs }) => (
          <section key={categoria} className="docg-group">
            <h3 className="docg-head">
              {categoria} <span className="docg-count">{docs.length}</span>
            </h3>
            <div className="doc-cards">
              {docs.map((d) => (
                <div key={d.id} className="doc-card">
                  <span className="doc-ic">
                    <FileText size={18} />
                  </span>
                  <div className="doc-info">
                    <b>{d.titulo}</b>
                    {d.descricao && <p>{d.descricao}</p>}
                    <span className="doc-meta">
                      {d.arquivo_nome ?? 'Sem arquivo'} · enviado em {formatarData(d.created_at)}
                    </span>
                  </div>
                  <div className="act">
                    {d.arquivo_path != null && (
                      <SmallButton tone="approve" disabled={agindoId === d.id} onClick={() => void abrir(d)}>
                        Abrir
                      </SmallButton>
                    )}
                    {podeGerir && (
                      <>
                        <SmallButton tone="approve" onClick={() => abrirEdicao(d)}>
                          Editar
                        </SmallButton>
                        <SmallButton tone="reject" disabled={agindoId === d.id} onClick={() => void remover(d)}>
                          Remover
                        </SmallButton>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
        <p className="priv-note">
          O cofre é visível apenas ao RH e ao C-Level (RLS + backend). A visualização usa um link
          assinado de curta duração (5 minutos) para o bucket privado de documentos. Os documentos
          de Cultura são geridos no módulo Cultura organizacional.
        </p>
      </Block>

      {/* Modal enviar/editar documento (RH/C-Level) */}
      <Modal
        open={modalAberto}
        title={editandoId == null ? 'Enviar documento' : 'Editar documento'}
        subtitle="PDF, Word ou imagem, até 10 MB. O arquivo fica no bucket privado de documentos."
        onClose={() => setModalAberto(false)}
      >
        <div className="grid">
          <Field label="Título" required htmlFor="docTitulo">
            <input
              id="docTitulo"
              type="text"
              placeholder="Ex.: Contrato padrão de prestação de serviços"
              value={form.titulo}
              onChange={(e) => setCampo('titulo', e.target.value)}
            />
          </Field>
          <Field label="Categoria" required htmlFor="docCategoria">
            <select
              id="docCategoria"
              value={form.categoria}
              onChange={(e) => setCampo('categoria', e.target.value)}
            >
              {CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="f full" style={{ marginTop: 16 }}>
          <label htmlFor="docDescricao">Descrição</label>
          <textarea
            id="docDescricao"
            rows={2}
            placeholder="Descrição curta do documento (opcional)…"
            value={form.descricao}
            onChange={(e) => setCampo('descricao', e.target.value)}
          />
        </div>
        <div className="f full" style={{ marginTop: 12 }}>
          <label htmlFor="docArquivo">
            Arquivo
            <span className="hint">
              · PDF, Word ou imagem, até 10 MB
              {editandoId != null ? ' — anexe apenas para substituir' : ''}
            </span>
          </label>
          <input
            id="docArquivo"
            ref={inputArquivoRef}
            type="file"
            accept="application/pdf,image/*,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
          />
        </div>

        {erroForm && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erroForm}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={() => setModalAberto(false)}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={salvando} onClick={() => void salvar()}>
            {salvando ? 'Salvando…' : editandoId == null ? 'Enviar documento' : 'Salvar alterações'}
          </Button>
        </div>
      </Modal>

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}
