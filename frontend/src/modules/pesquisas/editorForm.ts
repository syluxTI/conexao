/**
 * O MODELO DO CONSTRUTOR DE FORMULÁRIO — o que o editor manipula enquanto o RH
 * monta a pesquisa, antes de virar linha no banco.
 *
 * Fica fora do componente porque é aqui que moram as duas regras que a tela não
 * consegue demonstrar sozinha: a ORDEM dos cards é a `ordem` gravada, e cada
 * linha (pergunta ou opção) precisa de IDENTIDADE PRÓPRIA.
 *
 * ⚠️ POR QUE ID EM VEZ DE ÍNDICE COMO CHAVE: o editor arrasta cards e exclui
 * opções do meio da lista. Com o índice na `key`, o React reaproveita o input
 * da posição — o texto da linha 3 aparece na linha 2 depois de excluir a 2, e o
 * cursor pula de campo no meio da digitação. Com id estável, o nó acompanha o
 * dado. Não é preciosismo: é a diferença entre reordenar e embaralhar.
 */

import { usaOpcoes } from './lib'
import type { Pergunta, TipoPergunta } from './lib'

/**
 * Contador de módulo em vez de `crypto.randomUUID()`: estes ids vivem só
 * enquanto o modal está aberto (o id de verdade nasce no banco), e um número
 * crescente é legível no DOM quando um teste falha.
 */
let sequencia = 0
function idLocal(prefixo: string): string {
  sequencia += 1
  return `${prefixo}${sequencia}`
}

/** Uma linha de opção de resposta — o "cubo + barra + excluir" do card aberto. */
export interface OpcaoForm {
  id: string
  texto: string
}

/** Um card do construtor (valores brutos dos inputs, ainda em texto). */
export interface PerguntaForm {
  id: string
  /**
   * O id da pergunta GRAVADA que este card representa — null na pergunta nova.
   * Vai no corpo para o backend atualizar a pergunta no lugar, em vez de
   * apagá-la com as respostas (ver `atualizarPesquisa`, 0113). O `id` acima é
   * só da tela: nasce local para o card sobreviver ao reordenar.
   */
  dbId: string | null
  texto: string
  tipo: TipoPergunta
  escalaMin: string
  escalaMax: string
  opcoes: OpcaoForm[]
  /** Precisa de resposta para o envio ser aceito (0113). */
  obrigatoria: boolean
}

/** Pergunta pronta para o corpo do POST/PUT — o que a API valida de novo. */
export interface CorpoPergunta {
  /** Só na pergunta já gravada (ver `PerguntaForm.dbId`). */
  id?: string
  texto: string
  tipo: TipoPergunta
  /** Só quando marcada — ausente vale "não obrigatória". */
  obrigatoria?: true
  escala_min?: number
  escala_max?: number
  opcoes?: string[]
}

export function novaOpcaoForm(): OpcaoForm {
  return { id: idLocal('o'), texto: '' }
}

/**
 * Card novo já em 'escala' 0–10: é o formato mais usado nas pesquisas da casa
 * (clima, eNPS, desligamento) e o único que habilita o recorte de eNPS.
 */
export function novaPerguntaForm(): PerguntaForm {
  return {
    id: idLocal('q'),
    dbId: null,
    texto: '',
    tipo: 'escala',
    escalaMin: '0',
    escalaMax: '10',
    opcoes: [novaOpcaoForm()],
    obrigatoria: false,
  }
}

/** Pergunta gravada → card do construtor, com as opções já como linhas. */
export function paraForm(p: Pergunta): PerguntaForm {
  const opcoes = (p.opcoes ?? []).map((texto) => ({ id: idLocal('o'), texto }))
  return {
    id: idLocal('q'),
    dbId: p.id,
    obrigatoria: p.obrigatoria === true,
    texto: p.texto,
    tipo: p.tipo,
    escalaMin: p.escala_min != null ? String(p.escala_min) : '0',
    escalaMax: p.escala_max != null ? String(p.escala_max) : '10',
    // Um card de escolha sempre abre com ao menos uma barra para digitar.
    opcoes: opcoes.length > 0 ? opcoes : [novaOpcaoForm()],
  }
}

/** O que o card mostra fechado — nunca uma linha em branco. */
export function resumoDaPergunta(p: Pick<PerguntaForm, 'texto'>): string {
  return p.texto.trim() === '' ? 'Pergunta sem enunciado' : p.texto.trim()
}

/**
 * Reordenação por posição — o que o arrasto (e as setas do teclado) produzem.
 *
 * Devolve SEMPRE uma lista nova, e a original intacta: o estado do React é
 * substituído, não mutado, senão o re-render não acontece.
 */


export function moverItem<T>(lista: T[], de: number, para: number): T[] {
  if (de === para) return lista
  if (de < 0 || de >= lista.length || para < 0 || para >= lista.length) return lista
  const copia = [...lista]
  const [movido] = copia.splice(de, 1)
  copia.splice(para, 0, movido)
  return copia
}

export type ResultadoCorpo =
  | { ok: true; perguntas: CorpoPergunta[] }
  | { ok: false; erro: string }

/**
 * Valida os cards e monta o corpo do pedido.
 *
 * A API revalida tudo isto (`extrairPerguntas`, no service) — esta passagem
 * existe para a mensagem chegar com o NÚMERO DO CARD, que é o que o RH vê na
 * tela. Um 400 genérico não diz em qual dos catorze cards está o problema.
 */
export function montarCorpoPerguntas(forms: PerguntaForm[]): ResultadoCorpo {
  if (forms.length === 0) {
    return { ok: false, erro: 'Adicione ao menos uma pergunta ao formulário.' }
  }
  const perguntas: CorpoPergunta[] = []
  for (const [indice, p] of forms.entries()) {
    // O vínculo com a gravada e a marca de obrigatória só viajam quando
    // existem: pergunta nova e não obrigatória sai como sempre saiu.
    const extras: Pick<CorpoPergunta, 'id' | 'obrigatoria'> = {
      ...(p.dbId != null ? { id: p.dbId } : {}),
      ...(p.obrigatoria ? { obrigatoria: true as const } : {}),
    }
    const texto = p.texto.trim()
    if (texto === '') {
      return { ok: false, erro: `Informe o enunciado da pergunta ${indice + 1}.` }
    }
    if (p.tipo === 'escala') {
      const min = Number(p.escalaMin)
      const max = Number(p.escalaMax)
      if (!Number.isInteger(min) || !Number.isInteger(max) || min >= max) {
        return {
          ok: false,
          erro: `Escala inválida na pergunta ${indice + 1}: use inteiros com o mínimo menor que o máximo.`,
        }
      }
      perguntas.push({ ...extras, texto, tipo: p.tipo, escala_min: min, escala_max: max })
    } else if (usaOpcoes(p.tipo)) {
      // Barra em branco é linha que o RH abriu e não usou — descartar é o que
      // ele espera; recusar o salvamento por causa dela seria implicância.
      const opcoes = p.opcoes.map((o) => o.texto.trim()).filter((o) => o !== '')
      if (opcoes.length === 0) {
        return {
          ok: false,
          erro: `Informe ao menos uma opção de resposta na pergunta ${indice + 1}.`,
        }
      }
      perguntas.push({ ...extras, texto, tipo: p.tipo, opcoes })
    } else {
      perguntas.push({ ...extras, texto, tipo: p.tipo })
    }
  }
  return { ok: true, perguntas }
}
