/**
 * O RELATÓRIO DE PRESTADORES ATIVOS, em .xlsx.
 *
 * Tudo aqui é PURO: recebe as listas que a tela já carregou e devolve a grade de
 * células. Quem escreve o arquivo é o `ModalRelatorio`, com `write-excel-file`.
 * A separação não é estética — é o que permite testar o que a planilha leva sem
 * gerar um binário e abri-lo. O espelho de ponto (`ponto/pages/PontoPage.tsx`)
 * monta as células dentro do componente, e por isso não tem teste nenhum.
 *
 * ⚠️ O ARQUIVO SAI DO PORTAL. Depois de baixado ele vira anexo de e-mail e cópia
 * em pen drive, fora de qualquer RLS. Por isso TODO bloco além da identificação
 * nasce DESMARCADO no pop-up: quem quer a planilha de pagamento pede por ela;
 * quem só quer a lista de quem trabalha aqui não leva o salário da empresa junto
 * sem perceber. Vale em dobro para o bloco de SAÚDE — restrição alimentar,
 * recomendação médica e medicação são o dado mais sensível da ficha inteira.
 *
 * A ficha inteira é alcançável ("Cadastro completo" marca todos os blocos de uma
 * vez), mas sempre por um clique deliberado, nunca por padrão.
 */

import {
  PIX_MASCARA,
  PIX_TIPO_LABEL,
  filtrarPrestadores,
  mesesEntre,
} from './lib'
import type { Ficha, Prestador } from './lib'
import { FUNCAO_LABEL, ROLE_LABEL } from '../../shared/lib/roles'
import type { Funcao, Role } from '../../shared/lib/roles'
import { formatarSeCompleto } from '../../shared/lib/mascaras'

/* ──────────────────────────────── O recorte ──────────────────────────────── */

export interface FiltroRelatorio {
  /** Texto livre, comparado com a mesma canonização do filtro da tela. */
  setor: string
  cargo: string
  papel: Role | ''
  /** `'nenhuma'` seleciona quem NÃO tem função — é uma pergunta legítima. */
  funcao: Funcao | 'nenhuma' | ''
  /** Mora em `fichas`, não em `profiles`: o único filtro que cruza tabelas. */
  tipoContrato: 'pj' | 'clt' | ''
  gestorId: string
}

export const FILTRO_RELATORIO_VAZIO: FiltroRelatorio = {
  setor: '',
  cargo: '',
  papel: '',
  funcao: '',
  tipoContrato: '',
  gestorId: '',
}

/**
 * Quem entra na planilha. Campo em branco não restringe nada.
 *
 * Setor e cargo delegam ao `filtrarPrestadores` do `lib.ts` para herdar a
 * canonização de texto livre — ' comercial ' e 'Comercial' são o mesmo setor, e
 * duas regras diferentes para a mesma pergunta acabariam divergindo.
 *
 * QUEM NÃO TEM FICHA sai do recorte por tipo de contrato e continua na lista sem
 * recorte. Não dá para afirmar que um cadastro pela metade é PJ; e escondê-lo
 * também do relatório completo seria sonegá-lo justamente a quem o conserta.
 */
export function prestadoresDoRelatorio(
  ativos: Prestador[],
  fichas: Record<string, Ficha>,
  filtro: FiltroRelatorio,
): Prestador[] {
  return filtrarPrestadores(ativos, { setor: filtro.setor, cargo: filtro.cargo }).filter((p) => {
    if (filtro.papel !== '' && p.papel !== filtro.papel) return false
    if (filtro.funcao === 'nenhuma' && p.funcao_especifica != null) return false
    if (filtro.funcao !== '' && filtro.funcao !== 'nenhuma' && p.funcao_especifica !== filtro.funcao) {
      return false
    }
    if (filtro.tipoContrato !== '' && fichas[p.id]?.tipo_contrato !== filtro.tipoContrato) return false
    if (filtro.gestorId !== '' && p.gestor_id !== filtro.gestorId) return false
    return true
  })
}

/* ──────────────────────────────── As células ─────────────────────────────── */

/**
 * Uma célula do .xlsx, no formato que o `write-excel-file` espera. `null` é
 * célula vazia de verdade — e é por isso que nada aqui devolve o travessão que
 * `formatarData` e `formatarBRL` usam na tela: numa coluna de número, '—' é
 * texto e quebra a soma.
 */
export type CelulaRelatorio =
  | {
      value: string | number
      type: StringConstructor | NumberConstructor
      format?: string
      fontWeight?: 'bold'
      backgroundColor?: string
    }
  | null

/** Célula de texto, ou vazia se não houver nada. */
function texto(valor: string | null | undefined): CelulaRelatorio {
  const v = (valor ?? '').trim()
  return v === '' ? null : { value: v, type: String }
}

/** Célula numérica, ou vazia. `format` é o do Excel, não o do pt-BR. */
function numero(valor: number | null | undefined, format?: string): CelulaRelatorio {
  if (valor == null) return null
  const n = Number(valor)
  return Number.isFinite(n) ? { value: n, type: Number, format } : null
}

/**
 * Célula de campo mascarado. Passa pelo `formatarSeCompleto`, que devolve o
 * valor CRU quando ele não cabe na máscara — a regra do `cabeNaMascara`: ficha
 * antiga com 'a combinar' num telefone sai 'a combinar', e não em branco.
 *
 * Sempre `String`, nunca `Number`: CPF e agência são gravados só-dígitos, e o
 * Excel transformaria '01234567890' em 1,23457E+10 e '0001' no número mil.
 */
function mascarado(mascara: Parameters<typeof formatarSeCompleto>[0], valor: string | null | undefined) {
  return texto(formatarSeCompleto(mascara, valor))
}

/**
 * 'AAAA-MM-DD' → 'dd/mm/aaaa', como TEXTO e não como célula de data.
 *
 * Montar um `Date` a partir de 'AAAA-MM-DD' reintroduz o fuso que o
 * `formatarData` do lib.ts existe para evitar: o dia 1º vira dia 30 do mês
 * anterior em fuso negativo. Admissão e nascimento usam a mesma regra — uma
 * cópia só, senão as duas colunas divergem no dia em que alguém corrigir uma.
 */
function dataBr(iso: string | null | undefined): CelulaRelatorio {
  if (iso == null || iso === '') return null
  const [y, m, d] = iso.slice(0, 10).split('-')
  if (y == null || m == null || d == null) return null
  return { value: `${d}/${m}/${y}`, type: String }
}

interface ContextoCelula {
  prestador: Prestador
  ficha: Ficha | undefined
  gestor: Prestador | undefined
  hoje: string
}

interface ColunaRelatorio {
  header: string
  largura: number
  celula: (ctx: ContextoCelula) => CelulaRelatorio
}

export type BlocoRelatorio =
  | 'identificacao'
  | 'pessoais'
  | 'contato'
  | 'endereco'
  | 'contrato'
  | 'bancario'
  | 'saude'
  | 'uniforme'
  | 'cultura'

export interface BlocoDef {
  id: BlocoRelatorio
  label: string
  /** O que o RH lê no pop-up antes de marcar. Nomeia os campos sensíveis. */
  resumo: string
  /** Entra sempre; uma planilha sem nome não é relatório de ninguém. */
  fixo?: boolean
  colunas: ColunaRelatorio[]
}

export const BLOCOS_RELATORIO: BlocoDef[] = [
  {
    id: 'identificacao',
    label: 'Identificação',
    resumo: 'nome, cargo, setor, perfil, gestor e admissão',
    fixo: true,
    colunas: [
      { header: 'Nome', largura: 26, celula: ({ prestador }) => texto(prestador.nome) },
      { header: 'Cargo', largura: 22, celula: ({ prestador }) => texto(prestador.cargo) },
      // "Setor / Equipe" no cabeçalho porque as duas palavras nomeiam a mesma
      // coluna nesta casa: a `squads` (0014) tem uma squad por `profiles.setor`.
      { header: 'Setor / Equipe', largura: 20, celula: ({ prestador }) => texto(prestador.setor) },
      {
        header: 'Perfil de acesso',
        largura: 16,
        // O rótulo da tela, não a chave do banco: 'cfo' obrigaria quem recebe a
        // planilha a conhecer o vocabulário interno para ler "C-Level".
        celula: ({ prestador }) => texto(prestador.papel == null ? null : ROLE_LABEL[prestador.papel]),
      },
      {
        header: 'Função específica',
        largura: 17,
        celula: ({ prestador }) =>
          texto(prestador.funcao_especifica == null ? null : FUNCAO_LABEL[prestador.funcao_especifica]),
      },
      { header: 'Gestor', largura: 24, celula: ({ gestor }) => texto(gestor?.nome) },
      { header: 'Admissão', largura: 12, celula: ({ prestador }) => dataBr(prestador.data_contrato) },
      {
        header: 'Meses de casa',
        largura: 14,
        // Número, e não "18 meses de casa" como na tela: em texto o Excel ordena
        // "9 meses" depois de "10 meses", e não dá para filtrar "acima de 12".
        celula: ({ prestador, hoje }) =>
          prestador.data_contrato == null
            ? null
            : numero(mesesEntre(prestador.data_contrato, hoje)),
      },
    ],
  },
  {
    id: 'pessoais',
    label: 'Dados pessoais',
    resumo: 'nascimento, gênero, RG e família',
    colunas: [
      { header: 'Nascimento', largura: 12, celula: ({ ficha }) => dataBr(ficha?.nascimento) },
      { header: 'Gênero', largura: 14, celula: ({ ficha }) => texto(ficha?.genero) },
      // SEM máscara, e não por esquecimento: `formatarSeCompleto('rg', …)`
      // devolve o bruto de propósito, porque o formato do RG varia por estado —
      // o paulista termina em 'X', e há ficha com o órgão expedidor junto.
      // Reformatar aqui inventaria um padrão que o documento não tem.
      { header: 'RG', largura: 16, celula: ({ ficha }) => texto(ficha?.rg) },
      // Texto livre e longo ("sim, 2 filhos (menina 8, menino 5)").
      { header: 'Família', largura: 34, celula: ({ ficha }) => texto(ficha?.familia) },
    ],
  },
  {
    id: 'contato',
    label: 'Contato',
    resumo: 'e-mail pessoal, celular, telefone e cidade',
    colunas: [
      { header: 'E-mail pessoal', largura: 28, celula: ({ ficha }) => texto(ficha?.email_pessoal) },
      { header: 'Celular', largura: 16, celula: ({ ficha }) => mascarado('telefone', ficha?.celular) },
      { header: 'Telefone fixo', largura: 16, celula: ({ ficha }) => mascarado('telefone', ficha?.fixo) },
      { header: 'Emergência', largura: 22, celula: ({ ficha }) => texto(ficha?.emergencia) },
      { header: 'Cidade', largura: 18, celula: ({ ficha }) => texto(ficha?.cidade) },
    ],
  },
  {
    id: 'endereco',
    label: 'Endereço',
    resumo: 'logradouro, bairro, cidade, UF e CEP',
    colunas: [
      { header: 'Endereço', largura: 34, celula: ({ ficha }) => texto(ficha?.endereco) },
      { header: 'Bairro', largura: 20, celula: ({ ficha }) => texto(ficha?.bairro) },
      // Também declarada em Contato: cada bloco precisa fazer sentido sozinho,
      // e `colunasDoRelatorio` tira a repetição quando os dois vão juntos.
      { header: 'Cidade', largura: 18, celula: ({ ficha }) => texto(ficha?.cidade) },
      { header: 'UF', largura: 6, celula: ({ ficha }) => texto(ficha?.estado) },
      { header: 'CEP', largura: 12, celula: ({ ficha }) => mascarado('cep', ficha?.cep) },
    ],
  },
  {
    id: 'contrato',
    label: 'Contrato',
    resumo: 'tipo PJ/CLT, CPF, CNPJ e valor mensal',
    colunas: [
      {
        header: 'Tipo de contrato',
        largura: 16,
        celula: ({ ficha }) => texto(ficha?.tipo_contrato == null ? null : ficha.tipo_contrato.toUpperCase()),
      },
      { header: 'CPF', largura: 16, celula: ({ ficha }) => mascarado('cpf', ficha?.cpf) },
      { header: 'CNPJ', largura: 20, celula: ({ ficha }) => mascarado('cnpj', ficha?.cnpj) },
      {
        header: 'Valor mensal',
        largura: 14,
        // NÚMERO, não `formatarBRL`. Somar a coluna é a razão de a planilha
        // existir; como texto (e o `formatarBRL` ainda devolve espaço
        // não-quebrável) o Excel não soma nada.
        celula: ({ ficha }) => numero(ficha?.valor_mensal, '#,##0.00'),
      },
    ],
  },
  {
    id: 'bancario',
    label: 'Dados bancários',
    resumo: 'banco, agência, conta e chave Pix',
    colunas: [
      // O valor gravado em `banco` já é o rótulo canônico ('341 - Itaú
      // Unibanco'), então não há de-para a fazer aqui.
      { header: 'Banco', largura: 26, celula: ({ ficha }) => texto(ficha?.banco) },
      { header: 'Agência', largura: 12, celula: ({ ficha }) => texto(ficha?.agencia) },
      { header: 'Conta', largura: 14, celula: ({ ficha }) => texto(ficha?.conta) },
      {
        header: 'Tipo de chave Pix',
        largura: 17,
        celula: ({ ficha }) => texto(ficha?.pix_tipo == null ? null : PIX_TIPO_LABEL[ficha.pix_tipo]),
      },
      {
        header: 'Chave Pix',
        largura: 28,
        // Máscara pelo TIPO da chave, como a ficha faz. `pix_tipo` nulo é chave
        // legada em texto livre: sai como está.
        celula: ({ ficha }) => {
          const mascara = ficha?.pix_tipo == null ? undefined : PIX_MASCARA[ficha.pix_tipo]
          return mascara == null ? texto(ficha?.pix) : mascarado(mascara, ficha?.pix)
        },
      },
    ],
  },
  {
    /*
     * O DADO MAIS SENSÍVEL DA FICHA — mais que o salário. Bloco próprio, e não
     * dentro de "Dados pessoais", justamente para que marcá-lo seja uma decisão
     * e não um efeito colateral de querer a data de nascimento de todo mundo.
     */
    id: 'saude',
    label: 'Saúde',
    resumo: 'restrição alimentar, recomendação médica e medicação',
    colunas: [
      { header: 'Restrição alimentar', largura: 26, celula: ({ ficha }) => texto(ficha?.restricao_alimentar) },
      { header: 'Recomendação médica', largura: 26, celula: ({ ficha }) => texto(ficha?.recomendacao_medica) },
      { header: 'Medicação', largura: 24, celula: ({ ficha }) => texto(ficha?.medicacao) },
    ],
  },
  {
    id: 'uniforme',
    label: 'Uniforme',
    resumo: 'tamanho de calça, número do calçado e tamanho de blusa',
    colunas: [
      // TEXTO, e não número: a ficha antiga guarda 'M' num tamanho de calça, e
      // `cabeNaMascara` manda preservar o que não cabe no formato de hoje.
      { header: 'Tam. calça', largura: 12, celula: ({ ficha }) => texto(ficha?.tam_calca) },
      { header: 'Nº calçado', largura: 12, celula: ({ ficha }) => texto(ficha?.num_calcado) },
      { header: 'Tam. blusa', largura: 12, celula: ({ ficha }) => texto(ficha?.tam_blusa) },
    ],
  },
  {
    id: 'cultura',
    label: 'Cultura & fit',
    resumo: 'hobbys, o que é indispensável e o que não se admite no trabalho',
    colunas: [
      { header: 'Hobbys', largura: 32, celula: ({ ficha }) => texto(ficha?.hobbys) },
      { header: 'Indispensável no trabalho', largura: 34, celula: ({ ficha }) => texto(ficha?.indispensavel) },
      { header: 'Não admite no trabalho', largura: 34, celula: ({ ficha }) => texto(ficha?.nao_admite) },
    ],
  },
]

/** As colunas dos blocos pedidos, na ordem dos blocos. A identificação entra sempre. */
export function colunasDoRelatorio(blocos: BlocoRelatorio[]): ColunaRelatorio[] {
  const escolhidas = BLOCOS_RELATORIO.filter((b) => b.fixo === true || blocos.includes(b.id)).flatMap(
    (b) => b.colunas,
  )
  /*
   * SEM CABEÇALHO REPETIDO. "Cidade" é declarada em Contato e em Endereço, para
   * que cada bloco faça sentido sozinho — quem marca só Endereço não fica sem a
   * cidade, e quem marca só Contato também não. Marcando os dois, ela sai uma
   * vez só: duas colunas idênticas quebram tabela dinâmica e `PROCV`.
   *
   * Vence a primeira, que é a do bloco que vem antes na lista.
   */
  const vistas = new Set<string>()
  return escolhidas.filter((c) => (vistas.has(c.header) ? false : (vistas.add(c.header), true)))
}

/**
 * A grade inteira: linha 0 é o cabeçalho, uma linha por prestador.
 *
 * O cabeçalho fica na linha 1 da planilha, sem título nem data acima dele —
 * assim o "Congelar painéis", o autofiltro e a tabela dinâmica do Excel
 * funcionam sem ninguém precisar apagar linha. O recorte aplicado vai no NOME
 * DO ARQUIVO, que é onde ele sobrevive ao encaminhamento por e-mail.
 */
export function planilhaDoRelatorio({
  lista,
  fichas,
  porId,
  blocos,
  hoje,
}: {
  lista: Prestador[]
  fichas: Record<string, Ficha>
  porId: Record<string, Prestador>
  blocos: BlocoRelatorio[]
  hoje: string
}): { linhas: CelulaRelatorio[][]; larguras: { width: number }[] } {
  const colunas = colunasDoRelatorio(blocos)

  const cabecalho: CelulaRelatorio[] = colunas.map((c) => ({
    value: c.header,
    type: String,
    fontWeight: 'bold',
    backgroundColor: '#EEF2F8',
  }))

  const linhas = lista.map((prestador) => {
    const ctx: ContextoCelula = {
      prestador,
      ficha: fichas[prestador.id],
      gestor: prestador.gestor_id == null ? undefined : porId[prestador.gestor_id],
      hoje,
    }
    return colunas.map((c) => c.celula(ctx))
  })

  return { linhas: [cabecalho, ...linhas], larguras: colunas.map((c) => ({ width: c.largura })) }
}

/* ─────────────────────────────── O arquivo ──────────────────────────────── */

/** 'Sucesso do Cliente' → 'sucesso-do-cliente'. */
function fatiaDeNome(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * O nome do arquivo carrega a DATA e o RECORTE.
 *
 * A data porque dois relatórios do mesmo mês, na mesma pasta de Downloads, são
 * indistinguíveis sem ela. O recorte porque a planilha só do Comercial, aberta
 * por quem não a gerou, é idêntica à da empresa inteira — e alguém vai concluir
 * que a empresa tem 12 pessoas.
 *
 * Com mais de um filtro o nome vira só 'filtrado': encadear seis pedaços daria
 * um nome ilegível, e o Windows ainda tem limite de caminho.
 */
export function nomeDoArquivo(filtro: FiltroRelatorio, hoje: string): string {
  const ativos = Object.values(filtro).filter((v) => v !== '')
  const legivel = filtro.setor !== '' ? filtro.setor : filtro.cargo !== '' ? filtro.cargo : ''
  const meio =
    ativos.length === 0 ? '' : ativos.length === 1 && legivel !== '' ? `_${fatiaDeNome(legivel)}` : '_filtrado'
  return `prestadores_ativos${meio}_${hoje}.xlsx`
}
