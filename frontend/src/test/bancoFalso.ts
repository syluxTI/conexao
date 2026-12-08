export type Linha = Record<string, unknown>

export type Tabelas = Record<string, Linha[]>

export const tabelas: Tabelas = {}

export interface Assinatura {
  bucket: string
  path: string
  segundos: number
  transform: unknown
}

export const assinaturas: Assinatura[] = []

export function povoar(dados: Tabelas): void {
  for (const nome of Object.keys(tabelas)) delete tabelas[nome]
  for (const [nome, linhas] of Object.entries(dados)) {
    tabelas[nome] = linhas.map((linha) => ({ ...linha }))
  }
  assinaturas.length = 0
}

export function linhasDe(nome: string): Linha[] {
  return tabelas[nome] ?? []
}

interface Resultado {
  data: Linha[] | null
  error: unknown
}

function consulta(nome: string) {
  const filtros: ((linha: Linha) => boolean)[] = []
  let patch: Linha | null = null
  let novas: Linha[] | null = null
  let apagar = false

  function selecionadas(): Linha[] {
    return linhasDe(nome).filter((linha) => filtros.every((filtro) => filtro(linha)))
  }

  function executar(): Resultado {
    if (novas != null) {
      const criadas = novas.map((linha) => ({ ...linha }))
      tabelas[nome] = [...linhasDe(nome), ...criadas]
      return { data: criadas.map((linha) => ({ ...linha })), error: null }
    }
    const achadas = selecionadas()
    if (patch != null) {
      for (const linha of achadas) Object.assign(linha, patch)
    }
    if (apagar) {
      tabelas[nome] = linhasDe(nome).filter((linha) => !achadas.includes(linha))
    }
    return { data: achadas.map((linha) => ({ ...linha })), error: null }
  }

  const q = {
    select: () => q,
    insert: (valores: Linha | Linha[]) => {
      novas = Array.isArray(valores) ? valores : [valores]
      return q
    },
    upsert: (valores: Linha | Linha[]) => {
      novas = Array.isArray(valores) ? valores : [valores]
      return q
    },
    update: (valores: Linha) => {
      patch = valores
      return q
    },
    delete: () => {
      apagar = true
      return q
    },
    eq: (coluna: string, valor: unknown) => {
      filtros.push((linha) => linha[coluna] === valor)
      return q
    },
    neq: (coluna: string, valor: unknown) => {
      filtros.push((linha) => linha[coluna] !== valor)
      return q
    },
    is: (coluna: string, valor: unknown) => {
      filtros.push((linha) => (linha[coluna] ?? null) === valor)
      return q
    },
    not: (coluna: string, _operador: string, valor: unknown) => {
      filtros.push((linha) => (linha[coluna] ?? null) !== valor)
      return q
    },
    order: () => q,
    limit: () => q,
    maybeSingle: () => Promise.resolve({ data: executar().data?.[0] ?? null, error: null }),
    single: () => Promise.resolve({ data: executar().data?.[0] ?? null, error: null }),
    then: <T>(
      ok: (resultado: Resultado) => T,
      falhou?: (erro: unknown) => T,
    ): Promise<T> => Promise.resolve(executar()).then(ok, falhou),
  }

  return q
}

export const bancoFalso = {
  from: (nome: string) => consulta(nome),
  storage: {
    from: (bucket: string) => ({
      createSignedUrl: (
        path: string,
        segundos: number,
        opcoes?: { transform?: unknown },
      ): Promise<{ data: { signedUrl: string } | null; error: unknown }> => {
        assinaturas.push({ bucket, path, segundos, transform: opcoes?.transform })
        const recorte = opcoes?.transform == null ? 'object' : 'render/image'
        return Promise.resolve({
          data: { signedUrl: `https://s/${recorte}/sign/${bucket}/${path}?token=t` },
          error: null,
        })
      },
    }),
  },
}
