/**
 * O CATÁLOGO DE COLUNAS da tabela de equipamentos.
 *
 * Alimenta a pílula de busca e o cabeçalho ordenável — uma lista, dois usos.
 * Ver `shared/lib/buscaNaColuna.ts` para o contrato e `ordenarPorCatalogo` para
 * como a ordem sai do texto da célula.
 *
 * ⚠️ SUBSTITUIU A BUSCA GLOBAL que esta tela tinha. Era um campo que varria
 *    nome, setor, cargo, descrição e número de série de uma vez
 *    (`filtrarEquipamentos`), e achava "notebook" sem que ninguém dissesse em
 *    que coluna procurar. A troca é por uniformidade: as tabelas do portal
 *    passaram todas a buscar por coluna, e duas gramáticas de busca na mesma
 *    ferramenta fazem quem usa adivinhar qual está valendo.
 *
 *    O QUE SE PERDEU, explicitamente: a busca que não precisa saber a coluna. Em
 *    troca, cada coluna agora responde sozinha — "só o Almoxarifado", "só os nº
 *    de série que começam com X" — o que a global não fazia.
 *
 * ⚠️ O FILTRO DE SITUAÇÃO NÃO VIROU COLUNA. Ele continua um `Select` à parte,
 *    porque é recorte e não busca: "só os não devolvidos" é uma pergunta
 *    fechada, de três opções, e digitá-la num campo de texto seria pedir que a
 *    pessoa acerte a grafia de um rótulo que o sistema já conhece.
 */

import { VAZIO } from '../../shared/lib/buscaNaColuna'
import type { ColunaBuscavel } from '../../shared/lib/buscaNaColuna'
import { ESTADO_LABEL, STATUS_LABEL, formatarBRL, formatarData } from './lib'
import type { Equipamento, EstadoEquipamento, PessoaDoControle, StatusEquipamento } from './lib'

/**
 * As sete colunas da tabela.
 *
 * `pessoas` entra por parâmetro porque o nome de quem recebeu não está na linha
 * — a linha tem o `user_id`, e quem procura está lendo o nome.
 */
export function colunasDosEquipamentos(
  pessoas: Map<string, PessoaDoControle>,
): ColunaBuscavel<Equipamento>[] {
  const quem = (e: Equipamento) => pessoas.get(e.user_id)
  return [
    {
      chave: 'colaborador',
      label: 'Colaborador',
      /*
       * A célula mostra TRÊS coisas: o nome, o setor·cargo embaixo e, para quem
       * já saiu, a data da saída. As três entram na busca — "almoxarifado" é o
       * que se digita para achar os equipamentos de um setor, e o setor só
       * existe naquela linha de apoio.
       */
      texto: (e) => {
        const p = quem(e)
        const apoio = [p?.setor, p?.cargo].filter(Boolean).join(' · ')
        const saida = p?.desligado_em != null ? ` Saiu em ${formatarData(p.desligado_em)}` : ''
        return `${p?.nome ?? VAZIO} ${apoio}${saida}`.trim()
      },
      /* Pelo NOME. Com o texto inteiro, a ordem agruparia por setor dentro de
         cada nome — e o setor já tem como ser procurado na busca. */
      ordenarPor: (e) => quem(e)?.nome ?? null,
    },
    {
      chave: 'equipamento',
      label: 'Equipamento',
      /* Descrição, a quantidade quando passa de um, e o nº de série — que é
         justamente o que se digita para achar UM item específico. */
      texto: (e) =>
        `${e.descricao}${e.quantidade > 1 ? ` × ${e.quantidade}` : ''}${
          e.numero_serie ? ` Nº ${e.numero_serie}` : ''
        }`,
      ordenarPor: (e) => e.descricao,
    },
    {
      chave: 'valor',
      label: 'Valor unit.',
      /* `formatarBRL` já escreve '—' no nulo, e `grandezaDoTexto` lê o travessão
         como ausência — o item sem valor vai para o fim nas duas direções. */
      texto: (e) => formatarBRL(e.valor),
    },
    {
      chave: 'entrega',
      label: 'Entrega',
      texto: (e) => {
        if (e.entregue_em == null) return 'Não registrado na entrada'
        const estado = e.estado_entrega != null ? ` ${ESTADO_LABEL[e.estado_entrega as EstadoEquipamento]}` : ''
        return `${formatarData(e.entregue_em)}${estado}`
      },
      /* A data crua, em ISO, e não o texto: "Não registrado na entrada" não é
         data nenhuma, e `null` manda a linha para o fim — que é onde ela
         responde "esta não tem entrega registrada". */
      ordenarPor: (e) => e.entregue_em,
    },
    {
      chave: 'termo',
      label: 'Termo',
      /* A célula é um BOTÃO ("Baixar") ou um travessão. O texto é o que ela
         escreve, e procurar por "baixar" separa quem tem termo de quem não tem
         — que é a pergunta real da coluna. */
      texto: (e) => (e.termo_path ? 'Baixar' : VAZIO),
      /* Mas NÃO ordena: ordenar uma coluna de botão pela palavra do botão
         embaralha a lista sem responder nada. Ver `CabecalhoOrdenavel`. */
      semOrdem: true,
    },
    {
      chave: 'situacao',
      label: 'Situação',
      texto: (e) => {
        const base = STATUS_LABEL[e.status as StatusEquipamento] ?? e.status
        if (e.status !== 'devolvido') return base
        const estado = e.estado_devolucao != null ? ` · ${ESTADO_LABEL[e.estado_devolucao as EstadoEquipamento]}` : ''
        return `${base} em ${formatarData(e.devolvido_em)}${estado}`
      },
      /* Só o status: com a data da devolução colada, a ordem passaria a ser por
         data dentro de "devolvido" e por nada dentro dos outros dois. */
      ordenarPor: (e) => STATUS_LABEL[e.status as StatusEquipamento] ?? e.status,
    },
  ]
}
