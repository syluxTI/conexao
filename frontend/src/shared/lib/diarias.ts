/**
 * Diárias e reembolsos — as listas e a tabela de valores do §7 e do §8.
 *
 * A tabela existe TAMBÉM no backend
 * (`backend/src/modules/solicitacoes/solicitacoes.service.ts` e a cópia Deno),
 * pelo mesmo arranjo do catálogo de prêmios e de `descontoDeFaltas`: o valor
 * gravado sai do servidor, e a versão testável mora aqui.
 *
 * Aqui a duplicação incomoda mais do que nos prêmios, porque são nove números
 * em vez de quatro. Em compensação é ela que permite o teste que confere a
 * tabela inteira — e uma diária paga errada é dinheiro saindo errado.
 */

/**
 * As quatro categorias da tabela — Operação é o colaborador comum; o líder
 * tem coluna própria, com valores maiores.
 *
 * NÃO são setores, e por isso `categoriaDoSetor` existe: a categoria deixou de
 * ser um `<select>` na aba de Diárias e passou a sair do setor de QUEM RECEBE.
 * `profiles.setor` é texto livre desde sempre, então o mapa normaliza acento e
 * caixa, tem um padrão explícito, e o formulário MOSTRA o que derivou antes do
 * envio — o engano que se vê é o que não vira dinheiro errado.
 *
 * A chave `lideranca` fica (o rótulo é que acompanha a coluna "Líderes" da
 * tabela oficial): trocá-la deixaria órfãs as diárias já gravadas no histórico.
 */
export const CATEGORIAS_DIARIA = [
  { chave: 'operacao', label: 'Operação' },
  { chave: 'lideranca', label: 'Líderes' },
  { chave: 'producao', label: 'Produção' },
  { chave: 'limpeza', label: 'Limpeza' },
] as const

export type CategoriaDiaria = (typeof CATEGORIAS_DIARIA)[number]['chave']

/** As três linhas da tabela — o quanto a diária se afasta do espaço interno. */
export const CONTEXTOS_DIARIA = [
  { chave: 'interno_dia_util', label: 'Brasília — espaço interno, dia útil' },
  { chave: 'externo_ou_fds', label: 'Brasília — fora do espaço ou fim de semana' },
  { chave: 'viagem', label: 'Fora de Brasília (viagem)' },
] as const

export type ContextoDiaria = (typeof CONTEXTOS_DIARIA)[number]['chave']

/**
 * A TABELA DE VALORES, contexto × categoria — transcrita da tabela oficial.
 *
 * Onze valores: viagem não tem coluna para a limpeza (N/A na tabela), e o par
 * ausente devolve `null` em `valorDaDiaria` — nunca zero, que passaria por
 * diária válida de graça, nem um valor emprestado de outra coluna.
 */
const TABELA: Record<ContextoDiaria, Partial<Record<CategoriaDiaria, number>>> = {
  interno_dia_util: { operacao: 125, lideranca: 150, producao: 250, limpeza: 100 },
  externo_ou_fds: { operacao: 250, lideranca: 300, producao: 500, limpeza: 200 },
  viagem: { operacao: 450, lideranca: 600, producao: 900 },
}

/**
 * SÁBADO E DOMINGO NÃO SÃO DIA ÚTIL — o contexto que a data impõe.
 *
 * A tabela sempre teve a linha "fora do espaço OU FIM DE SEMANA", mas quem
 * lançava escolhia a linha num `<select>` e a data do fato nunca era
 * consultada. Uma diária de domingo marcada como "dia útil" pagava R$ 125 em
 * vez de R$ 250, e o servidor aceitava — o valor saía do par (categoria,
 * contexto), e o contexto vinha do navegador. É regra de calendário, não de
 * quem preenche o formulário.
 *
 * Sobe `interno_dia_util` para `externo_ou_fds` no fim de semana, e SÓ isso:
 * `viagem` paga mais (600 contra 300 na liderança), então rebaixá-la tiraria
 * dinheiro de quem viajou no sábado. A regra é piso, não teto.
 *
 * O dia da semana sai de `Date.UTC`, e não de `new Date('AAAA-MM-DD').getDay()`:
 * a string é interpretada como meia-noite UTC, e em fuso negativo o `getDay()`
 * local devolve o dia ANTERIOR — um sábado vira sexta em Brasília e a diária
 * volta a pagar 125. É o mesmo cuidado que `diasNaCompetencia` já toma.
 */
export function contextoEfetivo(contexto: string, dataOcorrencia: string): string {
  if (contexto !== 'interno_dia_util') return contexto
  const [ano, mes, dia] = (dataOcorrencia ?? '').slice(0, 10).split('-').map(Number)
  if (!Number.isFinite(ano) || !Number.isFinite(mes) || !Number.isFinite(dia)) return contexto
  const semana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()
  return semana === 0 || semana === 6 ? 'externo_ou_fds' : contexto
}

/**
 * O valor autorizado para o par (categoria, contexto) NA DATA, ou `null` se o
 * par não existe na tabela.
 *
 * A data é obrigatória de propósito: era possível precificar uma diária sem
 * olhar o calendário, e foi assim que domingo passou a pagar dia útil. Com ela
 * na assinatura, esquecer a regra vira erro de compilação, não dinheiro errado.
 *
 * Assinatura em `string` e não nos tipos estreitos, também de propósito: quem
 * chama vem de um `<select>` ou de uma linha do banco, e os dois podem trazer
 * valor fora do catálogo — de um dado antigo, de uma edição no console. Exigir
 * o tipo aqui empurraria o cast para a borda, que é onde ele erra.
 */
export function valorDaDiaria(
  categoria: string,
  contexto: string,
  dataOcorrencia: string,
  meia = false,
): number | null {
  const linha = TABELA[contextoEfetivo(contexto, dataOcorrencia) as ContextoDiaria]
  if (linha == null) return null
  const cheio = linha[categoria as CategoriaDiaria]
  if (cheio == null) return null
  return meia ? metadeDaDiaria(cheio) : cheio
}

export function metadeDaDiaria(valor: number): number {
  return Math.round(valor * 50) / 100
}

/**
 * O SETOR DE QUEM RECEBE → A COLUNA DA TABELA.
 *
 * Quem lança a diária escolhe a pessoa, e a categoria vem do setor dela. O
 * `<select>` "Categoria · do trabalho, não do setor" saiu da tela: a distinção
 * não cabia num rótulo, e a conta já é feita por pessoa — o setor está no
 * cadastro dela, não na memória de quem preenche.
 *
 * `profiles.setor` é TEXTO LIVRE (não há enum, não há check): 'Produção',
 * 'producao' e ' PRODUÇÃO ' são o mesmo setor para quem digitou. A chave
 * normaliza acento, caixa e espaço — o mesmo cuidado que `chaveDoSetor` já
 * toma nas squads da Cultura.
 *
 * O PADRÃO É `operacao`, e de propósito: é o colaborador comum, é a maioria do
 * cadastro, e é a coluna MAIS BARATA da tabela. Setor novo que ninguém mapeou
 * aqui paga por baixo — o que se corrige por fora; pagar por cima já saiu da
 * conta. Para incluir um setor, acrescente-o ao mapa.
 */
const CATEGORIA_POR_SETOR: Record<string, CategoriaDiaria> = {
  limpeza: 'limpeza',
  'servicos gerais': 'limpeza',
  producao: 'producao',
  audiovisual: 'producao',
  'c-level': 'lideranca',
  clevel: 'lideranca',
  diretoria: 'lideranca',
}

/** 'Produção', 'producao' e ' PRODUÇÃO ' são o mesmo setor. */
function chaveDoSetor(setor: string | null | undefined): string {
  return (setor ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLocaleLowerCase('pt-BR')
}

export function categoriaDoSetor(setor: string | null | undefined): CategoriaDiaria {
  return CATEGORIA_POR_SETOR[chaveDoSetor(setor)] ?? 'operacao'
}

/** Uma opção de lista curta: a chave que vai ao banco e o nome que a tela mostra. */
export interface Opcao {
  chave: string
  label: string
}

/** Os motivos de diária do §8. */
export const MOTIVOS_DIARIA: readonly Opcao[] = [
  { chave: 'turbo', label: 'Turbo' },
  { chave: 'focus', label: 'Focus' },
  // A chave mantém o LL antigo: é o que está gravado nas diárias existentes.
  { chave: 'sallus', label: 'Salus' },
  { chave: 'fechamento', label: 'Fechamento' },
  { chave: 'jantar', label: 'Jantar' },
  { chave: 'experience', label: 'Experience' },
  { chave: 'match', label: 'Match' },
  { chave: 'iron', label: 'Iron' },
  { chave: 'outros', label: 'Outros' },
]

/** Os motivos de reembolso do §7. */
export const MOTIVOS_REEMBOLSO: readonly Opcao[] = [
  { chave: 'uber', label: 'Uber' },
  { chave: 'estacionamento', label: 'Estacionamento' },
  { chave: 'papelaria', label: 'Papelaria' },
  { chave: 'demais', label: 'Demais' },
]

/**
 * O motivo escolhido obriga a observação?
 *
 * Só "Outros". Os motivos nomeados já dizem o que são — obrigar texto neles
 * produziria o campo preenchido com "-", que é ruído com aparência de dado.
 *
 * Vale para diária e para reembolso: no reembolso a observação é sempre
 * exigida (o §7 pede que o líder descreva como o valor foi usado), então lá
 * esta função não decide nada — está aqui para a diária.
 */
export function exigeObservacao(motivo: string): boolean {
  return motivo === 'outros'
}

/**
 * O nome de exibição de uma chave, em qualquer das listas acima.
 *
 * Chave desconhecida devolve a própria chave: sumir da tela é pior do que
 * aparecer feio, e é o único aviso de que a lista mudou sem migração.
 */
export function rotuloDoMotivo(lista: readonly Opcao[], chave: string): string {
  return lista.find((o) => o.chave === chave)?.label ?? chave
}

/** O rótulo da categoria/contexto, para as tabelas de histórico. */
export function rotuloDaCategoria(chave: string): string {
  return CATEGORIAS_DIARIA.find((c) => c.chave === chave)?.label ?? chave
}

export function rotuloDoContexto(chave: string): string {
  return CONTEXTOS_DIARIA.find((c) => c.chave === chave)?.label ?? chave
}

export const EVENTOS_DENTRO_DA_BRL: readonly string[] = ['turbo', 'focus', 'sallus', 'fechamento', 'match']

export const EVENTOS_DENTRO_E_FORA: readonly string[] = ['iron']

export function ehEventoDentroDaBrl(motivo: string): boolean {
  return EVENTOS_DENTRO_DA_BRL.includes(motivo)
}

export function ehEventoDentroEFora(motivo: string): boolean {
  return EVENTOS_DENTRO_E_FORA.includes(motivo)
}

export function ehEvento(motivo: string): boolean {
  return ehEventoDentroDaBrl(motivo) || ehEventoDentroEFora(motivo)
}

export const LOCAIS_DIARIA = [
  { chave: 'dentro', label: 'Dentro da BRL', contexto: 'interno_dia_util', descricao: 'espaço interno' },
  { chave: 'fora', label: 'Fora da BRL', contexto: 'externo_ou_fds', descricao: 'fora do espaço' },
] as const

export type LocalDiaria = (typeof LOCAIS_DIARIA)[number]['chave']

export function contextoDoLocal(local: string): ContextoDiaria {
  return LOCAIS_DIARIA.find((l) => l.chave === local)?.contexto ?? 'interno_dia_util'
}

export function contextoDaDiaria(motivo: string, local: string): ContextoDiaria {
  return ehEventoDentroDaBrl(motivo) ? 'interno_dia_util' : contextoDoLocal(local)
}

export function opcoesDeMotivoDaDiaria(): readonly { valor: string; label: string }[] {
  return MOTIVOS_DIARIA.map((m) => ({
    valor: m.chave,
    label: ehEventoDentroDaBrl(m.chave)
      ? `${m.label} · evento dentro da BRL`
      : ehEventoDentroEFora(m.chave)
        ? `${m.label} · evento dentro e fora da BRL`
        : m.label,
  }))
}

function diaUtc(iso: string): number | null {
  const [ano, mes, dia] = (iso ?? '').slice(0, 10).split('-').map(Number)
  if (!Number.isFinite(ano) || !Number.isFinite(mes) || !Number.isFinite(dia)) return null
  return Date.UTC(ano, mes - 1, dia)
}

function isoDoUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

const UM_DIA = 86_400_000

export function diasDoPeriodo(inicio: string, fim: string): string[] {
  const a = diaUtc(inicio)
  const b = diaUtc(fim === '' ? inicio : fim)
  if (a == null || b == null) return []
  const [de, ate] = a <= b ? [a, b] : [b, a]
  const dias: string[] = []
  for (let ms = de; ms <= ate; ms += UM_DIA) dias.push(isoDoUtc(ms))
  return dias
}

export interface DiaPrecificado {
  data: string
  valor: number | null
}

export interface ValorDoPeriodo {
  dias: DiaPrecificado[]
  total: number | null
}

export function valorDoPeriodo(
  categoria: string,
  contexto: string,
  inicio: string,
  fim: string,
  meia = false,
): ValorDoPeriodo {
  const dias = diasDoPeriodo(inicio, fim).map((data) => ({
    data,
    valor: valorDaDiaria(categoria, contexto, data, meia),
  }))
  const semValor = dias.some((d) => d.valor == null)
  return {
    dias,
    total: dias.length === 0 || semValor ? null : dias.reduce((soma, d) => soma + (d.valor ?? 0), 0),
  }
}
