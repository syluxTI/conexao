/**
 * Mural do mês — aniversariantes e boas-vindas. 100% PURO e testável.
 *
 * O dado vem da função `mural_do_mes()` (0068), que já resolve a privacidade:
 * devolve nome, cargo, dia e mês, e nunca o ano de nascimento. Aqui só se
 * organiza o que ela devolveu.
 *
 * NÃO HÁ ROTINA DE VIRADA DE MÊS, e não é esquecimento. O mural é derivado da
 * data de nascimento e da data de contrato, que já existem na ficha e no
 * perfil: no dia 1º a pergunta muda e a resposta vem diferente sozinha. Uma
 * tabela de "criativos do mês" precisaria de um job para encher e outro para
 * esvaziar, e de alguém para consertar o mês em que o job não rodou.
 */

import { nomeCurto } from '../../shared/lib/nomes'

/** Uma linha como `mural_do_mes()` devolve. */
export interface LinhaDoMural {
  tipo: 'aniversario' | 'boas_vindas'
  user_id: string
  nome: string | null
  cargo: string | null
  dia: number
  mes: number
  tem_foto: boolean
}

/** Uma pessoa no mural, já pronta para virar card. */
export interface PessoaDoMural {
  id: string
  nome: string
  cargo: string | null
  dia: number
  temFoto: boolean
}

export interface Mural {
  aniversariantes: PessoaDoMural[]
  boasVindas: PessoaDoMural[]
}

/**
 * Ordena por DIA, e o nome só desempata.
 *
 * É a ordem em que as datas vão acontecer, que é o que se quer ler num mural
 * ("quem é o próximo?"). Ordenar por nome espalharia o dia 2 e o dia 29 no meio
 * da lista e obrigaria a varrer tudo para achar hoje.
 */
function porDia(a: PessoaDoMural, b: PessoaDoMural): number {
  return a.dia - b.dia || a.nome.localeCompare(b.nome, 'pt-BR')
}

/**
 * '—' no lugar do nome nulo, e não a linha inteira descartada: `profiles.nome`
 * é anulável, e sumir com a pessoa do mural por causa de um cadastro incompleto
 * seria pior do que mostrá-la sem nome — alguém repara e conserta a ficha.
 */
function pessoa(l: LinhaDoMural): PessoaDoMural {
  return {
    id: l.user_id,
    nome: nomeCurto(l.nome) || '—',
    cargo: l.cargo,
    dia: l.dia,
    temFoto: l.tem_foto,
  }
}

/** Separa as linhas nas duas listas do mural, cada uma em ordem de dia. */
export function organizarMural(linhas: LinhaDoMural[]): Mural {
  const aniversariantes: PessoaDoMural[] = []
  const boasVindas: PessoaDoMural[] = []

  for (const l of linhas) {
    // A MESMA PESSOA PODE ESTAR NAS DUAS LISTAS, e é o certo: quem entrou dia 3
    // e faz aniversário dia 20 do mesmo mês é novidade e é aniversariante. Isso
    // não depende deste laço — quem decide é a 0068, que devolve DUAS LINHAS
    // para essa pessoa, uma de cada `tipo`. Aqui basta não deduplicar por id.
    if (l.tipo === 'aniversario') aniversariantes.push(pessoa(l))
    else if (l.tipo === 'boas_vindas') boasVindas.push(pessoa(l))
  }

  return {
    aniversariantes: aniversariantes.sort(porDia),
    boasVindas: boasVindas.sort(porDia),
  }
}

/** O mural tem alguma coisa para mostrar? Mês sem nenhum dos dois não vira bloco vazio. */
export function muralVazio(m: Mural): boolean {
  return m.aniversariantes.length === 0 && m.boasVindas.length === 0
}

/** Iniciais para o lugar da foto: 'Ana Maria Souza' → 'AS'. */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  const primeira = partes[0][0] ?? ''
  const ultima = partes.length > 1 ? (partes[partes.length - 1][0] ?? '') : ''
  return (primeira + ultima).toUpperCase()
}
