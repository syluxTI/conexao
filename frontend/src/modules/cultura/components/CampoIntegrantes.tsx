import { useMemo, useState } from 'react'
import { EsqueletoDeCards, SmallButton } from '../../../shared/components'
import { integrantesDaSquad, pessoasParaEscolher, type PessoaOrganograma } from '../lib'

/**
 * O que o RH decidiu no campo: seguir o setor, ou a lista `ids`.
 * No modo 'setor', `ids` não é usado — quem aparece vinculado é o setor.
 */
export interface IntegrantesForm {
  modo: 'setor' | 'escolha'
  ids: string[]
}

/**
 * Campo "Integrantes" do modal da squad (RH): vincular e desvincular
 * colaboradores.
 *
 * A lista está SEMPRE à vista, com quem é da squad marcado. Vincular é marcar;
 * desvincular é desmarcar.
 *
 * O padrão é o de sempre — a squad SEGUE O SETOR, pelo Cadastro, e se atualiza
 * sozinha quando alguém entra ou sai dele. A primeira mexida fixa a lista a
 * partir do que estava marcado na tela, e dali em diante quem a mantém é o RH;
 * "Voltar a seguir o setor" desfaz. O campo diz em qual dos dois estados está,
 * porque é isso que decide se o próximo contratado do setor entra sozinho.
 *
 * Fica em `components/` pelo mesmo motivo do `ModalVerSquad`: é o que dá para
 * montar em teste sem arrastar a `CulturaPage` inteira.
 */
export function CampoIntegrantes({
  setor,
  pessoas,
  erro,
  valor,
  onChange,
  emOutraSquad,
}: {
  /** O setor digitado no formulário — o "segue o setor" acompanha a edição. */
  setor: string
  /** A equipe ativa (a do organograma); `null` enquanto não carregou. */
  pessoas: PessoaOrganograma[] | null
  /** Por que o campo não pode ser usado agora; '' quando pode. */
  erro: string
  valor: IntegrantesForm
  onChange: (valor: IntegrantesForm) => void
  /** user_id → squads em que a pessoa já está, sem contar a que se edita. */
  emOutraSquad: ReadonlyMap<string, string[]>
}) {
  const [busca, setBusca] = useState('')
  const doSetor = useMemo(
    () => integrantesDaSquad({ setor }, pessoas ?? [], undefined).map((p) => p.id),
    [setor, pessoas],
  )
  const lista = useMemo(
    () => pessoasParaEscolher(pessoas ?? [], setor, busca),
    [pessoas, setor, busca],
  )
  // O que está marcado na tela: o setor, ou a lista do RH.
  const vinculados = valor.modo === 'setor' ? doSetor : valor.ids
  const marcados = new Set(vinculados)
  const setorDigitado = setor.trim()

  function alternar(id: string) {
    onChange({
      modo: 'escolha',
      ids: marcados.has(id) ? vinculados.filter((x) => x !== id) : [...vinculados, id],
    })
  }

  return (
    <div className="f full" style={{ marginTop: 16 }}>
      <label>
        Integrantes
        <span className="hint">· marque para vincular, desmarque para desvincular</span>
      </label>
      {erro ? (
        <p className="login-err">{erro}</p>
      ) : pessoas == null ? (
        <EsqueletoDeCards quantidade={6} altura={34} minimo={170} rotulo="Carregando as pessoas…" />
      ) : (
        <>
          <div className="squad-int-status">
            <p className="squad-int-nota">
              {valor.modo === 'escolha' ? (
                'Lista escolhida pelo RH: não se atualiza mais sozinha — quem entra no setor é vinculado aqui.'
              ) : setorDigitado === '' ? (
                'Informe o setor: por padrão, a squad reúne quem é dele no Cadastro.'
              ) : (
                <>
                  Segue o setor <b>{setorDigitado}</b> e se atualiza sozinha. Vincular ou
                  desvincular alguém fixa a lista.
                </>
              )}
            </p>
            {valor.modo === 'escolha' && (
              <SmallButton
                type="button"
                tone="neutral"
                onClick={() => onChange({ modo: 'setor', ids: [] })}
              >
                Voltar a seguir o setor
              </SmallButton>
            )}
          </div>
          <div className="squad-int-barra">
            <input
              type="search"
              aria-label="Buscar colaborador"
              placeholder="Buscar por nome, cargo ou setor"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            <span className="squad-int-conta">
              {vinculados.length}{' '}
              {vinculados.length === 1 ? 'integrante vinculado' : 'integrantes vinculados'}
            </span>
          </div>
          <div className="squad-int-lista">
            {lista.length === 0 && <p className="squad-int-nota">Ninguém encontrado.</p>}
            {lista.map((p) => {
              const outras = emOutraSquad.get(p.id) ?? []
              const detalhe = [p.cargo, p.setor].filter(Boolean).join(' · ')
              return (
                <label key={p.id} className="squad-int-item">
                  <input
                    type="checkbox"
                    checked={marcados.has(p.id)}
                    onChange={() => alternar(p.id)}
                  />
                  {/* Os espaços entre os pedaços são para o leitor de tela:
                      sem eles o nome acessível sai "Ana SouzaVendedora". */}
                  <span className="squad-int-quem">
                    <b>{p.nome ?? 'Sem nome'}</b>{' '}
                    {detalhe !== '' && <small>{detalhe}</small>}
                  </span>{' '}
                  {outras.length > 0 && (
                    <span className="squad-int-outra">em {outras.join(', ')}</span>
                  )}
                </label>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
