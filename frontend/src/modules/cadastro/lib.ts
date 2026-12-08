/** Tipos e helpers do módulo Cadastro (espelham `profiles`, `fichas`, `desligamentos` e `minimo_garantido`). */

import type { Funcao, Role, Visao } from '../../shared/lib/roles'
import { ehCargoDeCeo } from '../../shared/lib/cargos'
import { formatarSeCompleto, somenteDigitos, type Mascara } from '../../shared/lib/mascaras'
import { mesesCompletos } from '../../shared/lib/datas'
import { SENHA_MIN } from '../conta/lib'

// `somenteDigitos` virou helper compartilhado (shared/lib/mascaras), mas segue
// importável daqui — é usado pelo módulo e pelas telas que já o consumiam.
export { somenteDigitos }

/** Linha de `profiles` com os campos usados pelo módulo. */
export interface Prestador {
  id: string
  nome: string | null
  papel: Role | null
  /**
   * Acesso adicional ao papel. Só o RH edita, na ficha, e a `prestadores_do_financeiro()`
   * não devolve esta coluna — na visão do financeiro ela chega sempre nula.
   */
  funcao_especifica: Funcao | null
  setor: string | null
  cargo: string | null
  gestor_id: string | null
  data_contrato: string | null
  /**
   * Conta de administração do portal (0074). Sai das listas deste módulo, e o
   * backend recusa desligar, redefinir senha e trocar o papel dela.
   */
  protegido?: boolean
}

/**
 * Quem pode ser apontado como GESTOR de alguém.
 *
 * A pergunta não é "quem tem papel de líder" — é "quem manda em alguém nesta
 * empresa". O CRO, o CFO e a diretora de RH mandam: são gestores de área e de
 * gente, e ficavam de fora da lista só porque o papel deles no portal é `cfo`
 * ou `rh` em vez de `lider`.
 *
 * Duas exclusões que a lista antiga não fazia:
 *   - DESLIGADO não é gestor de ninguém. A lista lia todos os prestadores, não
 *     só os ativos, então quem saiu continuava sendo oferecido.
 *   - NINGUÉM É GESTOR DE SI MESMO. `gestor_id` apontando para o próprio id é
 *     um ciclo de uma pessoa só — a decisão de folga dela ficaria com ela.
 *   - O CEO NÃO ENTRA. A estrutura para nos diretores: quem responde ao CEO são
 *     eles, e isso o organograma já desenha. A regra é o cargo, não o nome.
 */
export function gestoresPossiveis(
  prestadores: Prestador[],
  desligados: Record<string, unknown>,
  excluirId: string | null,
): Prestador[] {
  return prestadores
    .filter(
      (p) =>
        (p.papel === 'lider' || p.papel === 'rh' || p.papel === 'cfo') &&
        !ehCargoDeCeo(p.cargo) &&
        desligados[p.id] == null &&
        p.id !== excluirId,
    )
    .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))
}

/** Dossiê 1:1 do prestador (tabela `fichas`). */
export interface Ficha {
  user_id: string
  email_pessoal: string | null
  nascimento: string | null
  genero: string | null
  rg: string | null
  cpf: string | null
  cnpj: string | null
  valor_mensal: number | null
  tipo_contrato: 'pj' | 'clt' | null
  banco: string | null
  agencia: string | null
  conta: string | null
  pix: string | null
  /** Tipo da chave Pix. NULL = chave legada em texto livre (sem máscara). */
  pix_tipo: PixTipo | null
  celular: string | null
  fixo: string | null
  emergencia: string | null
  endereco: string | null
  bairro: string | null
  cidade: string | null
  /** UF, duas letras. Nasceu com a geração do NDA (0071) — vazio nas fichas antigas. */
  estado: string | null
  cep: string | null
  familia: string | null
  restricao_alimentar: string | null
  recomendacao_medica: string | null
  medicacao: string | null
  tam_calca: string | null
  num_calcado: string | null
  tam_blusa: string | null
  hobbys: string | null
  indispensavel: string | null
  nao_admite: string | null
  doc_residencia_url: string | null
  doc_identidade_url: string | null
  foto_url: string | null
  /** Key da foto no bucket privado 'fotos-prestadores' (baixada via signed URL do backend). */
  foto_path?: string | null
  /** Nome original do arquivo da foto enviada. */
  foto_nome?: string | null
  created_at: string
  updated_at: string
}

/**
 * 'pendente' existe só para o histórico importado do protótipo: a planilha de
 * desligamentos não tem coluna de motivo, e inventar um para 34 pessoas gravaria
 * dado de RH errado indistinguível do certo. Ver a migration 0060.
 */
export type MotivoDesligamento = 'a_pedido_prestador' | 'a_pedido_empresa' | 'pendente'

/** Prestador ativo = SEM linha em `desligamentos`. */
export interface Desligamento {
  user_id: string
  motivo: MotivoDesligamento
  data: string
  obs: string | null
  decidido_por: string | null
  created_at: string
}

/**
 * O QUE ACONTECEU COM O E-MAIL DO ACESSO DA SAÍDA (0123).
 *
 * Volta dentro do `desligamento` que a rota devolve, e é a única chance de o RH
 * saber. `link`, `login` e `senha` vêm preenchidos quando o acesso foi montado
 * mas a mensagem não saiu: a senha existe UMA vez só, e sem estes três campos
 * na tela a pessoa ficaria com uma senha que nem ela nem o RH conhecem.
 *
 * Espelha `AcessoEnviado` de `backend/src/modules/pesquisas/saida.service.ts`.
 */
export interface AcessoEnviado {
  status: 'sent' | 'skipped' | 'failed'
  destino: string | null
  error: string | null
  link: string | null
  login: string | null
  senha: string | null
}

export interface MinimoGarantido {
  user_id: string
  valor: number | null
  valido_ate: string | null
  fixo_apos: string | null
  created_at: string
}

/** Recorte de `ausencias` usado na aba Recesso antecipado (tipo = 'recesso'). */
export interface RecessoResumo {
  id: string
  user_id: string
  data_inicio: string
  data_fim: string
  dias: number
  status: string
}

export const MOTIVO_LABEL: Record<MotivoDesligamento, string> = {
  a_pedido_prestador: 'A pedido do prestador',
  a_pedido_empresa: 'A pedido da empresa',
  pendente: 'Pendente',
}

/**
 * Os motivos oferecidos ao desligar PELA TELA — 'pendente' fica fora.
 *
 * Quem aperta "Desligar" está desligando alguém naquele instante e sabe por quê;
 * oferecer "Pendente" ali viraria o caminho preguiçoso e encheria o turnover de
 * saídas sem motivo. O valor só entra por importação, e sai daqui quando o RH
 * corrige pela aba Desligados.
 */
export const MOTIVOS_DESLIGAVEIS = ['a_pedido_prestador', 'a_pedido_empresa'] as const

export const PIX_TIPOS = ['cpf', 'cnpj', 'telefone', 'email', 'aleatoria'] as const
export type PixTipo = (typeof PIX_TIPOS)[number]

export const PIX_TIPO_LABEL: Record<PixTipo, string> = {
  cpf: 'CPF',
  cnpj: 'CNPJ',
  telefone: 'Telefone',
  email: 'E-mail',
  aleatoria: 'Aleatória',
}

/** Máscara de cada tipo de chave Pix. E-mail e aleatória vão como texto. */
export const PIX_MASCARA: Partial<Record<string, Mascara>> = {
  cpf: 'cpf',
  cnpj: 'cnpj',
  telefone: 'telefone',
}

/**
 * Campos que vivem em `profiles`, não em `fichas`. O original os apresenta junto
 * com o dossiê (nome em Identificação; função, setor, data e valor em Contrato),
 * então o schema precisa descrever os dois — o `enviar` manda tudo num body
 * plano e o backend separa pela whitelist de cada tabela.
 */
export type ChavePerfil = 'nome' | 'cargo' | 'setor' | 'data_contrato'

export type ChaveCampo = (keyof Ficha & string) | ChavePerfil

/**
 * Campo do formulário, com o tipo de input e a apresentação.
 *
 * É a ÚNICA fonte de verdade: `CampoInput` (CadastroPage) lê estas flags e decide
 * sozinho o widget, a máscara, o filtro e o adorno — nada de
 * `if (campo.key === …)` espalhado pela página.
 */
export interface CampoFicha {
  key: ChaveCampo
  label: string
  /** Ausente = campo de `fichas`. */
  origem?: 'perfil'
  /**
   * Marca o asterisco E entra na validação do envio. Só onde a regra existe de
   * verdade: o portal admite ficha incompleta (há pílula "Incompleta" na
   * listagem), então marcar tudo como no original seria asterisco decorativo.
   */
  required?: boolean
  type?: 'text' | 'date' | 'number' | 'textarea' | 'select' | 'seg'
  options?: { value: string; label: string }[]
  /** Select aceita valor fora da lista, via "Outro…" com texto livre (banco). */
  permitirOutro?: boolean
  /** Máscara FIXA: o input mostra formatado e grava o valor canônico. */
  mascara?: Mascara
  /** Máscara VARIÁVEL: o valor de outro campo da ficha escolhe a máscara (pix). */
  mascaraPor?: { campo: keyof Ficha & string; mapa: Partial<Record<string, Mascara>> }
  /** Só dígitos, sem separador, com este limite (tam. calça, nº calçado). */
  digitos?: number
  /** Ao mudar este campo, zera estes outros (pix_tipo → pix). */
  limpaAoMudar?: (keyof Ficha & string)[]
  /** Adorno não-editável dentro da borda, à esquerda (ex.: 'R$'). */
  prefixo?: string
  /**
   * Campo de dinheiro em REAIS INTEIROS: separa milhar enquanto digita e mostra
   * ',00' fixo à direita, deixando explícito que o que se digita são reais e
   * não centavos. Vírgula, ponto e símbolo não passam pelo teclado.
   */
  moeda?: boolean
  placeholder?: string
  /** Texto auxiliar exibido no <label> (usa o `hint` do <Field>). */
  hint?: string
}

/** Resolve a máscara efetiva de um campo dado o estado atual da ficha. */
export function mascaraDoCampo(
  campo: CampoFicha,
  valores: Record<string, unknown> | undefined,
): Mascara {
  if (campo.mascara != null) return campo.mascara
  if (campo.mascaraPor != null) {
    const chave = String(valores?.[campo.mascaraPor.campo] ?? '')
    return campo.mascaraPor.mapa[chave] ?? 'nenhuma'
  }
  return 'nenhuma'
}

/**
 * Bancos com código COMPE. O VALOR gravado é o próprio rótulo canônico
 * ('341 - Itaú Unibanco'): a coluna é `text` livre, o dado fica legível direto
 * no banco e na geração de contrato sem join, e o COMPE volta com
 * `split(' - ')[0]`. "Outro…" (permitirOutro) cobre banco fora da lista e todo
 * valor legado em texto livre.
 */
const BANCO = (codigo: string, nome: string) => ({
  value: `${codigo} - ${nome}`,
  label: `${codigo} · ${nome}`,
})

export const BANCOS: { value: string; label: string }[] = [
  { value: '', label: '— Selecione o banco —' },
  BANCO('001', 'Banco do Brasil'),
  BANCO('003', 'Banco da Amazônia'),
  BANCO('004', 'Banco do Nordeste'),
  BANCO('021', 'Banestes'),
  BANCO('033', 'Santander'),
  BANCO('037', 'Banpará'),
  BANCO('041', 'Banrisul'),
  BANCO('047', 'Banese'),
  BANCO('070', 'BRB'),
  BANCO('077', 'Banco Inter'),
  BANCO('085', 'Ailos'),
  BANCO('104', 'Caixa Econômica Federal'),
  BANCO('121', 'Agibank'),
  BANCO('133', 'Cresol'),
  BANCO('136', 'Unicred'),
  BANCO('197', 'Stone'),
  BANCO('208', 'BTG Pactual'),
  BANCO('212', 'Banco Original'),
  BANCO('237', 'Bradesco'),
  BANCO('246', 'Banco ABC Brasil'),
  BANCO('260', 'Nubank'),
  BANCO('290', 'PagBank'),
  BANCO('318', 'Banco BMG'),
  BANCO('323', 'Mercado Pago'),
  BANCO('336', 'C6 Bank'),
  BANCO('341', 'Itaú Unibanco'),
  BANCO('380', 'PicPay'),
  BANCO('389', 'Mercantil do Brasil'),
  BANCO('422', 'Banco Safra'),
  BANCO('623', 'Banco Pan'),
  BANCO('633', 'Banco Rendimento'),
  BANCO('655', 'Banco Votorantim (BV)'),
  BANCO('707', 'Banco Daycoval'),
  BANCO('748', 'Sicredi'),
  BANCO('756', 'Sicoob'),
]

export const TAMANHOS_BLUSA = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'XXG']

/**
 * Blocos do dossiê (só os campos da tabela `fichas`; nome/e-mail/cargo/setor/
 * data_contrato/papel/gestor vivem em `profiles` e são tratados à parte).
 * Dirige o formulário da aba Novo, a edição e o modal de ficha.
 */
export const BLOCOS_FICHA: { titulo: string; subtitulo: string; campos: CampoFicha[] }[] = [
  {
    titulo: 'Identificação',
    subtitulo: 'Dados pessoais e documentos',
    campos: [
      { key: 'nome', origem: 'perfil', label: 'Nome completo', required: true, placeholder: 'Nome do prestador' },
      { key: 'email_pessoal', label: 'E-mail pessoal', required: true, placeholder: 'nome@exemplo.com' },
      { key: 'nascimento', label: 'Data de nascimento', required: true, type: 'date' },
      { key: 'genero', label: 'Gênero', hint: '· autodeclarado, usado no People Analytics' },
      // RG aceita o X final: em SP ele é dígito verificador ('12.345.678-X').
      { key: 'rg', label: 'Carteira de identidade', hint: '· com órgão expedidor', mascara: 'rg', placeholder: '00.000.000-0' },
      { key: 'cpf', label: 'CPF', hint: '· obrigatório para CLT', mascara: 'cpf', placeholder: '000.000.000-00' },
      { key: 'cnpj', label: 'CNPJ', hint: '· obrigatório para PJ', mascara: 'cnpj', placeholder: '00.000.000/0000-00' },
    ],
  },
  {
    titulo: 'Contrato',
    subtitulo: 'Vínculo como prestador',
    campos: [
      { key: 'cargo', origem: 'perfil', label: 'Função contratada', required: true, placeholder: 'Ex.: Analista' },
      { key: 'setor', origem: 'perfil', label: 'Setor', required: true, placeholder: 'Ex.: Comercial, Marketing, CS…' },
      { key: 'data_contrato', origem: 'perfil', label: 'Data da contratação', required: true, type: 'date' },
      { key: 'valor_mensal', label: 'Valor mensal do contrato', required: true, moeda: true, prefixo: 'R$', placeholder: '0' },
      {
        key: 'tipo_contrato',
        label: 'Tipo de contrato',
        type: 'select',
        options: [
          { value: 'pj', label: 'PJ' },
          { value: 'clt', label: 'CLT' },
        ],
      },
    ],
  },
  {
    titulo: 'Dados bancários',
    subtitulo: 'Para pagamento',
    campos: [
      { key: 'banco', label: 'Banco', required: true, type: 'select', options: BANCOS, permitirOutro: true, placeholder: 'Nome do banco' },
      { key: 'agencia', label: 'Agência', required: true },
      { key: 'conta', label: 'Conta', required: true },
      {
        key: 'pix_tipo',
        label: 'Tipo da chave Pix',
        type: 'select',
        // Trocar o tipo invalida a chave anterior (e a máscara dela).
        limpaAoMudar: ['pix'],
        options: [
          { value: '', label: '— Selecione o tipo —' },
          ...PIX_TIPOS.map((t) => ({ value: t, label: PIX_TIPO_LABEL[t] })),
        ],
      },
      {
        key: 'pix',
        required: true,
        label: 'Chave Pix',
        mascaraPor: { campo: 'pix_tipo', mapa: PIX_MASCARA },
        hint: '· escolha o tipo primeiro',
      },
    ],
  },
  {
    titulo: 'Contato',
    subtitulo: 'Telefones e emergência',
    campos: [
      { key: 'celular', label: 'Celular / WhatsApp', required: true, mascara: 'telefone', placeholder: '(00) 00000-0000' },
      { key: 'fixo', label: 'Telefone fixo', hint: '· caso tenha', mascara: 'telefone', placeholder: '(00) 0000-0000' },
      // Texto livre de propósito: costuma vir como "Maria (mãe) 11 99999-0000".
      {
        key: 'emergencia',
        required: true,
        label: 'Em caso de emergência, ligar para',
        hint: '· nome e telefone',
        placeholder: 'Nome e telefone do contato de emergência',
      },
    ],
  },
  {
    titulo: 'Endereço',
    subtitulo: 'Residência',
    campos: [
      { key: 'endereco', label: 'Endereço residencial', required: true, placeholder: 'Rua, número, complemento' },
      { key: 'bairro', label: 'Bairro' },
      { key: 'cidade', label: 'Cidade', required: true },
      /*
       * A UF entra no NDA, que qualifica a parte com cidade E estado. NÃO é
       * `required`: a coluna nasceu com esta funcionalidade (0071) e está vazia
       * nas fichas antigas — exigi-la aqui travaria o salvamento de toda ficha
       * legada que alguém abrisse para corrigir outra coisa.
       */
      { key: 'estado', label: 'Estado', hint: '· a UF, duas letras', placeholder: 'DF' },
      { key: 'cep', label: 'CEP', required: true, mascara: 'cep', placeholder: '00000-000' },
    ],
  },
  {
    titulo: 'Família',
    subtitulo: 'Filhos e dependentes',
    campos: [
      {
        key: 'familia',
        required: true,
        label: 'É pai ou mãe? Se sim, indique idades e sexo',
        type: 'textarea',
        placeholder: 'Ex.: sim, 2 filhos (menina 8 anos, menino 5 anos)',
      },
    ],
  },
  {
    titulo: 'Saúde',
    subtitulo: 'Restrições e recomendações',
    campos: [
      {
        key: 'restricao_alimentar',
        required: true,
        label: 'Tem alguma restrição alimentar?',
        hint: '· se sim, especifique',
        placeholder: 'Nenhuma, ou especifique',
      },
      { key: 'recomendacao_medica', label: 'Alguma recomendação médica?', required: true, placeholder: 'Nenhuma, ou especifique' },
      {
        key: 'medicacao',
        required: true,
        label: 'Toma alguma medicação controlada?',
        hint: '· se sim, qual',
        placeholder: 'Não, ou informe qual',
      },
    ],
  },
  {
    titulo: 'Uniforme',
    subtitulo: 'Tamanhos',
    campos: [
      { key: 'tam_calca', label: 'Tamanho da calça', required: true, digitos: 2, placeholder: 'Ex.: 40' },
      { key: 'num_calcado', label: 'Número do calçado (sapato)', required: true, digitos: 2, placeholder: 'Ex.: 40' },
      {
        key: 'tam_blusa',
        required: true,
        label: 'Tamanho de blusa',
        type: 'seg',
        options: TAMANHOS_BLUSA.map((t) => ({ value: t, label: t })),
      },
    ],
  },
  {
    titulo: 'Cultura & fit',
    subtitulo: 'Quem é você',
    campos: [
      { key: 'hobbys', label: 'Hobbys preferidos, cite 3', type: 'textarea', placeholder: 'Cite 3 hobbys' },
      {
        key: 'indispensavel',
        label: 'O que é indispensável para você em um ambiente de trabalho?',
        type: 'textarea',
      },
      {
        key: 'nao_admite',
        label: 'O que você não admite em um ambiente de trabalho?',
        type: 'textarea',
      },
    ],
  },
  {
    titulo: 'Documentos',
    subtitulo: 'Anexos da ficha; os links abaixo são de fichas antigas',
    campos: [
      // LEGADO: URL digitada à mão, de antes da migration 0028. Ficam porque há
      // ficha antiga que só tem isso — o anexo de verdade é o upload, logo
      // abaixo destes campos na ficha.
      { key: 'doc_residencia_url', label: 'Comprovante de residência', hint: '· link antigo' },
      { key: 'doc_identidade_url', label: 'Documento de identificação', hint: '· link antigo' },
      { key: 'foto_url', label: 'Foto pessoal', hint: '· link antigo' },
    ],
  },
]

/** Todas as chaves de ficha, na ordem dos blocos (para montar/limpar formulários). */
export const CAMPOS_FICHA: CampoFicha[] = BLOCOS_FICHA.flatMap((b) => b.campos)

/* ──────────────────── Filtro da lista de prestadores ──────────────────── */

/** Filtro da aba de prestadores. String vazia = "todos". */
export interface FiltroPrestadores {
  setor: string
  cargo: string
}

export const FILTRO_VAZIO: FiltroPrestadores = { setor: '', cargo: '' }

/**
 * Chave de comparação de setor/cargo. Os dois campos são texto livre desde
 * sempre, então 'Comercial', 'comercial' e ' Comercial ' descrevem o mesmo setor
 * — comparar cru mostraria três opções idênticas na lista e cada uma traria uma
 * parte das pessoas.
 */
function canon(valor: string | null | undefined): string {
  return (valor ?? '').trim().toLocaleLowerCase('pt-BR')
}

/** Valores distintos de um campo, sem os vazios, em ordem alfabética pt-BR. */
function distintos(prestadores: Prestador[], campo: 'setor' | 'cargo'): string[] {
  const porChave = new Map<string, string>()
  for (const p of prestadores) {
    const chave = canon(p[campo])
    // Primeira grafia encontrada vence — arbitrário, mas estável.
    if (chave !== '' && !porChave.has(chave)) porChave.set(chave, (p[campo] as string).trim())
  }
  return [...porChave.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

/**
 * Opções dos dois selects. Os cargos acompanham o setor escolhido: oferecer um
 * cargo que não existe naquele setor é oferecer um filtro que só dá lista vazia.
 */
export function opcoesDoFiltro(
  prestadores: Prestador[],
  filtro: FiltroPrestadores,
): { setores: string[]; cargos: string[] } {
  const doSetor =
    filtro.setor === ''
      ? prestadores
      : prestadores.filter((p) => canon(p.setor) === canon(filtro.setor))
  return { setores: distintos(prestadores, 'setor'), cargos: distintos(doSetor, 'cargo') }
}

/** Aplica os dois filtros; campo vazio não restringe nada. Preserva a ordem. */
export function filtrarPrestadores(
  prestadores: Prestador[],
  filtro: FiltroPrestadores,
): Prestador[] {
  const setor = canon(filtro.setor)
  const cargo = canon(filtro.cargo)
  return prestadores.filter(
    (p) =>
      (setor === '' || canon(p.setor) === setor) && (cargo === '' || canon(p.cargo) === cargo),
  )
}

/* ─────────────────────── Busca por texto na listagem ─────────────────────── */

/**
 * Chave de BUSCA: sem acento e sem caixa.
 *
 * Separada do `canon` acima de propósito, e não por descuido. O `canon` alimenta
 * o `distintos()`, que decide quais opções aparecem nos selects: tirar o acento
 * lá faria "São Paulo" e "Sao Paulo" virarem uma opção só, com a grafia
 * escolhida por sorteio entre as duas. Aqui tirar é o que se quer — quem digita
 * "jose" no celular está procurando o José.
 */
function paraBusca(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
}

/**
 * Filtra pelo termo digitado, olhando NOME, CARGO e SETOR — as três colunas que
 * a tabela mostra. Buscar em campo invisível faria a lista encolher por um
 * motivo que não está na tela.
 *
 * Cada palavra do termo é exigida separadamente, em qualquer ordem e em qualquer
 * uma das três colunas: ninguém lembra se cadastrou "Ana Souza" ou "Souza, Ana".
 * A ordem que veio é preservada — reordenar por relevância faria a lista se
 * embaralhar a cada letra digitada.
 */
export function buscarPrestadores(prestadores: Prestador[], termo: string): Prestador[] {
  const palavras = paraBusca(termo).split(/\s+/).filter((x) => x !== '')
  if (palavras.length === 0) return prestadores
  return prestadores.filter((p) => {
    const alvo = `${paraBusca(p.nome)} ${paraBusca(p.cargo)} ${paraBusca(p.setor)}`
    return palavras.every((palavra) => alvo.includes(palavra))
  })
}

/**
 * Histórico de saídas do MAIS RECENTE para o mais antigo, pela data de saída.
 *
 * `prestadores` vem do banco na ordem de cadastro, e a aba Desligados herdava
 * isso: quem saiu ontem aparecia enterrado no meio de quem saiu há três anos,
 * e o RH, que quase sempre procura a saída da semana, tinha de rolar ou buscar
 * pelo nome. A data de saída é o que a coluna mostra, então é por ela que se
 * ordena.
 *
 * Desempates, nessa ordem: no mesmo dia, o registro feito por último vem antes
 * (duas saídas na mesma data são comuns num corte de equipe); empatando tudo,
 * sai por nome, para a ordem ser estável entre renderizações. Quem não tem data
 * (não deveria existir, mas o tipo permite) vai para o fim, não para o topo.
 *
 * Devolve cópia: a lista de entrada é compartilhada com as outras abas.
 */
export function ordenarPorSaida(
  desligados: Prestador[],
  desligamentos: Record<string, Desligamento>,
): Prestador[] {
  return [...desligados].sort((a, b) => {
    const da = desligamentos[a.id]
    const db = desligamentos[b.id]
    const porData = (db?.data ?? '').localeCompare(da?.data ?? '')
    if (porData !== 0) return porData
    const porRegistro = (db?.created_at ?? '').localeCompare(da?.created_at ?? '')
    if (porRegistro !== 0) return porRegistro
    return (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')
  })
}

/**
 * O que impede este e-mail de virar o login de um prestador novo, ou null.
 *
 * O terceiro caso é o que motivou a função: o campo "E-mail de acesso" nasceu
 * como um `<input type="email">` sem `autocomplete`, e o navegador enfia ali o
 * login salvo do site — o de quem está cadastrando. Quem preenche vê o e-mail
 * certo na tela e recebe "já existe um usuário com este e-mail", falando de um
 * endereço que nem está escrito ali.
 *
 * O `autocomplete="off"` na tela é a primeira barreira; esta é a segunda, para
 * quando o navegador ignorar (e ele ignora, dependendo da versão). Ninguém
 * cadastra um prestador com o próprio login: seria criar a si mesmo de novo.
 */
export function problemaNoEmailDeAcesso(
  email: string,
  meuEmail: string | null | undefined,
): string | null {
  const limpo = email.trim()
  if (limpo === '') return 'Informe o e-mail de acesso do prestador.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpo)) {
    return 'E-mail de acesso inválido. Confira o endereço digitado.'
  }
  if (meuEmail != null && limpo.toLowerCase() === meuEmail.trim().toLowerCase()) {
    return (
      'Esse é o seu próprio e-mail de acesso, não o do prestador. ' +
      'O preenchimento automático do navegador troca este campo sozinho — apague e digite de novo.'
    )
  }
  return null
}

export function problemaNaSenhaEscolhida(senha: string): string | null {
  if (senha.length < SENHA_MIN) return `A nova senha precisa ter ao menos ${SENHA_MIN} caracteres.`
  if (senha.trim() === '') return 'A nova senha não pode ser só espaços.'
  return null
}

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  // `slice(0, 10)` porque nem toda coluna é `date`: `solides_perfil.atualizado_em`
  // é timestamptz, e partir a string inteira no '-' fazia o dia sair como
  // "05T00:00:00+00:00". Mesma correção que o gêmeo do feedback-pdi já tinha.
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/** 3500 → 'R$ 3.500,00'. null → '—'. */
export function formatarBRL(valor: number | null | undefined): string {
  if (valor == null) return '—'
  // Valor não numérico vira travessão em vez de 'R$ NaN' na tela — a coluna é
  // numeric, mas `valorDoCampo` chama isto com Number(bruto) de texto livre.
  const n = Number(valor)
  if (!Number.isFinite(n)) return '—'
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/**
 * Documento oficial do prestador PJ: CNPJ quando tem ≥ 12 dígitos; senão CPF.
 * Passa por `formatarSeCompleto` porque o armazenamento é só-dígitos — sem isso
 * as abas NDA e Contrato mostrariam '12345678000195'. Valor legado incompleto
 * (ou em texto livre) sai como está.
 */
export function documentoDaFicha(ficha: Ficha | undefined): string {
  if (!ficha) return '—'
  if (somenteDigitos(ficha.cnpj).length >= 12) return formatarSeCompleto('cnpj', ficha.cnpj)
  const cpf = formatarSeCompleto('cpf', ficha.cpf)
  return cpf === '' ? '—' : cpf
}

/** Meses completos entre duas datas ISO (o "aniversário" do dia precisa ter passado). */
export const mesesEntre = mesesCompletos

/** 'AAAA-MM-DD' de hoje (fuso local). */
export function hojeIso(): string {
  const hoje = new Date()
  const mes = String(hoje.getMonth() + 1).padStart(2, '0')
  return `${hoje.getFullYear()}-${mes}-${String(hoje.getDate()).padStart(2, '0')}`
}

/** '3 meses de casa' / '1 mês de casa' entre a admissão e a data de referência. */
export function tempoDeCasa(admissao: string | null, ateIso: string): string {
  if (!admissao) return '—'
  const meses = mesesEntre(admissao, ateIso)
  return `${meses} ${meses === 1 ? 'mês' : 'meses'} de casa`
}

/** Nº sequencial de documento: índice 0 + ano → '001/2026'. */
export function numeroSequencial(indice: number, ano: number): string {
  return `${String(indice + 1).padStart(3, '0')}/${ano}`
}

/**
 * Ficha "completa" para a listagem de ativos: existe e tem os campos essenciais
 * do dossiê preenchidos (documento, contato, Pix, endereço e nascimento).
 */
export function fichaCompleta(ficha: Ficha | undefined): boolean {
  if (!ficha) return false
  const temDocumento = Boolean(ficha.cpf?.trim() || ficha.cnpj?.trim())
  return Boolean(
    temDocumento && ficha.celular?.trim() && ficha.pix?.trim() && ficha.endereco?.trim() && ficha.nascimento,
  )
}

const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** '2026-07-24' → 'jul/26' (rótulo dos gráficos por mês). */
export function rotuloMes(iso: string): string {
  const [ano, mes] = iso.split('-')
  return `${MESES_ABREV[Number(mes) - 1]}/${ano.slice(2)}`
}

/** '2026-07-24' → '2026-07'; null quando não é data. */
function mesDaData(iso: string | null | undefined): string | null {
  const mes = (iso ?? '').slice(0, 7)
  return /^\d{4}-\d{2}$/.test(mes) ? mes : null
}

/** '2026-01' → '2025-12'. */
function mesAnterior(mes: string): string {
  const [ano, m] = mes.split('-').map(Number)
  return m === 1 ? `${ano - 1}-12` : `${ano}-${String(m - 1).padStart(2, '0')}`
}

/**
 * Turnover do mês `mes` ('2026-10'), em % com uma casa: desligamentos do mês ÷
 * quadro médio do mês, (início + fim) ÷ 2.
 *
 * É a régua do People Analytics (`turnoverDoMes` em
 * `backend/src/modules/people/agregacao.ts`), repetida aqui porque o frontend
 * não importa do backend. Dividir o histórico INTEIRO de saídas pelo quadro de
 * hoje, como a aba fazia, dava 154%: um número que só cresce e não mede mês
 * nenhum.
 */
export function turnoverDoMes(
  ativos: Prestador[],
  desligados: Prestador[],
  desligamentos: Record<string, Desligamento>,
  mes: string,
): number {
  /** No quadro ao fim do mês `k`: entrou até ele e não saiu até ele. */
  const quadroAoFimDe = (k: string): number => {
    // Ativo sem data de contrato conta desde sempre, como no People.
    let n = ativos.filter((p) => {
      const adm = mesDaData(p.data_contrato)
      return adm == null || adm <= k
    }).length
    for (const p of desligados) {
      const sai = mesDaData(desligamentos[p.id]?.data)
      if (sai == null) continue
      const adm = mesDaData(p.data_contrato) ?? sai
      if (adm <= k && sai > k) n++
    }
    return n
  }

  const medio = (quadroAoFimDe(mesAnterior(mes)) + quadroAoFimDe(mes)) / 2
  const saidas = desligados.filter((p) => mesDaData(desligamentos[p.id]?.data) === mes).length
  return medio > 0 ? Math.round((saidas / medio) * 1000) / 10 : 0
}

/* ─────────────── Anexos da ficha (bloco 10, migration 0028) ─────────────── */

export const TIPOS_ANEXO = [
  { tipo: 'residencia', label: 'Comprovante de residência', varios: false },
  { tipo: 'identidade', label: 'Documento de identificação', varios: false },
  { tipo: 'foto', label: 'Foto pessoal', varios: true },
] as const

export type TipoAnexo = (typeof TIPOS_ANEXO)[number]['tipo']

export interface ArquivoFicha {
  id: string
  user_id: string
  tipo: TipoAnexo
  path: string
  nome: string
  tamanho: number | null
  created_at: string
}

/** 1536 → '1,5 MB'. null → ''. */
export function formatarTamanho(bytes: number | null): string {
  if (bytes == null) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

/* ─────────────────── O que cada VISÃO enxerga do módulo ─────────────────── */

export type Aba =
  | 'novo'
  | 'ativos'
  | 'desligados'
  | 'turnover'
  | 'nda'
  | 'contrato'
  | 'recesso'
  | 'minimo'
  | 'distrato'
  | 'saida'

export interface AbaDef {
  id: Aba
  label: string
  /** Só o RH abre (hoje, só "Novo cadastro"). */
  soRh?: boolean
}

export const ABAS: AbaDef[] = [
  { id: 'novo', label: 'Novo cadastro', soRh: true },
  { id: 'ativos', label: 'Prestadores cadastrados' },
  { id: 'desligados', label: 'Desligados' },
  { id: 'turnover', label: 'Turnover' },
  { id: 'nda', label: 'NDA' },
  { id: 'contrato', label: 'Contrato' },
  { id: 'recesso', label: 'Recesso antecipado' },
  { id: 'minimo', label: 'Mínimo garantido' },
  { id: 'distrato', label: 'Distrato' },
  { id: 'saida', label: 'Offboarding' },
]

/**
 * As abas que cada visão alcança.
 *
 * Só o RH abre "Novo cadastro". C-Level e a função Financeiro veem todas as
 * outras, em leitura. Até a 0132 o Financeiro via uma aba só, pelas RPCs
 * recortadas da 0053; a decisão de produto mudou e a 0132 abriu as policies
 * de `fichas`, `desligamentos`, `minimo_garantido` e `job_descriptions` para
 * a função — a tela passa a oferecer o que o banco entrega.
 */
export function abasDaVisao(visao: Visao | null | undefined): AbaDef[] {
  return ABAS.filter((a) => a.soRh !== true || visao === 'rh')
}

export interface ItemDaExclusao {
  tabela: string
  coluna: string
  acao: 'apagar' | 'desvincular'
  linhas: number
}

export interface ResumoDaExclusao {
  simulado: boolean
  user_id: string
  nome: string | null
  total: number
  itens: ItemDaExclusao[]
}

const ROTULO_DA_TABELA: Record<string, string> = {
  a360_lideres: 'avaliações 360 como líder',
  a360_pares: 'avaliações 360 como par',
  a360_respostas: 'respostas da Avaliação 360',
  aceites_conduta: 'aceites do código de conduta',
  adiantamentos: 'adiantamentos',
  ata_participantes: 'presenças em atas de reunião',
  atas_reuniao: 'atas de reunião',
  ausencias: 'folgas e ausências',
  blog_comentarios: 'comentários no mural',
  blog_reacoes: 'reações no mural',
  comissao_itens: 'itens de comissão',
  convites_cadastro: 'convites de autocadastro',
  convites_saida: 'convites da entrevista de saída',
  desligamentos: 'registros de desligamento',
  destaques: 'destaques do mês',
  documentos_gerados: 'documentos gerados (NDA, contrato)',
  equipamentos: 'equipamentos e termos',
  feedbacks: 'feedbacks',
  ficha_arquivos: 'anexos da ficha',
  fichas: 'ficha cadastral',
  folha_ajustes: 'ajustes na folha',
  metas: 'metas',
  minimo_garantido: 'acordos de mínimo garantido',
  nr1_participacao: 'participações na NR-1',
  pdi_planos: 'planos de PDI',
  pesquisa_respostas: 'respostas de pesquisas',
  plano_saude_adesao: 'adesões ao plano de saúde',
  ponto_ajustes: 'pedidos de ajuste de ponto',
  ponto_batidas: 'batidas de ponto',
  ponto_registros: 'registros de ponto',
  profiles: 'perfil no portal',
  requisicoes_vaga: 'requisições de vaga',
  rescisoes_pagas: 'rescisões pagas',
  solicitacoes_financeiras: 'solicitações financeiras e notas fiscais',
  solides_perfil: 'perfil comportamental importado',
  squad_integrantes: 'participações em squads',
  teste_anexos: 'anexos de testes',
  teste_resultados: 'resultados de testes comportamentais',
}

export function rotuloDaTabela(tabela: string): string {
  return ROTULO_DA_TABELA[tabela] ?? tabela.replace(/_/g, ' ')
}
