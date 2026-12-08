import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ClipboardCopy, Download, FileText, Pencil, Plus, Search, Users } from 'lucide-react'
import {
  Button,
  EsqueletoDePilha,
  EsqueletoDeTexto,
  Field,
  Modal,
  PageHead,
  RestrictedBadge,
  SmallButton,
  Table,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { agruparPorDept, gerarAnuncio } from '../lib'
import { pessoasPorCargo } from '../pessoasDoCargo'
import modeloTimbradoUrl from '../../cadastro/modelos/contrato.docx?url'
import { montarDocxDoCatalogo, nomeDoDocxDoCatalogo } from '../docxDoCatalogo'
import { gerarPdfDoCatalogo } from '../pdfDoCatalogo'
import { montarRelatorioJd, nomeDoArquivoDoJd } from '../relatorioJd'
import type { PessoaDoCargo } from '../pessoasDoCargo'
import type { Escol, JobDescription, Meta } from '../lib'

/** Campos do formulário de descrição (Modal nova/editar), listas como texto/linhas. */
interface JdForm {
  dept: string
  cargo: string
  missao: string
  perfil_comp: string
  perfil_tec: string
  /** Um item por linha → array `dia_a_dia`. */
  diaADia: string
  /** Um item por linha → array `conhecimentos`. */
  conhecimentos: string
  metas: Meta[]
  escolaridade: Escol[]
}

const FORM_VAZIO: JdForm = {
  dept: '',
  cargo: '',
  missao: '',
  perfil_comp: '',
  perfil_tec: '',
  diaADia: '',
  conhecimentos: '',
  metas: [],
  escolaridade: [],
}

/** Linhas não vazias de um textarea (um item de lista por linha). */
function linhasDe(texto: string): string[] {
  return texto
    .split('\n')
    .map((linha) => linha.trim())
    .filter((linha) => linha !== '')
}

/**
 * Módulo Job Description: catálogo de descrições de cargo (RH/C-Level).
 * Master-detail: aside com busca + lista agrupada por departamento; detalhe
 * com missão, dia a dia, conhecimentos, perfis, metas por nível e requisitos.
 * Leitura direto no Supabase (RLS restringe a RH/C-Level); escritas do RH via backend.
 */
export default function JdPage() {
  useDocumentTitle('Job Description')
  const { role } = useAuth()
  const ehRh = role === 'rh'

  const [lista, setLista] = useState<JobDescription[] | null>(null)
  const [pessoas, setPessoas] = useState<PessoaDoCargo[] | null>(null)
  const [baixando, setBaixando] = useState(false)
  const [baixandoDocx, setBaixandoDocx] = useState(false)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [selId, setSelId] = useState<string | null>(null)

  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  // Modal de nova/editar descrição (RH)
  const [modalAberto, setModalAberto] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [form, setForm] = useState<JdForm>(FORM_VAZIO)
  const [erroForm, setErroForm] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [removendo, setRemovendo] = useState(false)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leitura via supabase (anon key): o RLS restringe o SELECT a RH/C-Level. */
  const recarregar = useCallback(async () => {
    const { data, error } = await supabase
      .from('job_descriptions')
      .select('*')
      .order('dept', { ascending: true })
      .order('cargo', { ascending: true })
    if (error) {
      setErro('Não foi possível carregar as descrições de cargo.')
      setLista([])
      return
    }
    setErro('')
    const descricoes = (data ?? []) as JobDescription[]
    setLista(descricoes)
    // Mantém a seleção se ela ainda existir; senão, seleciona a primeira.
    setSelId((atual) =>
      atual != null && descricoes.some((jd) => jd.id === atual)
        ? atual
        : (descricoes[0]?.id ?? null),
    )
  }, [])

  useEffect(() => {
    void recarregar()
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  useEffect(() => {
    let vivo = true
    apiFetch<{ pessoas: PessoaDoCargo[] }>('/api/cultura/organograma')
      .then((r) => {
        if (vivo) setPessoas(r.pessoas)
      })
      .catch(() => {
        if (vivo) setPessoas([])
      })
    return () => {
      vivo = false
    }
  }, [])

  // Busca (cargo OU dept, sem diferenciar maiúsculas) + agrupamento por dept.
  const termo = busca.trim().toLocaleLowerCase('pt-BR')
  const filtradas = (lista ?? []).filter(
    (jd) =>
      termo === '' ||
      jd.cargo.toLocaleLowerCase('pt-BR').includes(termo) ||
      (jd.dept ?? '').toLocaleLowerCase('pt-BR').includes(termo),
  )
  const grupos = agruparPorDept(filtradas)

  const ocupantes = useMemo(
    () => pessoasPorCargo(lista ?? [], pessoas ?? []),
    [lista, pessoas],
  )

  async function baixarCatalogo() {
    setBaixando(true)
    const dados = {
      catalogo: lista ?? [],
      pessoas: pessoas ?? [],
      hojeIso: new Date().toISOString().slice(0, 10),
    }
    const timbre = await import('../../people/timbre')
      .then((m) => m.TIMBRE_SVG)
      .catch(() => '')
    try {
      const pdf = await gerarPdfDoCatalogo(dados, timbre)
      pdf.salvar(nomeDoArquivoDoJd(dados.hojeIso))
      avisar(
        pdf.comTimbre
          ? `Catálogo baixado em ${pdf.paginas} páginas.`
          : `Catálogo baixado em ${pdf.paginas} páginas, sem o papel timbrado.`,
      )
    } catch {
      imprimirComoReserva(dados, timbre)
    } finally {
      setBaixando(false)
    }
  }

  async function baixarCatalogoDocx() {
    setBaixandoDocx(true)
    const dados = {
      catalogo: lista ?? [],
      pessoas: pessoas ?? [],
      hojeIso: new Date().toISOString().slice(0, 10),
    }
    try {
      const modelo = new Uint8Array(await (await fetch(modeloTimbradoUrl)).arrayBuffer())
      const arquivo = await montarDocxDoCatalogo(modelo, dados)
      const url = URL.createObjectURL(
        new Blob([arquivo as unknown as BlobPart], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
      )
      const a = document.createElement('a')
      a.href = url
      a.download = nomeDoDocxDoCatalogo(dados.hojeIso)
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      window.setTimeout(() => URL.revokeObjectURL(url), 4000)
      avisar('Catálogo baixado em .docx, no papel timbrado.')
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível gerar o .docx do catálogo.')
    } finally {
      setBaixandoDocx(false)
    }
  }

  function imprimirComoReserva(
    dados: { catalogo: JobDescription[]; pessoas: PessoaDoCargo[]; hojeIso: string },
    timbre: string,
  ) {
    const janela = window.open('', '_blank')
    if (janela == null) {
      avisar('Não foi possível gerar o PDF. Libere os pop-ups deste site e tente de novo.')
      return
    }
    janela.document.write(montarRelatorioJd({ ...dados, timbre }))
    janela.document.close()
    janela.focus()
    window.setTimeout(() => {
      try {
        janela.print()
      } catch {
        /* janela fechada antes da impressão */
      }
    }, 400)
    avisar('O PDF não pôde ser gerado aqui; abri a versão para imprimir ou salvar.')
  }
  const sel = (lista ?? []).find((jd) => jd.id === selId) ?? null
  const emEdicao = (lista ?? []).find((jd) => jd.id === editandoId) ?? null

  /* ───────────────────────── Form (RH): handlers ─────────────────────────── */

  function abrirNova() {
    setEditandoId(null)
    setForm({ ...FORM_VAZIO, metas: [{ nivel: '', salario: '', meta: '' }] })
    setErroForm('')
    setModalAberto(true)
  }

  function abrirEdicao(jd: JobDescription) {
    setEditandoId(jd.id)
    setForm({
      dept: jd.dept ?? '',
      cargo: jd.cargo,
      missao: jd.missao ?? '',
      perfil_comp: jd.perfil_comp ?? '',
      perfil_tec: jd.perfil_tec ?? '',
      diaADia: jd.dia_a_dia.join('\n'),
      conhecimentos: jd.conhecimentos.join('\n'),
      metas: jd.metas.map((m) => ({ ...m })),
      escolaridade: jd.escolaridade.map((e) => ({ ...e })),
    })
    setErroForm('')
    setModalAberto(true)
  }

  function setCampo<K extends keyof JdForm>(campo: K, valor: JdForm[K]) {
    setForm((f) => ({ ...f, [campo]: valor }))
  }

  function setMeta(indice: number, campo: keyof Meta, valor: string) {
    setForm((f) => ({
      ...f,
      metas: f.metas.map((m, i) => (i === indice ? { ...m, [campo]: valor } : m)),
    }))
  }

  function setEscol(indice: number, campo: keyof Escol, valor: string) {
    setForm((f) => ({
      ...f,
      escolaridade: f.escolaridade.map((e, i) => (i === indice ? { ...e, [campo]: valor } : e)),
    }))
  }

  async function salvar() {
    setErroForm('')
    if (!form.cargo.trim()) {
      setErroForm('Informe o nome do cargo.')
      return
    }
    setSalvando(true)
    try {
      const body = JSON.stringify({
        dept: form.dept.trim(),
        cargo: form.cargo.trim(),
        missao: form.missao.trim(),
        perfil_comp: form.perfil_comp.trim(),
        perfil_tec: form.perfil_tec.trim(),
        dia_a_dia: linhasDe(form.diaADia),
        conhecimentos: linhasDe(form.conhecimentos),
        metas: form.metas
          .map((m) => ({ nivel: m.nivel.trim(), salario: m.salario.trim(), meta: m.meta.trim() }))
          .filter((m) => m.nivel !== '' || m.salario !== '' || m.meta !== ''),
        escolaridade: form.escolaridade
          .map((e) => ({ item: e.item.trim(), desc: e.desc.trim() }))
          .filter((e) => e.item !== '' || e.desc !== ''),
        // Nova descrição entra no fim da lista; na edição preserva a ordem atual.
        ordem: emEdicao?.ordem ?? (lista ?? []).length,
      })
      if (editandoId == null) {
        const { jd } = await apiFetch<{ jd: JobDescription }>('/api/jd', { method: 'POST', body })
        avisar('Descrição de cargo criada.')
        setSelId(jd.id)
      } else {
        await apiFetch(`/api/jd/${editandoId}`, { method: 'PUT', body })
        avisar('Descrição de cargo atualizada.')
      }
      setModalAberto(false)
      await recarregar()
    } catch (e) {
      setErroForm(e instanceof Error ? e.message : 'Não foi possível salvar a descrição.')
    } finally {
      setSalvando(false)
    }
  }

  async function remover(jd: JobDescription) {
    if (!window.confirm(`Excluir a descrição do cargo "${jd.cargo}"?`)) return
    setErroForm('')
    setRemovendo(true)
    try {
      await apiFetch(`/api/jd/${jd.id}`, { method: 'DELETE' })
      avisar('Descrição de cargo excluída.')
      setModalAberto(false)
      await recarregar()
    } catch (e) {
      setErroForm(e instanceof Error ? e.message : 'Não foi possível excluir a descrição.')
    } finally {
      setRemovendo(false)
    }
  }

  /** Copia o anúncio montado a partir da descrição selecionada. */
  async function copiarAnuncio(jd: JobDescription) {
    try {
      await navigator.clipboard.writeText(gerarAnuncio(jd))
      avisar('Anúncio copiado.')
    } catch {
      avisar('Não foi possível copiar o anúncio.')
    }
  }

  return (
    <div className="wrap">
      <PageHead
        title="Job Description"
        subtitle="Catálogo de descrições de cargo: missão, metas por nível de maturidade, requisitos e perfil ideal."
        right={<RestrictedBadge>Restrito ao RH e C-Level</RestrictedBadge>}
      />

      <div className="jd-layout">
        {/* ───────────── Aside: busca + lista agrupada por departamento ─────── */}
        <aside className="jd-side">
          {ehRh && (
            <Button variant="pri" className="jd-nova" onClick={abrirNova}>
              <Plus size={16} /> Nova descrição
            </Button>
          )}
          <div className="jd-search">
            <Search size={15} />
            <input
              type="search"
              placeholder="Buscar cargo ou departamento…"
              aria-label="Buscar cargo ou departamento"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          {erro && <p className="login-err">{erro}</p>}
          {lista == null && !erro && (
            <EsqueletoDePilha quantidade={5} altura={34} rotulo="Carregando as descrições…" />
          )}
          {lista != null && lista.length === 0 && !erro && (
            <p className="cult-empty">
              Nenhuma descrição de cargo cadastrada.
              {ehRh ? ' Use “Nova descrição” para criar a primeira.' : ''}
            </p>
          )}
          {lista != null && lista.length > 0 && grupos.length === 0 && (
            <p className="cult-empty">Nenhum cargo encontrado para “{busca.trim()}”.</p>
          )}
          <nav className="jd-list" aria-label="Descrições de cargo por departamento">
            {grupos.map((grupo) => (
              <div key={grupo.dept} className="jd-group">
                <div className="jd-group-h">{grupo.dept}</div>
                {grupo.itens.map((jd) => {
                  const aberto = jd.id === selId
                  const gente = ocupantes[jd.id] ?? []
                  return (
                    <div key={jd.id} className="jd-no">
                      <button
                        type="button"
                        className={`jd-item ${aberto ? 'active' : ''}`.trim()}
                        aria-expanded={aberto}
                        onClick={() => setSelId(jd.id)}
                      >
                        {jd.cargo}
                      </button>
                      <div className={`jd-sanfona ${aberto ? 'aberta' : ''}`.trim()}>
                        <div className="jd-sanfona-i">
                          {pessoas == null ? (
                            <span className="jd-quem-vazio">Carregando o time…</span>
                          ) : gente.length === 0 ? (
                            <span className="jd-quem-vazio">Ninguém neste cargo hoje</span>
                          ) : (
                            <ul className="jd-quem">
                              {gente.map((pessoa, i) => (
                                <li key={pessoa.id} style={{ transitionDelay: `${i * 40}ms` }}>
                                  <Users size={11} aria-hidden />
                                  {pessoa.nome ?? 'Sem nome'}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            ))}
          </nav>

          {lista != null && lista.length > 0 && (
            <Button
              variant="sec"
              className="jd-baixar"
              disabled={baixando}
              onClick={() => void baixarCatalogo()}
            >
              <Download size={15} /> {baixando ? 'Gerando…' : 'Baixar catálogo em PDF'}
            </Button>
          )}

          {lista != null && lista.length > 0 && (
            <Button
              variant="sec"
              className="jd-baixar"
              disabled={baixandoDocx}
              onClick={() => void baixarCatalogoDocx()}
            >
              <FileText size={15} /> {baixandoDocx ? 'Gerando…' : 'Baixar em .docx'}
            </Button>
          )}
        </aside>

        {/* ───────────────────── Detalhe do cargo selecionado ───────────────── */}
        <section className="jd-main">
          {sel == null ? (
            lista == null ? (
              <EsqueletoDeTexto linhas={6} rotulo="Carregando a descrição do cargo…" />
            ) : (
              <p className="cult-empty">
                Selecione um cargo na lista ao lado para ver a descrição completa.
              </p>
            )
          ) : (
            <>
              <div className="jd-head">
                <div className="jd-head-t">
                  {sel.dept && <Tag>{sel.dept}</Tag>}
                  <h2>{sel.cargo}</h2>
                </div>
                <div className="act">
                  {ehRh && (
                    <SmallButton tone="approve" onClick={() => abrirEdicao(sel)}>
                      <Pencil size={13} /> Editar
                    </SmallButton>
                  )}
                  <Button variant="sec" onClick={() => void copiarAnuncio(sel)}>
                    <ClipboardCopy size={15} /> Gerar anúncio
                  </Button>
                </div>
              </div>

              {sel.missao && (
                <div className="jd-sec">
                  <h3>Missão</h3>
                  <p>{sel.missao}</p>
                </div>
              )}

              {sel.dia_a_dia.length > 0 && (
                <div className="jd-sec">
                  <h3>No dia a dia</h3>
                  <ul className="jd-ul">
                    {sel.dia_a_dia.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {sel.conhecimentos.length > 0 && (
                <div className="jd-sec">
                  <h3>Conhecimentos e competências técnicas</h3>
                  <ul className="jd-ul">
                    {sel.conhecimentos.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {sel.perfil_comp && (
                <div className="jd-sec">
                  <h3>Perfil comportamental ideal</h3>
                  <p>{sel.perfil_comp}</p>
                </div>
              )}

              {sel.perfil_tec && (
                <div className="jd-sec">
                  <h3>Perfil técnico ideal</h3>
                  <p>{sel.perfil_tec}</p>
                </div>
              )}

              {sel.metas.length > 0 && (
                <div className="jd-sec">
                  <h3>Metas por nível de maturidade</h3>
                  <Table>
                    <thead>
                      <tr>
                        <th>Nível</th>
                        <th>Salário</th>
                        <th>Meta</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sel.metas.map((m, i) => (
                        <tr key={i}>
                          <td>{m.nivel}</td>
                          <td className="num">{m.salario}</td>
                          <td>{m.meta}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}

              {sel.escolaridade.length > 0 && (
                <div className="jd-sec">
                  <h3>Requisitos de escolaridade</h3>
                  <Table>
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Descrição</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sel.escolaridade.map((e, i) => (
                        <tr key={i}>
                          <td>{e.item}</td>
                          <td>{e.desc}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}

              <p className="priv-note">
                Conteúdo confidencial (faixas salariais por nível) — visível apenas ao RH e ao
                C-Level.{' '}
                {ehRh ? 'A gestão do catálogo é restrita ao RH.' : 'A edição é feita pelo RH.'}
              </p>
            </>
          )}
        </section>
      </div>

      {/* Modal nova/editar descrição de cargo (RH) */}
      <Modal
        open={modalAberto}
        title={editandoId == null ? 'Nova descrição de cargo' : 'Editar descrição de cargo'}
        subtitle="Nas listas “No dia a dia” e “Conhecimentos”, escreva um item por linha."
        onClose={() => setModalAberto(false)}
      >
        <div className="grid">
          <Field label="Departamento" htmlFor="jdDept">
            <input
              id="jdDept"
              type="text"
              placeholder="Ex.: COMERCIAL"
              value={form.dept}
              onChange={(e) => setCampo('dept', e.target.value)}
            />
          </Field>
          <Field label="Cargo" required htmlFor="jdCargo">
            <input
              id="jdCargo"
              type="text"
              placeholder="Ex.: SDR — Representante de Desenvolvimento de Vendas"
              value={form.cargo}
              onChange={(e) => setCampo('cargo', e.target.value)}
            />
          </Field>
        </div>
        <div className="f full" style={{ marginTop: 16 }}>
          <label htmlFor="jdMissao">Missão</label>
          <textarea
            id="jdMissao"
            rows={3}
            placeholder="Missão do cargo…"
            value={form.missao}
            onChange={(e) => setCampo('missao', e.target.value)}
          />
        </div>
        <div className="f full" style={{ marginTop: 12 }}>
          <label htmlFor="jdPerfilComp">Perfil comportamental ideal</label>
          <textarea
            id="jdPerfilComp"
            rows={2}
            placeholder="Perfil comportamental ideal…"
            value={form.perfil_comp}
            onChange={(e) => setCampo('perfil_comp', e.target.value)}
          />
        </div>
        <div className="f full" style={{ marginTop: 12 }}>
          <label htmlFor="jdPerfilTec">Perfil técnico ideal</label>
          <textarea
            id="jdPerfilTec"
            rows={2}
            placeholder="Perfil técnico ideal…"
            value={form.perfil_tec}
            onChange={(e) => setCampo('perfil_tec', e.target.value)}
          />
        </div>
        <div className="f full" style={{ marginTop: 12 }}>
          <label htmlFor="jdDiaADia">
            No dia a dia
            <span className="hint">· um item por linha</span>
          </label>
          <textarea
            id="jdDiaADia"
            rows={6}
            placeholder={'Atividade 1\nAtividade 2\n…'}
            value={form.diaADia}
            onChange={(e) => setCampo('diaADia', e.target.value)}
          />
        </div>
        <div className="f full" style={{ marginTop: 12 }}>
          <label htmlFor="jdConhecimentos">
            Conhecimentos e competências técnicas
            <span className="hint">· um item por linha</span>
          </label>
          <textarea
            id="jdConhecimentos"
            rows={5}
            placeholder={'Conhecimento 1\nConhecimento 2\n…'}
            value={form.conhecimentos}
            onChange={(e) => setCampo('conhecimentos', e.target.value)}
          />
        </div>

        <div className="jd-build">
          <div className="jd-build-bar">
            <b>Metas por nível de maturidade</b>
            <SmallButton
              tone="approve"
              onClick={() =>
                setCampo('metas', [...form.metas, { nivel: '', salario: '', meta: '' }])
              }
            >
              + Adicionar nível
            </SmallButton>
          </div>
          {form.metas.length === 0 && (
            <p className="cult-empty">Nenhum nível. Use “Adicionar nível” para começar.</p>
          )}
          {form.metas.map((m, i) => (
            <div key={i} className="jd-build-row">
              <input
                type="text"
                aria-label={`Nível da meta ${i + 1}`}
                placeholder="Nível (ex.: Júnior)"
                value={m.nivel}
                onChange={(e) => setMeta(i, 'nivel', e.target.value)}
              />
              <input
                type="text"
                aria-label={`Salário da meta ${i + 1}`}
                placeholder="Salário (ex.: R$ 2.500)"
                value={m.salario}
                onChange={(e) => setMeta(i, 'salario', e.target.value)}
              />
              <input
                type="text"
                aria-label={`Meta do nível ${i + 1}`}
                placeholder="Meta do nível…"
                value={m.meta}
                onChange={(e) => setMeta(i, 'meta', e.target.value)}
              />
              <SmallButton
                tone="reject"
                onClick={() =>
                  setCampo(
                    'metas',
                    form.metas.filter((_, j) => j !== i),
                  )
                }
              >
                Remover
              </SmallButton>
            </div>
          ))}
        </div>

        <div className="jd-build">
          <div className="jd-build-bar">
            <b>Requisitos de escolaridade</b>
            <SmallButton
              tone="approve"
              onClick={() =>
                setCampo('escolaridade', [...form.escolaridade, { item: '', desc: '' }])
              }
            >
              + Adicionar requisito
            </SmallButton>
          </div>
          {form.escolaridade.length === 0 && (
            <p className="cult-empty">Nenhum requisito. Use “Adicionar requisito” para começar.</p>
          )}
          {form.escolaridade.map((e, i) => (
            <div key={i} className="jd-build-row escol">
              <input
                type="text"
                aria-label={`Item do requisito ${i + 1}`}
                placeholder="Item (ex.: Pleno)"
                value={e.item}
                onChange={(ev) => setEscol(i, 'item', ev.target.value)}
              />
              <input
                type="text"
                aria-label={`Descrição do requisito ${i + 1}`}
                placeholder="Descrição do requisito…"
                value={e.desc}
                onChange={(ev) => setEscol(i, 'desc', ev.target.value)}
              />
              <SmallButton
                tone="reject"
                onClick={() =>
                  setCampo(
                    'escolaridade',
                    form.escolaridade.filter((_, j) => j !== i),
                  )
                }
              >
                Remover
              </SmallButton>
            </div>
          ))}
        </div>

        {erroForm && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erroForm}
          </p>
        )}
        <div
          style={{
            marginTop: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
          }}
        >
          {emEdicao != null && (
            <SmallButton
              tone="reject"
              disabled={removendo}
              style={{ marginRight: 'auto' }}
              onClick={() => void remover(emEdicao)}
            >
              {removendo ? 'Excluindo…' : 'Excluir descrição'}
            </SmallButton>
          )}
          <Button variant="sec" onClick={() => setModalAberto(false)}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={salvando} onClick={() => void salvar()}>
            {salvando ? 'Salvando…' : editandoId == null ? 'Criar descrição' : 'Salvar alterações'}
          </Button>
        </div>
      </Modal>

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}
