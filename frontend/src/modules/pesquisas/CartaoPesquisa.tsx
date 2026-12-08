import type { ReactNode } from 'react'
import {
  TIPOS_PERGUNTA,
  faltamOpcoes,
  formatarData,
  pesquisaExpirada,
  rotuloAlvo,
} from './lib'
import type { Pergunta, Pesquisa } from './lib'

/**
 * O cartão de uma pesquisa, como no portal anterior: cabeçalho com nome e
 * status, descrição, as etiquetas de contexto e — o ponto todo — o QUESTIONÁRIO
 * INTEIRO listado por dentro, numerado, com o tipo de cada pergunta ao lado.
 *
 * Era uma tabela aqui antes. Tabela não comporta isso: são 14 enunciados por
 * pesquisa, e é justamente o questionário que o RH abre a tela para conferir
 * antes de mandar o link. A tabela mostrava só a contagem.
 */
export function CartaoPesquisa({
  pesquisa,
  perguntas,
  respostas,
  acoes,
  topo,
  rodape,
}: {
  pesquisa: Pesquisa
  perguntas: Pergunta[]
  /** Respostas recebidas por este portal (a apuração importada é outra coisa). */
  respostas: number
  /** Botões do RH. Ausente = ninguém edita (é o caso do C-Level). */
  acoes?: ReactNode
  topo?: ReactNode
  /**
   * Painel aberto no pé do cartão (hoje, os links de saída). Fica aqui e não no
   * cabeçalho porque é conteúdo, não ação: vem DEPOIS do questionário, que é o
   * que o RH confere antes de mandar o link a alguém.
   */
  rodape?: ReactNode
}) {
  const expirada = pesquisaExpirada(pesquisa) && pesquisa.status === 'ativa'
  const situacao = expirada ? 'expirada' : pesquisa.status
  const rotuloSituacao = expirada
    ? 'Expirada'
    : pesquisa.status === 'ativa'
      ? 'Ativa'
      : 'Encerrada'
  const incompletas = perguntas.filter(faltamOpcoes).length

  return (
    <div className="pq-card">
      <div className="pq-card-h">
        <h3>{pesquisa.nome}</h3>
        <div className="pq-h-r">
          <span className={`pq-status ${situacao}`}>{rotuloSituacao}</span>
          {acoes}
        </div>
      </div>

      {topo}

      {pesquisa.descricao && <p className="pq-desc">{pesquisa.descricao}</p>}

      <div className="pq-tags">
        <span className="pq-tag">{rotuloAlvo(pesquisa)}</span>
        <span className="pq-tag">
          {perguntas.length} {perguntas.length === 1 ? 'pergunta' : 'perguntas'}
        </span>
        <span className="pq-tag">Expira {formatarData(pesquisa.data_expiracao)}</span>
        <span className="pq-tag">
          {respostas} {respostas === 1 ? 'resposta' : 'respostas'}
        </span>
        {incompletas > 0 && (
          <span className="pq-tag alerta">
            {incompletas === 1
              ? '1 pergunta sem opções'
              : `${incompletas} perguntas sem opções`}
          </span>
        )}
      </div>
      {rodape}
      <div className="pq-qs">
        
        {perguntas.length === 0 && (
          <p className="pq-empty-r">Esta pesquisa ainda não tem perguntas.</p>
        )}
        {perguntas.map((p, i) => (
          <div className="pq-qrow" key={p.id}>
            <span className="pq-qn">{i + 1}</span>
            <span className="pq-qt">{p.texto}</span>
            {faltamOpcoes(p) ? (
              <span
                className="pq-badge falta"
                title="Pergunta de escolha sem opções de resposta cadastradas — ninguém consegue respondê-la assim."
              >
                {TIPOS_PERGUNTA[p.tipo]} · sem opções
              </span>
            ) : (
              <span className="pq-badge">{TIPOS_PERGUNTA[p.tipo]}</span>
            )}
          </div>
        ))}
      </div>

    </div>
  )
}
