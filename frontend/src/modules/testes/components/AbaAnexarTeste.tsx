import { useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import { Paperclip, Save } from 'lucide-react'
import { Block } from '../../../shared/components/Block'
import { Button } from '../../../shared/components/Button'
import { CampoArquivos } from '../../../shared/components/CampoArquivos'
import { Field } from '../../../shared/components/Field'
import { RestrictedBadge } from '../../../shared/components/Pill'
import { Select } from '../../../shared/components/Select'
import { apiFetch } from '../../../shared/services/api'
import { comprimirImagem } from '../../../shared/lib/imagem'
import { ROTULO_ANEXAVEL, TESTES_ANEXAVEIS } from '../lib'
import type { PerfilResumo, TesteAnexavel } from '../lib'
import { TestesAnexados } from './TestesAnexados'

/**
 * O RH anexa o relatório de um teste comportamental feito FORA do portal.
 *
 * Escolhe o colaborador e o teste (IBC, DISC, MBTI ou QE) e sobe o relatório — o
 * PDF ou as imagens da plataforma. Só isso: desde 07/10/2026 não se digita mais
 * percentual nenhum. O anexo não vira resultado nem entra no compilado; é a
 * base da análise comportamental no PDI da pessoa (0110).
 */

/** Espelha `ANEXO_TESTE_MAX` do backend — aqui só para avisar antes de subir. */
const ANEXO_MAX = 10 * 1024 * 1024

interface Props {
  /** Leitura direta: o RLS dá ao RH o cadastro inteiro. */
  perfis: PerfilResumo[]
  avisar: (msg: string) => void
}

export default function AbaAnexarTeste({ perfis, avisar }: Props) {
  const [pessoaId, setPessoaId] = useState('')
  const [teste, setTeste] = useState<TesteAnexavel>('perfil')
  const [arquivos, setArquivos] = useState<File[]>([])
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  /** Sobe a cada envio: a lista de anexos abaixo é pedida de novo. */
  const [versao, setVersao] = useState(0)

  const nome = perfis.find((p) => p.id === pessoaId)?.nome ?? 'o colaborador'

  async function enviar() {
    setErro('')
    if (!pessoaId) {
      setErro('Escolha o colaborador.')
      return
    }
    if (arquivos.length === 0) {
      setErro('Escolha o relatório do teste (PDF, PNG ou JPG).')
      return
    }
    const grande = arquivos.find((a) => a.size > ANEXO_MAX)
    if (grande != null) {
      setErro(`"${grande.name}" é grande demais. O tamanho máximo é 10 MB.`)
      return
    }

    // Um arquivo por requisição, como o backend recebe. Se um falhar, os que já
    // subiram ficam — e o erro diz qual parou.
    setEnviando(true)
    let enviados = 0
    try {
      for (const arquivo of arquivos) {
        const corpo = new FormData()
        corpo.append('user_id', pessoaId)
        corpo.append('teste', teste)
        corpo.append('arquivo', await comprimirImagem(arquivo, { tipo: 'image/jpeg' }))
        try {
          await apiFetch('/api/testes/anexos', { method: 'POST', body: corpo })
        } catch (e) {
          const motivo = e instanceof Error ? e.message : 'Não foi possível anexar.'
          setErro(`"${arquivo.name}": ${motivo}`)
          return
        }
        enviados += 1
      }
      avisar(
        enviados === 1
          ? `Teste anexado. Ele já aparece no PDI de ${nome}.`
          : `${enviados} arquivos anexados. Eles já aparecem no PDI de ${nome}.`,
      )
      setArquivos([])
    } finally {
      setEnviando(false)
      if (enviados > 0) setVersao((v) => v + 1)
    }
  }

  return (
    <Block
      number={<Paperclip size={15} />}
      title="Anexar teste de um colaborador"
      subtitle="Para testes feitos fora do portal: o relatório fica guardado e é a base da análise comportamental no PDI"
      headerRight={<RestrictedBadge>Visão do RH</RestrictedBadge>}
    >
      <div className="grid">
        <Field label="Colaborador" htmlFor="anexo-colaborador">
          <Select
            id="anexo-colaborador"
            value={pessoaId}
            onChange={(valor) => {
              setPessoaId(valor)
              setErro('')
            }}
            opcoes={perfis.map((p) => ({ valor: p.id, label: rotuloDoColaborador(p) }))}
            placeholder="Escolha…"
            buscavel
            placeholderDaBusca="Pesquisar pelo nome…"
            vazioDaBusca="Nenhum colaborador com esse nome."
            disabled={enviando}
          />
        </Field>
        <Field
          label="Relatório do teste"
          htmlFor="anexo-arquivo"
          hint="· PDF, PNG ou JPG, até 10 MB cada — pode escolher várias imagens"
        >
          <CampoArquivos
            id="anexo-arquivo"
            accept="application/pdf,image/png,image/jpeg"
            arquivos={arquivos}
            onAdicionar={(novos) => setArquivos((atuais) => [...atuais, ...novos])}
            onRemover={(indice) => setArquivos((atuais) => atuais.filter((_, i) => i !== indice))}
            rotulo="Anexar arquivos"
            disabled={enviando}
          />
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label>Teste</label>
        <div className="seg">
          {TESTES_ANEXAVEIS.map((t) => (
            <label key={t}>
              <input
                type="radio"
                name="anexo-teste"
                value={t}
                checked={teste === t}
                onChange={() => setTeste(t)}
              />
              <span>{ROTULO_ANEXAVEL[t]}</span>
            </label>
          ))}
        </div>
      </div>

      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
          <Save size={16} /> {enviando ? 'Salvando…' : 'Salvar'}
        </Button>
      </div>

      {pessoaId !== '' && (
        <div style={{ marginTop: 22 }}>
          <p className="comp-title">Já anexados para {nome}</p>
          <TestesAnexados
            userId={pessoaId}
            versao={versao}
            podeRemover
            vazio="Nenhum teste anexado ainda."
            avisar={avisar}
          />
        </div>
      )}

      <p className="priv-note">
        Os testes anexados não entram no compilado. Ficam no PDI do colaborador, visíveis para ele,
        o líder direto e o RH/C-Level.
      </p>
    </Block>
  )
}
