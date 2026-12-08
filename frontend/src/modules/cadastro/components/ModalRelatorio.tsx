import { useMemo, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import { Download } from 'lucide-react'
import { Button, Field, Modal } from '../../../shared/components'
import { FUNCAO_LABEL, ROLE_LABEL } from '../../../shared/lib/roles'
import type { Funcao, Role } from '../../../shared/lib/roles'
import { hojeIso, opcoesDoFiltro } from '../lib'
import type { Ficha, FiltroPrestadores, Prestador } from '../lib'
import {
  BLOCOS_RELATORIO,
  FILTRO_RELATORIO_VAZIO,
  colunasDoRelatorio,
  nomeDoArquivo,
  planilhaDoRelatorio,
  prestadoresDoRelatorio,
} from '../relatorio'
import type { BlocoRelatorio, FiltroRelatorio } from '../relatorio'

/**
 * O pop-up de "Baixar relatório" — perguntas antes do arquivo.
 *
 * Duas perguntas, e a segunda é a que existe por causa do destino do arquivo:
 * QUEM entra (seis filtros) e O QUE vai junto (os blocos da ficha, mais um
 * "Cadastro completo" que marca todos de uma vez). Depois de baixado o .xlsx
 * vive fora do portal, fora de qualquer RLS — por isso todo bloco além da
 * identificação nasce desmarcado, o completo inclusive.
 *
 * A escrita do arquivo mora aqui, e o CONTEÚDO mora em `relatorio.ts`, testado
 * célula a célula. Aqui só sobra a parte que não dá para testar sem gerar um
 * binário: chamar a biblioteca e entregar o download.
 */
export function ModalRelatorio({
  open,
  onClose,
  ativos,
  fichas,
  porId,
  filtroDaTela,
  avisar,
}: {
  open: boolean
  onClose: () => void
  ativos: Prestador[]
  fichas: Record<string, Ficha>
  porId: Record<string, Prestador>
  /** O que já está aplicado na lista — o pop-up nasce com ele. */
  filtroDaTela: FiltroPrestadores
  avisar: (msg: string) => void
}) {
  /**
   * O pop-up HERDA o recorte da tela: o que você vê é o que você baixa. Nascer
   * em branco faria quem filtrou o Comercial e clicou em baixar levar a empresa
   * inteira sem perceber.
   *
   * Inicializador de `useState`, e não efeito, porque o componente é montado do
   * zero a cada abertura (ver o `relatorioAberto &&` na página) — um efeito aqui
   * seria um segundo render só para chegar ao mesmo valor.
   */
  const [filtro, setFiltro] = useState<FiltroRelatorio>(() => ({
    ...FILTRO_RELATORIO_VAZIO,
    setor: filtroDaTela.setor,
    cargo: filtroDaTela.cargo,
  }))
  /**
   * Os blocos NÃO herdam nada — nascem vazios toda vez, de propósito. Lembrar
   * que da última vez marcaram "Dados bancários" faria o download seguinte sair
   * com a conta de todo mundo por inércia.
   */
  const [blocos, setBlocos] = useState<BlocoRelatorio[]>([])
  const [baixando, setBaixando] = useState(false)
  const [erro, setErro] = useState('')

  const { setores, cargos } = useMemo(
    () => opcoesDoFiltro(ativos, { setor: filtro.setor, cargo: filtro.cargo }),
    [ativos, filtro.setor, filtro.cargo],
  )

  /**
   * As opções de papel, função, contrato e gestor saem de quem ESTÁ na lista.
   * Oferecer "C-Level" numa empresa sem C-Level é oferecer um filtro que só
   * pode devolver planilha vazia.
   */
  const opcoes = useMemo(() => {
    const papeis = new Set<Role>()
    const funcoes = new Set<Funcao>()
    const contratos = new Set<'pj' | 'clt'>()
    const gestores = new Map<string, string>()
    for (const p of ativos) {
      if (p.papel != null) papeis.add(p.papel)
      if (p.funcao_especifica != null) funcoes.add(p.funcao_especifica)
      const tipo = fichas[p.id]?.tipo_contrato
      if (tipo != null) contratos.add(tipo)
      if (p.gestor_id != null && porId[p.gestor_id] != null) {
        gestores.set(p.gestor_id, rotuloDoColaborador(porId[p.gestor_id]))
      }
    }
    return {
      papeis: [...papeis].sort((a, b) => ROLE_LABEL[a].localeCompare(ROLE_LABEL[b], 'pt-BR')),
      funcoes: [...funcoes].sort((a, b) => FUNCAO_LABEL[a].localeCompare(FUNCAO_LABEL[b], 'pt-BR')),
      contratos: [...contratos].sort(),
      gestores: [...gestores.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')),
      temSemFuncao: ativos.some((p) => p.funcao_especifica == null),
    }
  }, [ativos, fichas, porId])

  const lista = useMemo(
    () => prestadoresDoRelatorio(ativos, fichas, filtro),
    [ativos, fichas, filtro],
  )
  const totalColunas = colunasDoRelatorio(blocos).length

  // Trocar de setor pode deixar o cargo escolhido órfão — mesma regra da tela.
  const escolherSetor = (setor: string) => {
    const aindaVale = opcoesDoFiltro(ativos, { setor, cargo: '' }).cargos.includes(filtro.cargo)
    setFiltro({ ...filtro, setor, cargo: aindaVale ? filtro.cargo : '' })
  }

  const alternarBloco = (id: BlocoRelatorio) =>
    setBlocos((atuais) =>
      atuais.includes(id) ? atuais.filter((b) => b !== id) : [...atuais, id],
    )

  /*
   * O CADASTRO COMPLETO — a ficha inteira num clique.
   *
   * Nove blocos marcados um a um é o mesmo trabalho manual que a planilha existe
   * para poupar. Mas continua sendo UM CLIQUE DELIBERADO: a caixa nasce vazia,
   * como todas as outras, porque saúde e dados bancários não podem sair por
   * inércia num arquivo que vai virar anexo de e-mail.
   *
   * `marcados` é DERIVADO, não guardado em estado próprio. Um booleano separado
   * ficaria mentindo assim que alguém desmarcasse um bloco no meio — a caixa
   * diria "completo" com a saúde de fora.
   */
  const opcionais = BLOCOS_RELATORIO.filter((b) => b.fixo !== true).map((b) => b.id)
  const tudoMarcado = opcionais.every((id) => blocos.includes(id))
  const alternarTudo = () => setBlocos(tudoMarcado ? [] : opcionais)

  async function baixar() {
    setBaixando(true)
    setErro('')
    try {
      const hoje = hojeIso()
      const { linhas, larguras } = planilhaDoRelatorio({ lista, fichas, porId, blocos, hoje })
      // Import dinâmico: a biblioteca só pesa no bundle de quem clica em baixar,
      // e não na primeira tela do portal.
      const { default: writeXlsxFile } = await import('write-excel-file/browser')
      const arquivo = writeXlsxFile(linhas, {
        columns: larguras,
        sheet: 'Prestadores ativos',
        // Cabeçalho congelado: sem isso, na linha 80 ninguém sabe mais qual
        // coluna é a agência e qual é a conta.
        stickyRowsCount: 1,
      })
      await arquivo.toFile(nomeDoArquivo(filtro, hoje))
      avisar(`Relatório baixado — ${lista.length} prestador(es).`)
      onClose()
    } catch {
      setErro('Não foi possível gerar o arquivo. Tente de novo.')
    } finally {
      setBaixando(false)
    }
  }

  const tituloSecao = {
    fontSize: 12.5,
    fontWeight: 800,
    margin: '16px 0 10px',
    paddingTop: 12,
    borderTop: '1px solid var(--line)',
  } as const

  return (
    <Modal
      open={open}
      title="Baixar relatório de prestadores ativos"
      subtitle="Escolha o recorte e quais dados a planilha leva"
      onClose={onClose}
    >
      <h3 style={{ ...tituloSecao, marginTop: 0, paddingTop: 0, borderTop: 'none' }}>Filtrar</h3>
      <div className="grid">
        <Field label="Setor / Equipe" htmlFor="rel-setor">
          <select id="rel-setor" value={filtro.setor} onChange={(e) => escolherSetor(e.target.value)}>
            <option value="">Todos os setores</option>
            {setores.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>

        <Field label="Cargo" htmlFor="rel-cargo">
          <select
            id="rel-cargo"
            value={filtro.cargo}
            onChange={(e) => setFiltro({ ...filtro, cargo: e.target.value })}
          >
            <option value="">Todos os cargos</option>
            {cargos.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </Field>

        <Field label="Perfil de acesso" htmlFor="rel-papel">
          <select
            id="rel-papel"
            value={filtro.papel}
            onChange={(e) => setFiltro({ ...filtro, papel: e.target.value as Role | '' })}
          >
            <option value="">Todos os perfis</option>
            {opcoes.papeis.map((p) => (
              <option key={p} value={p}>{ROLE_LABEL[p]}</option>
            ))}
          </select>
        </Field>

        <Field label="Função específica" htmlFor="rel-funcao">
          <select
            id="rel-funcao"
            value={filtro.funcao}
            onChange={(e) =>
              setFiltro({ ...filtro, funcao: e.target.value as Funcao | 'nenhuma' | '' })
            }
          >
            <option value="">Todas</option>
            {opcoes.funcoes.map((f) => (
              <option key={f} value={f}>{FUNCAO_LABEL[f]}</option>
            ))}
            {opcoes.temSemFuncao && <option value="nenhuma">Sem função específica</option>}
          </select>
        </Field>

        <Field label="Tipo de contrato" htmlFor="rel-contrato">
          <select
            id="rel-contrato"
            value={filtro.tipoContrato}
            onChange={(e) =>
              setFiltro({ ...filtro, tipoContrato: e.target.value as 'pj' | 'clt' | '' })
            }
          >
            <option value="">Todos</option>
            {opcoes.contratos.map((c) => (
              <option key={c} value={c}>{c.toUpperCase()}</option>
            ))}
          </select>
        </Field>

        <Field label="Gestor" htmlFor="rel-gestor">
          <select
            id="rel-gestor"
            value={filtro.gestorId}
            onChange={(e) => setFiltro({ ...filtro, gestorId: e.target.value })}
          >
            <option value="">Todos os gestores</option>
            {opcoes.gestores.map(([id, nome]) => (
              <option key={id} value={id}>{nome}</option>
            ))}
          </select>
        </Field>
      </div>

      <h3 style={tituloSecao}>O que incluir</h3>
      <div style={{ display: 'grid', gap: 10 }}>
        <label
          className="chk"
          htmlFor="rel-bloco-tudo"
          // Fundo e borda sólida separam a caixa mestre das nove tracejadas de
          // baixo: sem isso ela vira "mais um bloco" no meio da pilha.
          style={{ background: 'var(--canvas)', borderStyle: 'solid' }}
        >
          <input id="rel-bloco-tudo" type="checkbox" checked={tudoMarcado} onChange={alternarTudo} />
          <div className="ct">
            <b>Cadastro completo</b>
            <p>marca todos os blocos abaixo — a ficha inteira, inclusive saúde e dados bancários</p>
          </div>
        </label>
        {BLOCOS_RELATORIO.map((bloco) => {
          const fixo = bloco.fixo === true
          return (
            <label
              key={bloco.id}
              className="chk"
              htmlFor={`rel-bloco-${bloco.id}`}
              style={fixo ? { opacity: 0.75, cursor: 'default' } : undefined}
            >
              <input
                id={`rel-bloco-${bloco.id}`}
                type="checkbox"
                checked={fixo || blocos.includes(bloco.id)}
                disabled={fixo}
                onChange={() => alternarBloco(bloco.id)}
              />
              <div className="ct">
                <b>
                  {bloco.label}
                  {fixo && ' — sempre incluído'}
                </b>
                <p>{bloco.resumo}</p>
              </div>
            </label>
          )
        })}
      </div>

      {/* A contagem ao vivo é o que impede o download surpresa: quem cruzou dois
          filtros até sobrar ninguém descobre aqui, e não ao abrir o arquivo. */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          marginTop: 18,
          paddingTop: 14,
          borderTop: '1px solid var(--line)',
        }}
      >
        <span style={{ fontSize: 12.5, color: 'var(--biz)' }}>
          {lista.length} de {ativos.length} prestador(es) · {totalColunas} coluna(s)
        </span>
        <div className="act">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="pri" onClick={() => void baixar()} disabled={lista.length === 0 || baixando}>
            <Download size={16} /> {baixando ? 'Gerando...' : 'Baixar .xlsx'}
          </Button>
        </div>
      </div>

      {erro !== '' && <p className="login-err">{erro}</p>}
    </Modal>
  )
}
