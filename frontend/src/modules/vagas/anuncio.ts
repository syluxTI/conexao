import type { JobDescription } from '../jd/lib'

/**
 * O TEXTO DO ANÚNCIO DE VAGA, MONTADO DO JOB DESCRIPTION.
 *
 * O RH escolhe o cargo, revisa e copia. Não existe um segundo cadastro de
 * "texto da vaga": o anúncio é derivado do catálogo, e é isso que impede os
 * dois de divergirem com o tempo — corrigiu a descrição do cargo, o anúncio
 * sai corrigido.
 *
 * Os asteriscos são a negrito do WhatsApp, que é por onde a BRL divulga. A
 * tela converte para <strong>; o texto copiado sai com eles.
 *
 * Portado de `anText()` do portal antigo, com as mesmas escolhas.
 */

/** O que é da empresa, e não do cargo — igual em todo anúncio. */
const SOBRE_A_EMPRESA =
  'Na BRL Educação, acreditamos no poder da educação para transformar o futuro ' +
  'das empresas e buscamos pessoas criativas, comprometidas e apaixonadas por ' +
  'inovação. Somos uma empresa de educação empresarial que transforma negócios ' +
  'por meio de programas, treinamentos e soluções inovadoras para o ' +
  'desenvolvimento de líderes e equipes. Nossa missão é impactar positivamente ' +
  'os resultados das organizações e acelerar o crescimento das pessoas.'

const SOBRE_A_VAGA = [
  '📍 Local: SIG – Brasília/DF',
  '🕘 Horário: Segunda a sexta, das 09h às 19h, com disponibilidade de horário',
  '📄 Modelo de contratação: PJ',
  '🏢 Formato: Presencial',
  '💰 Salário: A combinar',
].join('\n')

const BENEFICIOS = [
  '🎉 Day off no aniversário',
  '🏖️ Recesso remunerado a cada 6 meses (10 dias)',
  '🎄 Recesso coletivo no final do ano',
  '🧠 Atendimento psicológico',
  '💅 Manicure na empresa',
  '🏥 Plano de saúde',
  '📈 Plano de carreira',
  '📚 50% de desconto na Wizard',
  '🚀 Acesso às mentorias da empresa',
  '🍽️ Descontos em restaurantes parceiros',
  '🕑 2 horas de almoço',
].join('\n')

const CONTATO = '📩 Envie seu currículo para: 61991649487 – Dulce – Head de RH'

/**
 * Cargos que têm forma feminina viram "Coordenador(a)".
 *
 * A lista é fechada de propósito: derivar a flexão por regra ("termina em -or")
 * erra em "Social Seller" e "Copywriter", que não se flexionam em português.
 */
const COM_FEMININO =
  /\b(Coordenador|Consultor|Diretor|Gestor|Desenvolvedor|Produtor|Editor|Supervisor|Instrutor|Vendedor|Programador|Recrutador|Administrador)\b/g

/** Como o departamento do catálogo se chama num anúncio. */
const NOME_DA_AREA: Record<string, string> = {
  'TECNOLOGIA DA INFORMAÇÃO (TI)': 'Tecnologia',
  'SUCESSO DO CLIENTE (CS)': 'Sucesso do Cliente',
  'ADMINISTRATIVO E FINANCEIRO': 'Administrativo e Financeiro',
  'RECURSOS HUMANOS': 'Recursos Humanos',
  'POSIÇÕES C-LEVEL': 'liderança',
  'SERVIÇOS GERAIS': 'Serviços Gerais',
  COMERCIAL: 'Comercial',
  MARKETING: 'Marketing',
  CONSULTORIA: 'Consultoria',
  EVENTOS: 'Eventos',
}

/** 'Coordenador de Vendas' → 'Coordenador(a) de Vendas'. */
export function cargoFlexionado(cargo: string): string {
  return cargo.replace(COM_FEMININO, '$1(a)')
}

/** 'COMERCIAL' → 'Comercial'; o que não está no mapa fica como veio. */
export function nomeDaArea(dept: string | null): string {
  const bruto = dept?.trim() ?? ''
  return NOME_DA_AREA[bruto] ?? bruto
}

function primeiraMaiuscula(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

export function textoDoAnuncio(jd: JobDescription): string {
  const cargo = cargoFlexionado(jd.cargo)

  /*
   * A linha de formação é a SEGUNDA da escolaridade, com a primeira como
   * reserva: a primeira costuma ser o ensino médio, que num anúncio não diz
   * nada. As linhas de "diferencial" saem daqui e viram seção própria.
   */
  const semDiferencial = jd.escolaridade.filter((e) => !/diferencial/i.test(e.item))
  const formacao = (semDiferencial[1] ?? semDiferencial[0])?.desc ?? ''

  const requisitos = [...(formacao !== '' ? [`Formação: ${formacao}`] : []), ...jd.conhecimentos]

  const linhaDeDiferencial = jd.escolaridade.find((e) => /diferencial/i.test(e.item))?.desc ?? ''
  const diferenciais = [
    ...linhaDeDiferencial
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d !== '')
      .map(primeiraMaiuscula),
    // Sempre presente, mesmo sem linha no catálogo: é o requisito que o RH
    // repete em toda triagem, e o cargo aqui vai SEM flexão, como no original.
    `Experiência prévia como ${jd.cargo} ou em função equivalente`,
  ]

  const missao = jd.missao?.trim() ?? ''
  const abertura = `Estamos em busca de um(a) ${cargo} para fortalecer o nosso time.${missao !== '' ? ` ${missao}` : ''}`

  return [
    `*Vaga: ${cargo} – Presencial | Brasília/DF*`,
    '',
    abertura,
    '',
    'Se você se identifica com esse desafio e reúne os conhecimentos abaixo, essa oportunidade é para você.',
    '',
    '*Sobre a empresa*',
    SOBRE_A_EMPRESA,
    '',
    '*Sobre a vaga*',
    SOBRE_A_VAGA,
    '',
    '*Responsabilidades*',
    jd.dia_a_dia.join('\n'),
    '',
    '*Requisitos*',
    requisitos.join('\n'),
    '',
    '*Diferenciais*',
    diferenciais.join('\n'),
    '',
    '*Benefícios*',
    BENEFICIOS,
    '',
    `*Se você deseja crescer com a gente e contribuir para a área de ${nomeDaArea(jd.dept)}, venha fazer parte do nosso time!*`,
    '',
    `*${CONTATO}*`,
  ].join('\n')
}

export function anuncioVigente(jd: JobDescription): { texto: string; personalizado: boolean } {
  const salvo = (jd.anuncio ?? '').trim()
  return salvo !== ''
    ? { texto: salvo, personalizado: true }
    : { texto: textoDoAnuncio(jd), personalizado: false }
}
