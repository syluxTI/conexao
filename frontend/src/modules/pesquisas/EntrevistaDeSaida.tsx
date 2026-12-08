import { useEffect, useState } from 'react'
import { Lock } from 'lucide-react'
import { Button, EsqueletoDePilha, Field, Modal } from '../../shared/components'
import { apiFetch } from '../../shared/services/api'

/**
 * A ENTREVISTA DE DESLIGAMENTO RESPONDIDA — e a "RESPOSTA DO RH".
 *
 * Abre pela lista de desligados, depois que a pessoa respondeu. Mostra a
 * identificação (tirada do convite e do Cadastro, não perguntada a quem sai) e
 * as respostas com os comentários. O formulário das anotações do RH — motivo
 * classificado, riscos, recontratação, encaminhamento — abre em SEGUNDO modal,
 * pelo botão "Resposta do RH" no topo, ao lado do "Fechar".
 *
 * ⚠️ A SEPARAÇÃO ENTRE AS DUAS METADES NÃO É ENFEITE. Num modal está o que a
 * PESSOA escreveu; no outro, o que o RH concluiu sobre ela — classificação de
 * motivo, risco trabalhista, recomendação de recontratação. Num documento que
 * vira anexo de processo, confundir uma coisa com a outra é o erro caro. Daí o
 * bloco interno continuar com fundo próprio, cadeado no título e a frase
 * dizendo que o colaborador nunca viu aquilo, mesmo já estando sozinho na tela.
 *
 * O formulário ficava NO FIM da mesma rolagem, e era o ponto fraco do desenho:
 * identificação, N perguntas, seis grupos de opção e dois campos longos num
 * scroll só — para anotar, o RH rolava a entrevista inteira, e para reler uma
 * resposta enquanto anotava, rolava de volta. Em modal próprio cada metade
 * nasce no topo, e o "Salvar anotações" vive ao lado do formulário que salva.
 *
 * As ações ficam no TOPO (prop `acoes` do `Modal`) nos dois, pelo mesmo motivo
 * da ficha do prestador, no Cadastro.
 */

interface Anotacoes {
  motivo_classificado: string | null
  motivo_outro: string | null
  evitavel: string | null
  recontratacao: string | null
  risco_conhecimento: string | null
  risco_trabalhista: string | null
  pontos_atencao: string | null
  acoes_sugeridas: string | null
  encaminhar_para: string | null
  updated_at?: string
}

interface Entrevista {
  identificacao: {
    nome: string
    cargo: string | null
    setor: string | null
    gestor: string | null
    admissao: string | null
    desligamento: string | null
    entrevista: string | null
  }
  respostas: { pergunta: string; resposta: string | null; comentario: string | null }[]
  anotacoes: Anotacoes | null
}

/** As opções do PDF — as mesmas dos checks da 0113 e de `OPCOES_ANOTACAO` no backend. */
const OPCOES: Record<
  'motivo_classificado' | 'evitavel' | 'recontratacao' | 'risco_conhecimento' | 'risco_trabalhista' | 'encaminhar_para',
  { rotulo: string; opcoes: string[] }
> = {
  motivo_classificado: {
    rotulo: 'Motivo classificado',
    opcoes: ['Remuneração', 'Liderança', 'Carreira', 'Clima / Ambiente', 'Motivo pessoal', 'Proposta externa', 'Comportamental', 'Flexibilidade', 'Outro'],
  },
  evitavel: { rotulo: 'Desligamento evitável?', opcoes: ['Sim', 'Não', 'Parcialmente'] },
  recontratacao: { rotulo: 'Recontratação recomendada?', opcoes: ['Sim', 'Não', 'Com ressalvas'] },
  risco_conhecimento: { rotulo: 'Risco de perda de conhecimento crítico?', opcoes: ['Alto', 'Médio', 'Baixo'] },
  risco_trabalhista: { rotulo: 'Risco de processo trabalhista?', opcoes: ['Alto', 'Médio', 'Baixo'] },
  encaminhar_para: { rotulo: 'Encaminhar para', opcoes: ['Diretoria', 'Gestor da área', 'Somente arquivo RH'] },
}

const VAZIAS: Anotacoes = {
  motivo_classificado: null,
  motivo_outro: null,
  evitavel: null,
  recontratacao: null,
  risco_conhecimento: null,
  risco_trabalhista: null,
  pontos_atencao: null,
  acoes_sugeridas: null,
  encaminhar_para: null,
}

function dia(iso: string | null): string {
  if (iso == null) return '—'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

/**
 * Um grupo de opções do PDF, como botões de rádio; clicar na marcada desmarca.
 *
 * `role="radio"` em `<button>`, e não `<input type="radio">`: o grupo é
 * DESMARCÁVEL (o RH pode tirar uma classificação que pôs por engano), e radio
 * nativo não solta — uma vez marcado, só troca. O `aria-checked` dá ao leitor
 * de tela o mesmo que o nativo daria.
 */
function GrupoDeOpcoes({
  campo,
  valor,
  podeEditar,
  aoMudar,
}: {
  campo: keyof typeof OPCOES
  valor: string | null
  podeEditar: boolean
  aoMudar: (v: string | null) => void
}) {
  const { rotulo, opcoes } = OPCOES[campo]
  return (
    <div className="ent-grupo">
      <label>{rotulo}</label>
      <div className="ent-opcoes" role="radiogroup" aria-label={rotulo}>
        {opcoes.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={valor === o}
            className={`ent-opcao${valor === o ? ' on' : ''}`}
            disabled={!podeEditar}
            onClick={() => aoMudar(valor === o ? null : o)}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * O FORMULÁRIO DA RESPOSTA DO RH — o antigo bloco "Uso interno do RH".
 *
 * Virou componente porque agora é o corpo de um modal, mas segue sendo a mesma
 * `<section className="ent-bloco interno">` de antes: o fundo próprio, o
 * cadeado e o aviso continuam porque este formulário pode ser impresso, colado
 * num processo ou lido fora de contexto — e aí a única coisa que diz "isto não
 * é voz do colaborador" é o que está desenhado nele.
 */
function FormularioDoRH({
  anotacoes,
  podeAnotar,
  mudar,
}: {
  anotacoes: Anotacoes
  podeAnotar: boolean
  mudar: (mudanca: Partial<Anotacoes>) => void
}) {
  return (
    <section className="ent-bloco interno">
      <h4 className="ent-titulo">
        <Lock size={14} aria-hidden="true" /> Uso interno do RH
      </h4>
      <p className="ent-nota">
        Não preenchido pelo colaborador, e nunca visto por ele.
        {!podeAnotar && ' Somente o RH edita este bloco.'}
      </p>

      <GrupoDeOpcoes
        campo="motivo_classificado"
        valor={anotacoes.motivo_classificado}
        podeEditar={podeAnotar}
        aoMudar={(v) => mudar({ motivo_classificado: v })}
      />
      {anotacoes.motivo_classificado === 'Outro' && (
        <Field label="Outro motivo" htmlFor="ent-motivo-outro">
          <input
            id="ent-motivo-outro"
            maxLength={200}
            value={anotacoes.motivo_outro ?? ''}
            disabled={!podeAnotar}
            onChange={(e) => mudar({ motivo_outro: e.target.value })}
          />
        </Field>
      )}

      {/* Os quatro juízos em duas colunas: são perguntas curtas de três
          opções, e uma por linha esticava o bloco sem precisão. */}
      <div className="ent-dupla">
        {(['evitavel', 'recontratacao', 'risco_conhecimento', 'risco_trabalhista'] as const).map(
          (c) => (
            <GrupoDeOpcoes
              key={c}
              campo={c}
              valor={anotacoes[c]}
              podeEditar={podeAnotar}
              aoMudar={(v) => mudar({ [c]: v })}
            />
          ),
        )}
      </div>

      <div className="ent-grupo">
        <label htmlFor="ent-pontos">Pontos de atenção identificados</label>
        <textarea
          id="ent-pontos"
          rows={3}
          maxLength={4000}
          value={anotacoes.pontos_atencao ?? ''}
          disabled={!podeAnotar}
          onChange={(e) => mudar({ pontos_atencao: e.target.value })}
        />
      </div>
      <div className="ent-grupo">
        <label htmlFor="ent-acoes">Ações sugeridas e encaminhamentos</label>
        <textarea
          id="ent-acoes"
          rows={3}
          maxLength={4000}
          value={anotacoes.acoes_sugeridas ?? ''}
          disabled={!podeAnotar}
          onChange={(e) => mudar({ acoes_sugeridas: e.target.value })}
        />
      </div>

      <GrupoDeOpcoes
        campo="encaminhar_para"
        valor={anotacoes.encaminhar_para}
        podeEditar={podeAnotar}
        aoMudar={(v) => mudar({ encaminhar_para: v })}
      />
    </section>
  )
}

export function EntrevistaDeSaida({
  conviteId,
  podeAnotar,
  aoFechar,
  avisar,
}: {
  conviteId: string
  /** Só o RH anota; o C-Level vê. */
  podeAnotar: boolean
  aoFechar: () => void
  avisar: (msg: string) => void
}) {
  const [entrevista, setEntrevista] = useState<Entrevista | null>(null)
  const [anotacoes, setAnotacoes] = useState<Anotacoes>(VAZIAS)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  /** O segundo modal, o da resposta do RH. Fechado por padrão. */
  const [respostaAberta, setRespostaAberta] = useState(false)

  useEffect(() => {
    let vivo = true
    apiFetch<Entrevista>(`/api/pesquisas/convites-saida/${conviteId}/entrevista`)
      .then((e) => {
        if (!vivo) return
        setEntrevista(e)
        setAnotacoes(e.anotacoes ?? VAZIAS)
      })
      .catch((e: unknown) => {
        if (vivo) setErro(e instanceof Error ? e.message : 'Não foi possível abrir a entrevista.')
      })
    return () => {
      vivo = false
    }
  }, [conviteId])

  function mudar(mudanca: Partial<Anotacoes>) {
    setAnotacoes((a) => ({ ...a, ...mudanca }))
  }

  async function salvar() {
    setErro('')
    setSalvando(true)
    try {
      const { anotacoes: gravadas } = await apiFetch<{ anotacoes: Anotacoes }>(
        `/api/pesquisas/convites-saida/${conviteId}/anotacoes`,
        { method: 'PUT', body: JSON.stringify(anotacoes) },
      )
      setAnotacoes(gravadas)
      avisar('Anotações do RH salvas.')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar as anotações.')
    } finally {
      setSalvando(false)
    }
  }

  const id = entrevista?.identificacao

  /** Nome, cargo e setor na mesma linha do subtítulo — o cabeçalho do documento. */
  const subtitulo =
    id == null
      ? 'Carregando…'
      : [id.nome, id.cargo?.trim(), id.setor?.trim()].filter(Boolean).join(' · ')

  /** Quando as anotações foram gravadas — o mesmo selo nos dois modais. */
  const salvoEm =
    anotacoes.updated_at != null ? (
      <span className="ent-salvo">Anotações salvas em {dia(anotacoes.updated_at)}</span>
    ) : null

  return (
    <>
      <Modal
        open
        desfoque
        rolagemInterna
        title="Entrevista de desligamento"
        subtitle={subtitulo}
        onClose={aoFechar}
        acoes={
          entrevista != null ? (
            <div className="ent-acoes">
              {salvoEm}
              <Button variant="sec" onClick={aoFechar}>
                Fechar
              </Button>
              {/*
               * O BOTÃO GRANDE, ao lado do "Fechar". É a porta do formulário do
               * RH, que não fica mais no fim desta rolagem — e aparece também
               * para o C-Level, que entra para LER: o formulário nasce todo
               * desabilitado para ele, e sem o "Salvar anotações".
               */}
              <Button
                variant="pri"
                className="ent-abrir-rh"
                onClick={() => setRespostaAberta(true)}
              >
                <Lock size={15} aria-hidden="true" /> Resposta do RH
              </Button>
            </div>
          ) : undefined
        }
      >
        {erro !== '' && <p className="login-err">{erro}</p>}
        {entrevista == null && erro === '' && (
          <EsqueletoDePilha quantidade={3} altura={120} rotulo="Carregando a entrevista…" />
        )}

        {entrevista != null && id != null && (
          <>
            <section className="ent-bloco">
              <h4 className="ent-titulo">Identificação</h4>
              {/* Não é perguntado a quem sai: vem do convite e do Cadastro. */}
              <dl className="ent-ident">
                <div><dt>Nome</dt><dd>{id.nome}</dd></div>
                <div><dt>Cargo</dt><dd>{id.cargo ?? '—'}</dd></div>
                <div><dt>Área / Setor</dt><dd>{id.setor ?? '—'}</dd></div>
                <div><dt>Gestor direto</dt><dd>{id.gestor ?? '—'}</dd></div>
                <div><dt>Admissão</dt><dd>{dia(id.admissao)}</dd></div>
                <div><dt>Desligamento</dt><dd>{dia(id.desligamento)}</dd></div>
                <div><dt>Data da entrevista</dt><dd>{dia(id.entrevista)}</dd></div>
              </dl>
            </section>

            <section className="ent-bloco">
              <h4 className="ent-titulo">
                Respostas
                {entrevista.respostas.length > 0 && (
                  <span className="ent-conta">{entrevista.respostas.length}</span>
                )}
              </h4>
              {entrevista.respostas.length === 0 ? (
                <p className="flow-note">As respostas desta entrevista não foram encontradas.</p>
              ) : (
                <ol className="ent-respostas">
                  {entrevista.respostas.map((r, i) => (
                    <li key={i}>
                      <p className="ent-pergunta">{r.pergunta}</p>
                      <p className={`ent-resposta${r.resposta == null ? ' vazia' : ''}`}>
                        {r.resposta ?? 'Sem resposta'}
                      </p>
                      {/*
                       * O comentário é o campo livre "quer comentar?" do
                       * formulário (0081). Vem entre aspas e em itálico porque é
                       * a VOZ da pessoa — misturá-lo com a resposta fechada faria
                       * o leitor atribuir à opção marcada uma frase que é
                       * ressalva dela.
                       */}
                      {r.comentario != null && <p className="ent-comentario">{r.comentario}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        )}
      </Modal>

      {/*
       * O SEGUNDO MODAL. Empilha por ordem de ABERTURA (ver `Modal`), então
       * nasce na frente da entrevista mesmo declarado aqui embaixo. Fechar este
       * NÃO fecha a entrevista: ir e voltar entre o que a pessoa disse e o que o
       * RH concluiu é o movimento mais comum desta tela.
       */}
      {respostaAberta && (
        <Modal
          open
          desfoque
          rolagemInterna
          title="Resposta do RH"
          subtitle={subtitulo}
          onClose={() => setRespostaAberta(false)}
          acoes={
            <div className="ent-acoes">
              {salvoEm}
              <Button variant="sec" onClick={() => setRespostaAberta(false)}>
                Fechar
              </Button>
              {podeAnotar && (
                <Button variant="pri" disabled={salvando} onClick={() => void salvar()}>
                  {salvando ? 'Salvando…' : 'Salvar anotações'}
                </Button>
              )}
            </div>
          }
        >
          {erro !== '' && <p className="login-err">{erro}</p>}
          <FormularioDoRH anotacoes={anotacoes} podeAnotar={podeAnotar} mudar={mudar} />
        </Modal>
      )}
    </>
  )
}
