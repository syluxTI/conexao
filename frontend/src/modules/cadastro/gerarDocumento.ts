import contratoUrl from './modelos/contrato.docx?url'
import distratoUrl from './modelos/distrato.docx?url'
import minimoUrl from './modelos/minimo.docx?url'
import ndaUrl from './modelos/nda.docx?url'
import recessoUrl from './modelos/recesso.docx?url'
import { preencherDocx } from '../../shared/lib/docx'
import { apiFetch } from '../../shared/services/api'
import { hojeIso } from './lib'
import type { Desligamento, Ficha, Prestador } from './lib'
import {
  nomeBaseDoArquivo,
  nomeDoArquivo,
  valoresDoContrato,
  valoresDoDistrato,
  valoresDoNda,
  valoresDoTermo,
} from './documentos'
import type { FormatoDoDocumento, JobDescription, TipoDocumento } from './documentos'
import { abrirJanelaDeImpressao, imprimirDocxNaJanela } from './imprimirDocx'

/**
 * A PARTE COM EFEITO COLATERAL da geração: buscar o modelo, pedir o número,
 * montar o arquivo e entregá-lo ao navegador.
 *
 * Tudo o que dá para testar sem gerar binário mora em `documentos.ts` (os
 * valores) e em `shared/lib/docx.ts` (o motor). Aqui sobra só a costura.
 *
 * OS MODELOS ficam no repositório e entram por `?url`: o Vite os publica como
 * ativo com hash e eles são baixados no clique, não no carregamento do portal.
 * O `.docx` traz o papel timbrado dentro (imagem + cabeçalhos), e é por isso
 * que o caminho é preencher o modelo em vez de desenhar o documento do zero.
 */

const MODELO: Record<TipoDocumento, string> = {
  contrato: contratoUrl,
  nda: ndaUrl,
  distrato: distratoUrl,
  minimo: minimoUrl,
  recesso: recessoUrl,
}

const MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

async function modeloEmBytes(tipo: TipoDocumento): Promise<Uint8Array> {
  const resposta = await fetch(MODELO[tipo])
  if (!resposta.ok) throw new Error('Não foi possível carregar o modelo do documento.')
  return new Uint8Array(await resposta.arrayBuffer())
}

function entregarAoNavegador(bytes: Uint8Array, nome: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: MIME }))
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Revogar na hora cancelaria o download em curso em alguns navegadores.
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}

async function montarDocumento({
  tipo,
  prestador,
  ficha,
  jds,
  desligamento,
}: {
  tipo: TipoDocumento
  prestador: Prestador
  ficha: Ficha | undefined
  jds: JobDescription[]
  desligamento?: Desligamento
}): Promise<Uint8Array> {
  const hoje = hojeIso()

  if (tipo === 'distrato') {
    // Sem a linha de desligamento não há distrato: o documento existe para
    // formalizar uma saída que já aconteceu.
    if (desligamento == null) throw new Error('Não dá para gerar: este prestador não está desligado.')
    const { valores } = valoresDoDistrato({ prestador, ficha, desligamento, hoje })
    return preencherDocx(await modeloEmBytes('distrato'), valores)
  }

  if (tipo === 'minimo' || tipo === 'recesso') {
    // Como o contrato, não pede número ao servidor: os termos não imprimem nenhum.
    const { valores } = valoresDoTermo({ prestador, ficha, hoje })
    return preencherDocx(await modeloEmBytes(tipo), valores)
  }

  if (tipo === 'contrato') {
    /*
     * O contrato NÃO pede número ao servidor. O modelo não imprime nenhum, e
     * amarrar a geração a uma chamada de rede por um dado que não aparece no
     * papel só cria um jeito novo de falhar. A tabela `documentos_gerados`
     * aceita o tipo 'contrato' desde a 0071 — no dia em que o modelo ganhar um
     * `{{NUMERO}}`, é ligar aqui.
     */
    const { valores, listas } = valoresDoContrato({ prestador, ficha, jds, hoje })
    return preencherDocx(await modeloEmBytes('contrato'), valores, listas)
  }

  // O NÚMERO vem do servidor, e não da posição na lista: é ele que vai para o
  // papel assinado e precisa sobreviver a desligamentos (0071). A chamada é
  // idempotente — reemitir devolve o mesmo número.
  const { numero, ano } = await apiFetch<{ numero: number; ano: number }>(
    `/api/cadastro/prestadores/${prestador.id}/documentos/nda`,
    { method: 'POST' },
  )
  const { valores } = valoresDoNda({ prestador, ficha, numero, ano, hoje })
  return preencherDocx(await modeloEmBytes('nda'), valores)
}

export async function gerarDocumento({
  tipo,
  formato = 'docx',
  prestador,
  ficha,
  jds,
  desligamento,
}: {
  tipo: TipoDocumento
  formato?: FormatoDoDocumento
  prestador: Prestador
  ficha: Ficha | undefined
  jds: JobDescription[]
  /** Só o distrato usa. É de lá que saem a data da saída e o mês de pagamento. */
  desligamento?: Desligamento
}): Promise<void> {
  if (formato === 'pdf') {
    const titulo = nomeBaseDoArquivo(tipo, prestador.nome)
    const janela = abrirJanelaDeImpressao(titulo)
    try {
      const bytes = await montarDocumento({ tipo, prestador, ficha, jds, desligamento })
      await imprimirDocxNaJanela(bytes, janela, titulo)
    } catch (e) {
      janela.close()
      throw e
    }
    return
  }

  const bytes = await montarDocumento({ tipo, prestador, ficha, jds, desligamento })
  entregarAoNavegador(bytes, nomeDoArquivo(tipo, prestador.nome))
}
