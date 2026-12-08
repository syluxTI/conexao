import { describe, expect, it } from 'vitest'
import {
  BLOCOS_RELATORIO,
  FILTRO_RELATORIO_VAZIO,
  nomeDoArquivo,
  planilhaDoRelatorio,
  prestadoresDoRelatorio,
} from '../relatorio'
import type { BlocoRelatorio, FiltroRelatorio } from '../relatorio'
import { BLOCOS_FICHA } from '../lib'
import type { Ficha, Prestador } from '../lib'

/**
 * O RELATÓRIO DE PRESTADORES ATIVOS.
 *
 * Duas metades, e a segunda é a que exige cuidado.
 *
 * O RECORTE — quem entra na planilha. Seis filtros, todos opcionais, e um deles
 * (tipo de contrato) mora em `fichas`, não em `profiles`.
 *
 * A CÉLULA — o arquivo sai do portal e vai para o computador de alguém. Duas
 * coisas dependem disso e nenhuma é visível na tela: o que NÃO pode ir junto
 * sem ser pedido (CPF, salário, banco) e o TIPO de cada célula (CPF é texto,
 * senão o Excel come o zero à esquerda; salário é número, senão a coluna não
 * soma — que é a razão de existir uma planilha em vez de um PDF).
 */

function p(over: Partial<Prestador> & { id: string }): Prestador {
  return {
    nome: over.id,
    papel: 'colaborador',
    funcao_especifica: null,
    setor: null,
    cargo: null,
    gestor_id: null,
    data_contrato: null,
    ...over,
  } as Prestador
}

function f(over: Partial<Ficha> & { user_id: string }): Ficha {
  return { tipo_contrato: 'pj', ...over } as Ficha
}

const ANA = p({ id: 'a', nome: 'Ana Souza', setor: 'Comercial', cargo: 'Consultora', papel: 'lider' })
const BRUNO = p({
  id: 'b',
  nome: 'Bruno Alves',
  setor: 'Financeiro',
  cargo: 'Analista',
  funcao_especifica: 'financeiro',
  gestor_id: 'a',
  data_contrato: '2025-02-10',
})
const CARLA = p({ id: 'c', nome: 'Carla Dias', setor: 'Comercial', cargo: 'Consultora' })

const ATIVOS = [ANA, BRUNO, CARLA]
const PORID: Record<string, Prestador> = { a: ANA, b: BRUNO, c: CARLA }

const FICHAS: Record<string, Ficha> = {
  a: f({ user_id: 'a', tipo_contrato: 'clt', cpf: '01234567890', valor_mensal: 8200 }),
  b: f({
    user_id: 'b',
    tipo_contrato: 'pj',
    cnpj: '12345678000195',
    valor_mensal: 5000,
    celular: '11987654321',
    banco: '341 - Itaú Unibanco',
    agencia: '0001',
    conta: '12345-6',
    pix: 'bruno@exemplo.com',
    pix_tipo: 'email',
  }),
  // Carla não tem ficha: o cadastro dela ficou pela metade. Existe de verdade.
}

const HOJE = '2026-08-24'

function recorte(over: Partial<FiltroRelatorio> = {}): FiltroRelatorio {
  return { ...FILTRO_RELATORIO_VAZIO, ...over }
}

const ids = (lista: Prestador[]) => lista.map((x) => x.id)

/** A planilha inteira (cabeçalho + linhas) para os blocos pedidos. */
function planilha(blocos: BlocoRelatorio[], lista = ATIVOS) {
  return planilhaDoRelatorio({ lista, fichas: FICHAS, porId: PORID, blocos, hoje: HOJE })
}

/** O índice da coluna com este cabeçalho, ou -1. */
function coluna(linhas: ReturnType<typeof planilha>['linhas'], header: string): number {
  return linhas[0].findIndex((c) => c?.value === header)
}

describe('o recorte do relatório', () => {
  it('cada filtro em branco não restringe nada', () => {
    expect(ids(prestadoresDoRelatorio(ATIVOS, FICHAS, recorte()))).toEqual(['a', 'b', 'c'])
  })

  it('filtra por setor e cargo com a mesma canonização do filtro da tela', () => {
    // ' comercial ' e 'Comercial' são o mesmo setor — os campos são texto livre.
    expect(ids(prestadoresDoRelatorio(ATIVOS, FICHAS, recorte({ setor: ' comercial ' })))).toEqual(['a', 'c'])
  })

  it('filtra por perfil de acesso', () => {
    expect(ids(prestadoresDoRelatorio(ATIVOS, FICHAS, recorte({ papel: 'lider' })))).toEqual(['a'])
  })

  it("filtra por função específica, e 'nenhuma' pega quem não tem", () => {
    expect(ids(prestadoresDoRelatorio(ATIVOS, FICHAS, recorte({ funcao: 'financeiro' })))).toEqual(['b'])
    expect(ids(prestadoresDoRelatorio(ATIVOS, FICHAS, recorte({ funcao: 'nenhuma' })))).toEqual(['a', 'c'])
  })

  it('o tipo de contrato vem da ficha, não do perfil', () => {
    // O único filtro que atravessa as duas tabelas.
    expect(ids(prestadoresDoRelatorio(ATIVOS, FICHAS, recorte({ tipoContrato: 'clt' })))).toEqual(['a'])
    expect(ids(prestadoresDoRelatorio(ATIVOS, FICHAS, recorte({ tipoContrato: 'pj' })))).toEqual(['b'])
  })

  it('quem não tem ficha fica de fora do filtro por tipo de contrato, mas não da lista', () => {
    // A Carla não tem ficha: não dá para afirmar que ela é PJ. Ela sai do recorte
    // por contrato e continua no relatório sem recorte — silenciá-la nos dois
    // casos seria esconder um cadastro pela metade justamente de quem o conserta.
    expect(ids(prestadoresDoRelatorio(ATIVOS, FICHAS, recorte({ tipoContrato: 'pj' })))).not.toContain('c')
    expect(ids(prestadoresDoRelatorio(ATIVOS, FICHAS, recorte()))).toContain('c')
  })

  it('filtra por gestor', () => {
    expect(ids(prestadoresDoRelatorio(ATIVOS, FICHAS, recorte({ gestorId: 'a' })))).toEqual(['b'])
  })

  it('os filtros se somam', () => {
    expect(
      ids(prestadoresDoRelatorio(ATIVOS, FICHAS, recorte({ setor: 'Comercial', papel: 'lider' }))),
    ).toEqual(['a'])
  })
})

describe('as células da planilha', () => {
  it('sem o bloco marcado, a coluna sensível não aparece na planilha', () => {
    // O TESTE QUE IMPORTA. Baixar "a lista dos ativos" não pode entregar o CPF
    // e o salário da empresa inteira sem que ninguém tenha pedido.
    const { linhas } = planilha(['identificacao'])
    const tudo = JSON.stringify(linhas)
    for (const proibido of ['CPF', 'CNPJ', 'Valor mensal', 'Banco', 'Chave Pix', 'Celular']) {
      expect(coluna(linhas, proibido), proibido).toBe(-1)
    }
    expect(tudo).not.toContain('01234567890')
    expect(tudo).not.toContain('8200')
  })

  it('a identificação sai sempre, mesmo sem ninguém pedir', () => {
    const { linhas } = planilha([])
    expect(coluna(linhas, 'Nome')).toBe(0)
  })

  it('o cabeçalho tem exatamente uma coluna por célula de cada linha', () => {
    // Pega o bloco que ganhou coluna e esqueceu de crescer o cabeçalho —
    // no .xlsx isso desalinha a planilha inteira, uma coluna para o lado.
    const { linhas, larguras } = planilha(['identificacao', 'contato', 'contrato', 'bancario'])
    for (const linha of linhas) expect(linha).toHaveLength(linhas[0].length)
    expect(larguras).toHaveLength(linhas[0].length)
  })

  it('valor mensal sai como número, para o Excel somar a coluna', () => {
    const { linhas } = planilha(['contrato'])
    const i = coluna(linhas, 'Valor mensal')
    expect(linhas[1][i]).toMatchObject({ value: 8200, type: Number })
  })

  it('CPF e CNPJ saem como texto, senão o Excel come o zero à esquerda', () => {
    const { linhas } = planilha(['contrato'])
    const cpf = linhas[1][coluna(linhas, 'CPF')]
    expect(cpf).toMatchObject({ type: String })
    expect(cpf?.value).toBe('012.345.678-90')
    expect(linhas[2][coluna(linhas, 'CNPJ')]?.value).toBe('12.345.678/0001-95')
  })

  it('agência e conta saem como texto — 0001 não é o número mil', () => {
    const { linhas } = planilha(['bancario'])
    expect(linhas[2][coluna(linhas, 'Agência')]).toMatchObject({ value: '0001', type: String })
  })

  it('os meses de casa saem como número, para ordenar certo', () => {
    // Como texto, "9 meses" viria depois de "10 meses" na ordenação do Excel.
    const { linhas } = planilha(['identificacao'])
    expect(linhas[2][coluna(linhas, 'Meses de casa')]).toMatchObject({ value: 18, type: Number })
  })

  it('o papel e a função saem com o nome que a tela usa', () => {
    // 'cfo' é chave interna; na tela é "C-Level". Uma planilha com 'cfo' obriga
    // quem a recebe a saber o vocabulário do banco.
    const { linhas } = planilha(['identificacao'])
    expect(linhas[1][coluna(linhas, 'Perfil de acesso')]?.value).toBe('Líder')
    expect(linhas[2][coluna(linhas, 'Função específica')]?.value).toBe('Financeiro')
  })

  it('o gestor sai pelo nome, não pelo uuid', () => {
    const { linhas } = planilha(['identificacao'])
    expect(linhas[2][coluna(linhas, 'Gestor')]?.value).toBe('Ana Souza')
  })

  it('campo vazio vira célula vazia, e não um travessão', () => {
    // `formatarData` e `formatarBRL` devolvem '—' para a tela. Numa planilha o
    // travessão vira texto numa coluna de número e estraga a soma.
    const { linhas } = planilha(['identificacao', 'contrato'])
    expect(linhas[1][coluna(linhas, 'Admissão')]).toBeNull()
    expect(linhas[3][coluna(linhas, 'Valor mensal')]).toBeNull()
  })

  it('telefone legado que não cabe na máscara sai como está', () => {
    // A regra do `cabeNaMascara`: normalizar devolveria vazio, e a planilha
    // apagaria um dado que a ficha ainda mostra.
    const fichas = { ...FICHAS, b: f({ ...FICHAS.b, celular: 'a combinar' }) }
    const { linhas } = planilhaDoRelatorio({
      lista: [BRUNO], fichas, porId: PORID, blocos: ['contato'], hoje: HOJE,
    })
    expect(linhas[1][coluna(linhas, 'Celular')]?.value).toBe('a combinar')
  })

  it('o cabeçalho vem em negrito, como o do espelho de ponto', () => {
    const { linhas } = planilha(['identificacao'])
    expect(linhas[0][0]).toMatchObject({ value: 'Nome', fontWeight: 'bold' })
  })

  it('os blocos declarados são os do pop-up, na ordem das colunas, e só a identificação é fixa', () => {
    // A ordem aqui é a ordem das colunas na planilha E a dos checkboxes no
    // pop-up: os dois saem da mesma lista, de propósito.
    expect(BLOCOS_RELATORIO.map((b) => b.id)).toEqual([
      'identificacao', 'pessoais', 'contato', 'endereco', 'contrato', 'bancario',
      'saude', 'uniforme', 'cultura',
    ])
    expect(BLOCOS_RELATORIO.filter((b) => b.fixo).map((b) => b.id)).toEqual(['identificacao'])
  })
})

describe('o cadastro completo', () => {
  /*
   * OS CAMPOS DA FICHA QUE A PLANILHA NÃO LEVA, e o porquê de cada um. A lista
   * é curta de propósito: tudo o que não estiver aqui TEM de estar em algum
   * bloco, e é isso que o teste seguinte cobra.
   */
  const FORA_DA_PLANILHA: Record<string, string> = {
    user_id: 'é a chave, não é dado de ninguém',
    created_at: 'metadado da linha, não do prestador',
    updated_at: 'idem',
    doc_residencia_url: 'anexo: URL de bucket privado não abre para quem recebe o arquivo',
    doc_identidade_url: 'idem',
    foto_url: 'idem',
    foto_path: 'idem',
    foto_nome: 'idem',
  }

  /** Uma ficha com um valor RECONHECÍVEL em cada campo de texto. */
  const CAMPOS_TEXTO = [
    'email_pessoal', 'genero', 'rg', 'cpf', 'cnpj', 'banco', 'agencia',
    'conta', 'pix', 'celular', 'fixo', 'emergencia', 'endereco', 'bairro', 'cidade',
    'estado', 'cep', 'familia', 'restricao_alimentar', 'recomendacao_medica',
    'medicacao', 'tam_calca', 'num_calcado', 'tam_blusa', 'hobbys', 'indispensavel',
    'nao_admite',
  ]

  const ZE = p({ id: 'z', nome: 'Zé Completo' })
  const FICHA_CHEIA = {
    z: f({
      user_id: 'z',
      ...Object.fromEntries(CAMPOS_TEXTO.map((k) => [k, `marca-${k}`])),
      // Estes quatro não são texto livre; entram com o valor de verdade, e cada
      // um tem teste próprio de formato mais abaixo ou já tinha antes.
      nascimento: '1990-05-02',
      valor_mensal: 7300,
      tipo_contrato: 'clt',
      pix_tipo: 'email',
    } as Partial<Ficha> & { user_id: string }),
  }

  const TODOS = BLOCOS_RELATORIO.map((b) => b.id)

  const linhaCheia = () =>
    planilhaDoRelatorio({ lista: [ZE], fichas: FICHA_CHEIA, porId: { z: ZE }, blocos: TODOS, hoje: HOJE })

  it('com todos os blocos, nenhum campo da ficha fica de fora', () => {
    /*
     * O TESTE QUE IMPEDE A PLANILHA DE ENVELHECER.
     *
     * Coluna nova em `fichas` sem coluna nova aqui é um campo que o RH preenche
     * e nunca consegue exportar — e ninguém descobre, porque a planilha continua
     * saindo. Em vez de listar os cabeçalhos esperados (que eu teria de lembrar
     * de atualizar), a ficha vai com uma marca em cada campo e o teste cobra
     * TODAS as marcas de volta.
     */
    const { linhas } = linhaCheia()
    const naLinha = linhas[1].map((c) => String(c?.value ?? '')).join(' | ')
    const faltando = CAMPOS_TEXTO.filter((k) => !naLinha.includes(`marca-${k}`))
    expect(faltando, 'campos da ficha que nenhum bloco leva').toEqual([])
  })

  it('a lista de campos do teste é a da ficha de verdade, e não uma cópia que envelhece', () => {
    /*
     * A rede do teste acima: ele só vale se `CAMPOS_TEXTO` acompanhar a tabela.
     * `BLOCOS_FICHA` é o que desenha o formulário, então é a fonte viva — quem
     * acrescentar um campo lá cai aqui, e não daqui a seis meses.
     */
    const naFicha = BLOCOS_FICHA.flatMap((b) => b.campos)
      .filter((campo) => campo.origem !== 'perfil')
      .map((campo) => campo.key as string)
    const cobertos = new Set([
      ...CAMPOS_TEXTO, 'nascimento', 'valor_mensal', 'tipo_contrato', 'pix_tipo',
    ])
    const esquecidos = naFicha.filter((k) => !cobertos.has(k) && FORA_DA_PLANILHA[k] == null)
    expect(esquecidos, 'campos no formulário que o teste acima não cobra').toEqual([])
  })

  it('nascimento sai dd/mm/aaaa, e não a data crua do banco', () => {
    // Mesma razão da admissão: montar um Date a partir de 'AAAA-MM-DD' traz o
    // fuso de volta, e o dia 1º vira dia 30 do mês anterior.
    const { linhas } = linhaCheia()
    expect(linhas[1][coluna(linhas, 'Nascimento')]?.value).toBe('02/05/1990')
  })

  it('saúde, família e cultura não saem sem alguém pedir', () => {
    /*
     * Restrição alimentar, medicação e recomendação médica são o dado mais
     * sensível da ficha inteira — mais que o salário. O arquivo sai do portal e
     * vira anexo de e-mail; nada disso pode ir junto por inércia.
     */
    const { linhas } = planilha(['contato', 'contrato', 'bancario'], [ZE])
    for (const header of ['Medicação', 'Restrição alimentar', 'Recomendação médica', 'Hobbys']) {
      expect(coluna(linhas, header), header).toBe(-1)
    }
  })

  it('cidade não sai duas vezes quando Contato e Endereço vão juntos', () => {
    // Os dois blocos a declaram, porque cada um precisa fazer sentido sozinho.
    const { linhas } = planilha(['contato', 'endereco'], [ZE])
    const cidades = linhas[0].filter((c) => c?.value === 'Cidade')
    expect(cidades).toHaveLength(1)
  })
})

describe('o nome do arquivo', () => {
  it('diz a data, para dois relatórios não se confundirem na pasta', () => {
    expect(nomeDoArquivo(recorte(), HOJE)).toBe('prestadores_ativos_2026-08-24.xlsx')
  })

  it('carrega o recorte, senão a planilha do Comercial parece a da empresa toda', () => {
    expect(nomeDoArquivo(recorte({ setor: 'Sucesso do Cliente' }), HOJE)).toBe(
      'prestadores_ativos_sucesso-do-cliente_2026-08-24.xlsx',
    )
  })

  it('tira acento e espaço, porque o nome vira arquivo em qualquer sistema', () => {
    expect(nomeDoArquivo(recorte({ setor: 'Pedagógico' }), HOJE)).toBe(
      'prestadores_ativos_pedagogico_2026-08-24.xlsx',
    )
  })

  it('com mais de um filtro, não vira um nome de arquivo ilegível', () => {
    const nome = nomeDoArquivo(recorte({ setor: 'Comercial', cargo: 'Consultora', papel: 'lider' }), HOJE)
    expect(nome).toBe('prestadores_ativos_filtrado_2026-08-24.xlsx')
  })
})
