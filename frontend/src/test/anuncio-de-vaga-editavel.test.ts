import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '../../../backend/src/types'
import { bancoFalso, linhasDe, povoar } from './bancoFalso'

vi.mock('../../../backend/src/config/supabaseAdmin', () => ({ supabaseAdmin: bancoFalso }))

const { criarJd, editarJd } = await import('../../../backend/src/modules/jd/jd.service')

const rh = {
  id: 'rh-1',
  email: 'rh@brl',
  papel: 'rh',
  funcao: null,
  setor: null,
  senhaProvisoria: false,
  saidaPendente: false,
} as AuthUser

const ANUNCIO = 'Vem ser gente da BRL: estamos procurando uma pessoa para o time de Dados.'

beforeEach(() => {
  povoar({
    job_descriptions: [
      {
        id: 'jd-1',
        cargo: 'Analista de Dados',
        dept: 'Tecnologia',
        missao: 'Transformar dado em decisão.',
        perfil_comp: 'Curiosidade',
        perfil_tec: 'SQL',
        anuncio: ANUNCIO,
        metas: [],
        escolaridade: [],
        conhecimentos: [],
        dia_a_dia: [],
        ordem: 0,
      },
    ],
  })
})

function gravado() {
  return linhasDe('job_descriptions').find((linha) => linha.id === 'jd-1')
}

describe('o anúncio da vaga, quando o RH reescreve o texto', () => {
  it('guarda o texto que o RH escreveu, e é ele que a tela passa a mostrar', async () => {
    await editarJd('jd-1', { anuncio: 'Outro texto, escrito à mão pelo RH.' })

    expect(gravado()?.anuncio).toBe('Outro texto, escrito à mão pelo RH.')
  })

  it('apara o texto antes de gravar, como os outros campos longos da descrição', async () => {
    await editarJd('jd-1', { anuncio: '  Texto com sobra nas pontas.  ' })

    expect(gravado()?.anuncio).toBe('Texto com sobra nas pontas.')
  })

  it('campo esvaziado volta ao texto padrão, sem precisar de coluna de flag', async () => {
    await editarJd('jd-1', { anuncio: '' })

    expect(gravado()?.anuncio).toBeNull()
  })

  it('campo com só espaços também volta ao texto padrão', async () => {
    await editarJd('jd-1', { anuncio: '     ' })

    expect(gravado()?.anuncio).toBeNull()
  })

  it('anúncio ausente do body não apaga o que já estava gravado', async () => {
    await editarJd('jd-1', { missao: 'Outra missão.' })

    expect(gravado()?.anuncio).toBe(ANUNCIO)
  })

  it('vaga nova já pode nascer com o anúncio escrito à mão', async () => {
    const criada = await criarJd(rh, { cargo: 'Pessoa de Produto', anuncio: ANUNCIO })

    expect(criada.anuncio).toBe(ANUNCIO)
  })

  it('vaga nova sem anúncio nasce com null, e o texto sai do Job Description', async () => {
    const criada = await criarJd(rh, { cargo: 'Pessoa de Produto' })

    expect(criada.anuncio ?? null).toBeNull()
  })
})
