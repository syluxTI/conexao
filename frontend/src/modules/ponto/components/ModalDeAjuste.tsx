import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button, Field, Modal } from '../../../shared/components'
import { apiFetch } from '../../../shared/services/api'
import { diaPorExtenso, formatarMinutos, minutosDosPares, papelDaMarcacao } from '../lib'
import type { AjustePonto, DiaDoEspelho } from '../lib'

/**
 * O AJUSTE DE UM DIA — o mesmo formulário para quem pede e para o RH.
 *
 * Não se edita uma batida: ela é o registro original e não muda. Corrigir é
 * DESCONSIDERAR a errada e INCLUIR a certa; a tela mostra o dia como vai ficar
 * antes de enviar. Do colaborador, vira pedido pendente; do RH no ponto de
 * outra pessoa (`userId`), entra aprovado.
 *
 * Num dia da folha antiga (lançado pelo RH antes do ponto do colaborador) não
 * há batida para desconsiderar: o ajuste refaz o dia inteiro, incluindo todas
 * as marcações que ficam.
 */
export function ModalDeAjuste({
  registro,
  hojeIso,
  agora,
  userId,
  nome,
  aoFechar,
  aoSalvar,
}: {
  registro: DiaDoEspelho
  hojeIso: string
  /** A hora do servidor, quando a tela a tem — para não incluir marcação no futuro. */
  agora?: string
  /** O RH lançando no ponto de outra pessoa: o ajuste já entra aprovado. */
  userId?: string
  nome?: string | null
  aoFechar: () => void
  aoSalvar: (ajuste: AjustePonto) => void
}) {
  const legado = registro.marcacoes.some((m) => m.origem === 'legado')
  const [fora, setFora] = useState<ReadonlySet<number>>(new Set())
  const [novas, setNovas] = useState<string[]>([])
  const [hora, setHora] = useState('')
  const [justificativa, setJustificativa] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  const ficam = registro.marcacoes.filter((_, i) => !fora.has(i)).map((m) => m.hora)
  const final = [...ficam, ...novas].sort()
  const mudou = fora.size > 0 || novas.length > 0
  const trabalhado = minutosDosPares(final)

  function alternar(i: number) {
    setFora((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(i)) proximo.delete(i)
      else proximo.add(i)
      return proximo
    })
  }

  function incluir() {
    setErro('')
    if (!/^\d{2}:\d{2}$/.test(hora)) {
      setErro('Escolha o horário a incluir.')
      return
    }
    if (final.includes(hora)) {
      setErro(`Já há uma marcação às ${hora} neste dia.`)
      return
    }
    if (registro.data === hojeIso && agora != null && hora > agora) {
      setErro('Não dá para incluir uma marcação num horário que ainda não chegou.')
      return
    }
    setNovas((atual) => [...atual, hora].sort())
    setHora('')
  }

  async function enviar() {
    setErro('')
    setEnviando(true)
    try {
      const corpo = legado
        ? { incluir: final, desconsiderar: [] }
        : {
            incluir: novas,
            desconsiderar: registro.marcacoes.filter((_, i) => fora.has(i)).map((m) => m.id),
          }
      const { ajuste } = await apiFetch<{ ajuste: AjustePonto }>('/api/ponto/ajustes', {
        method: 'POST',
        body: JSON.stringify({ ...corpo, data: registro.data, justificativa, user_id: userId }),
      })
      aoSalvar(ajuste)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar o ajuste.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal
      open
      title={userId != null ? 'Ajustar o ponto' : 'Pedir ajuste de ponto'}
      subtitle={`${nome != null ? `${nome} · ` : ''}${diaPorExtenso(registro.data)}`}
      onClose={aoFechar}
      rolagemInterna
    >
      <p className="flow-note" style={{ marginTop: 0 }}>
        {userId != null
          ? 'O ajuste entra aprovado e fica registrado com a sua justificativa. As batidas originais não mudam: as desconsideradas só deixam de contar.'
          : 'O RH analisa o pedido e responde aqui. As batidas originais não mudam: as que você pedir para desconsiderar só deixam de contar.'}
      </p>

      <h4 className="pt-sub">Marcações do dia</h4>
      {registro.marcacoes.length === 0 ? (
        <p className="flow-note">Nenhuma marcação neste dia.</p>
      ) : (
        <ul className="pt-editar">
          {registro.marcacoes.map((m, i) => (
            <li key={m.id ?? `${m.hora}-${i}`} className={fora.has(i) ? 'fora' : undefined}>
              <span className="pt-papel">{papelDaMarcacao(i)}</span>
              <b>{m.hora}</b>
              {m.origem !== 'registro' && (
                <small>{m.origem === 'ajuste' ? 'incluída por ajuste' : 'lançada pelo RH na folha'}</small>
              )}
              <button type="button" className="pt-alternar" onClick={() => alternar(i)}>
                {fora.has(i) ? 'Manter' : 'Desconsiderar'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {legado && (
        <p className="priv-note">
          Este dia foi lançado pelo RH na folha antiga. O ajuste refaz o dia inteiro com as marcações
          que ficarem.
        </p>
      )}

      <h4 className="pt-sub">Incluir marcação</h4>
      <div className="pt-incluir">
        <input
          type="time"
          aria-label="Horário a incluir"
          value={hora}
          onChange={(e) => setHora(e.target.value)}
        />
        <Button variant="sec" onClick={incluir}>
          <Plus size={16} /> Incluir
        </Button>
      </div>
      {novas.length > 0 && (
        <div className="ponto-chips" style={{ marginTop: 10 }}>
          {novas.map((h) => (
            <span key={h} className="ponto-chip">
              {h}
              <button
                type="button"
                aria-label={`Tirar ${h}`}
                onClick={() => setNovas((atual) => atual.filter((x) => x !== h))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <h4 className="pt-sub">Como o dia fica</h4>
      <p className="pt-final">
        {final.length === 0
          ? 'Sem marcações.'
          : final.map((h, i) => `${papelDaMarcacao(i)} ${h}`).join(' · ')}
        {trabalhado != null && <> — trabalhado {formatarMinutos(trabalhado)}</>}
        {final.length % 2 === 1 && <> (falta uma saída)</>}
      </p>

      <Field label="Justificativa" htmlFor="pt-justificativa" required>
        <textarea
          id="pt-justificativa"
          maxLength={1000}
          placeholder="Ex.: esqueci de registrar a saída; bati duas vezes sem querer."
          value={justificativa}
          onChange={(e) => setJustificativa(e.target.value)}
        />
      </Field>

      {erro !== '' && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="sec" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button
          variant="pri"
          disabled={!mudou || enviando || justificativa.trim().length < 3}
          onClick={() => void enviar()}
        >
          {enviando ? 'Enviando…' : userId != null ? 'Lançar ajuste' : 'Enviar pedido'}
        </Button>
      </div>
    </Modal>
  )
}
