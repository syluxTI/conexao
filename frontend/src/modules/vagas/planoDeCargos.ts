/**
 * O PLANO DE CARGOS 2026, transcrito do portal antigo.
 *
 * Cada cargo carrega quatro coisas que a Requisição de Pessoal usa: a ÁREA com
 * o centro de custo (que preenche o campo "Área / Centro de custo"), a FAIXA
 * salarial (que preenche "Faixa salarial" e define o teto da exceção) e o
 * PERFIL DISC sugerido (que pré-marca o bloco 03).
 *
 * É dado, não código: um `select` com 37 `<option>` escritos à mão na tela
 * seria a mesma tabela, só que impossível de conferir contra a origem e sem os
 * quatro atributos por linha.
 *
 * Os cargos de teto único (min = max) são de fato assim no plano — Gerente
 * Comercial e os demais gerentes entram com valor fechado em 10.000.
 */

export interface CargoDoPlano {
  nome: string
  /** "Comercial · CC-COM" — área e centro de custo, como no original. */
  area: string
  min: number | null
  max: number | null
  /** Perfil comportamental sugerido para o cargo. */
  disc: string
}

export interface GrupoDeCargos {
  grupo: string
  cargos: CargoDoPlano[]
}

export const PLANO_DE_CARGOS: GrupoDeCargos[] = [
  {
    grupo: 'Comercial',
    cargos: [
      { nome: 'SDR / Pré-vendas', area: 'Comercial · CC-COM', min: 2500, max: 3500, disc: 'Comunicador' },
      { nome: 'Closer (Executivo de Vendas)', area: 'Comercial · CC-COM', min: 3500, max: 4500, disc: 'Executor' },
      { nome: 'Social Seller', area: 'Comercial · CC-COM', min: 3500, max: 4500, disc: 'Comunicador' },
      { nome: 'Coordenador Comercial', area: 'Comercial · CC-COM', min: 6000, max: 8000, disc: 'Executor' },
      { nome: 'Gerente Comercial', area: 'Comercial · CC-COM', min: 10000, max: 10000, disc: 'Executor' },
    ],
  },
  {
    grupo: 'Marketing',
    cargos: [
      { nome: 'Designer Gráfico', area: 'Marketing · CC-MKT', min: 3500, max: 4500, disc: 'Comunicador' },
      { nome: 'Web Designer / UX', area: 'Marketing · CC-MKT', min: 4000, max: 6000, disc: 'Planejador' },
      { nome: 'Copywriter', area: 'Marketing · CC-MKT', min: 5000, max: 7000, disc: 'Comunicador' },
      { nome: 'Gestor de Tráfego', area: 'Marketing · CC-MKT', min: 4000, max: 6000, disc: 'Analista' },
      { nome: 'Videomaker', area: 'Marketing · CC-MKT', min: 5000, max: 6000, disc: 'Comunicador' },
      { nome: 'Cinegrafista / Filmmaker', area: 'Marketing · CC-MKT', min: 5000, max: 7000, disc: 'Comunicador' },
      { nome: 'Editor de Vídeo', area: 'Marketing · CC-MKT', min: 3000, max: 4000, disc: 'Analista' },
      { nome: 'Social Media / Stories', area: 'Marketing · CC-MKT', min: 3500, max: 4500, disc: 'Comunicador' },
      { nome: 'Coordenador de Branding', area: 'Marketing · CC-MKT', min: 6000, max: 8000, disc: 'Planejador' },
      { nome: 'Coordenador de Audiovisual', area: 'Marketing · CC-MKT', min: 6000, max: 8000, disc: 'Planejador' },
      { nome: 'Coordenador de Marketing', area: 'Marketing · CC-MKT', min: 6000, max: 8000, disc: 'Planejador' },
      { nome: 'Gerente de Marketing', area: 'Marketing · CC-MKT', min: 10000, max: 10000, disc: 'Executor' },
    ],
  },
  {
    grupo: 'Customer Success',
    cargos: [
      { nome: 'Analista de CS', area: 'Customer Success · CC-CS', min: 3500, max: 4500, disc: 'Comunicador' },
      { nome: 'Coordenador de CS', area: 'Customer Success · CC-CS', min: 6000, max: 8000, disc: 'Planejador' },
      { nome: 'Gerente de CS', area: 'Customer Success · CC-CS', min: 10000, max: 10000, disc: 'Executor' },
    ],
  },
  {
    grupo: 'Consultoria',
    cargos: [
      { nome: 'Consultor(a)', area: 'Consultoria · CC-CON', min: 5000, max: 7000, disc: 'Planejador' },
      { nome: 'Gerente de Projetos', area: 'Consultoria · CC-CON', min: 6000, max: 8000, disc: 'Planejador' },
      { nome: 'Gerente de Consultoria', area: 'Consultoria · CC-CON', min: 10000, max: 10000, disc: 'Executor' },
    ],
  },
  {
    grupo: 'Operacional',
    cargos: [
      { nome: 'Assistente de Eventos', area: 'Operacional · CC-EVT', min: 2500, max: 4500, disc: 'Planejador' },
      { nome: 'Coordenador de Eventos', area: 'Operacional · CC-EVT', min: 6000, max: 8000, disc: 'Planejador' },
      { nome: 'Gerente de Eventos', area: 'Operacional · CC-EVT', min: 10000, max: 10000, disc: 'Executor' },
      { nome: 'Auxiliar de Serviços Gerais', area: 'Operacional · CC-SG', min: 1850, max: 2300, disc: 'Planejador' },
      { nome: 'Coordenador de Serviços Gerais', area: 'Operacional · CC-SG', min: 6000, max: 8000, disc: 'Planejador' },
    ],
  },
  {
    grupo: 'Financeiro & Administrativo',
    cargos: [
      { nome: 'Analista Financeiro', area: 'Financeiro · CC-FIN', min: 4000, max: 6000, disc: 'Analista' },
      { nome: 'Analista de Cobrança', area: 'Financeiro · CC-FIN', min: 3000, max: 4000, disc: 'Analista' },
      { nome: 'Coordenador Administrativo', area: 'Administrativo · CC-ADM', min: 6000, max: 8000, disc: 'Planejador' },
    ],
  },
  {
    grupo: 'Tecnologia (TI)',
    cargos: [
      { nome: 'Desenvolvedor Full Stack', area: 'TI · CC-TI', min: 3000, max: 5000, disc: 'Analista' },
      { nome: 'Analista de Dados / BI', area: 'TI · CC-TI', min: 3000, max: 5000, disc: 'Analista' },
      { nome: 'Coordenador de TI', area: 'TI · CC-TI', min: 6000, max: 8000, disc: 'Planejador' },
      { nome: 'Gerente de TI', area: 'TI · CC-TI', min: 10000, max: 10000, disc: 'Executor' },
    ],
  },
  {
    grupo: 'Recursos Humanos',
    cargos: [
      { nome: 'Analista de RH', area: 'RH · CC-RH', min: 4000, max: 5000, disc: 'Comunicador' },
      { nome: 'Coordenador de RH', area: 'RH · CC-RH', min: 6000, max: 8000, disc: 'Planejador' },
    ],
  },
]

/** O cargo pelo nome, ou null. O `select` guarda o nome, que é o que o RH lê. */
export function acharCargo(nome: string): CargoDoPlano | null {
  for (const g of PLANO_DE_CARGOS) {
    const c = g.cargos.find((x) => x.nome === nome)
    if (c != null) return c
  }
  return null
}

/**
 * A faixa formatada, como o original a mostra.
 *
 * Teto igual ao piso vira um valor só: "R$ 10.000,00 a R$ 10.000,00" seria
 * ruído para os cargos de valor fechado.
 */
export function faixaDoCargo(c: CargoDoPlano | null): string {
  if (c == null || c.min == null || c.max == null) return '—'
  const fmt = (n: number) =>
    n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
  return c.min === c.max ? fmt(c.min) : `${fmt(c.min)} a ${fmt(c.max)}`
}
