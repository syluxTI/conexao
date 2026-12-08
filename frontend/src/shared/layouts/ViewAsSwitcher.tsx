import { Select } from '../components'
import { VISAO_LABEL, opcoesDeVisao } from '../lib/roles'
import { LARGURA_VER_COMO_LADO_A_LADO, useTelaEstreita } from '../lib/useTelaEstreita'
import { useAuth } from '../../modules/auth/useAuth'

/**
 * Seletor de VISÃO: qual tela desenhar.
 *
 * Dois usos, um componente só. Para o RH é a prévia "ver como", cosmética. Para
 * quem tem função específica é o acesso a mais que ela tem para trabalhar com
 * pagamento — e esse também é cosmético, porque a concessão está gravada em
 * `funcao_especifica` e vale com ou sem seleção. Nos dois casos o backend e o
 * RLS respondem pelo papel e pela função verdadeiros do usuário logado.
 *
 * Uma opção só = nada a escolher, e o seletor some. É o caso da maioria.
 *
 * DUAS FORMAS, E É A LARGURA QUE DECIDE QUAL:
 *
 *   PÍLULAS lado a lado, com as sete visões à vista, enquanto a barra tem
 *   espaço para elas sem apertar a migalha nem o chip da conta. É a forma boa:
 *   lê-se as opções e a escolhida de uma vez, sem abrir nada.
 *   LISTA SUSPENSA quando não tem. Sete pílulas em fileira `nowrap` foi o que
 *   quebrava a barra antes — o que não cabe num flex não quebra linha: vaza, e
 *   empurra a página inteira para o lado.
 *
 * Quem decide é `matchMedia`, e não o CSS, de propósito: as duas formas são
 * CONTROLES DE FORMULÁRIO. Renderizar as duas e esconder uma com
 * `display: none` deixaria no DOM dois controles com o mesmo rótulo, ambos
 * alcançáveis pelo teclado e anunciados pelo leitor de tela — um deles
 * invisível.
 */
export function ViewAsSwitcher() {
  const { realRole, role, viewAsRole, setViewAs } = useAuth()
  // O hook pergunta `max-width`, então o corte é o pixel ANTERIOR ao ponto em
  // que as pílulas passam a caber.
  const estreita = useTelaEstreita(LARGURA_VER_COMO_LADO_A_LADO - 1)

  const opcoes = opcoesDeVisao(realRole)
  if (opcoes.length < 2) return null

  /*
   * PRÉVIA EM CURSO é um estado, não uma preferência — e é o que justifica a
   * marca amarela e a classe.
   *
   * Amarela porque a pílula "Visualizando como" saiu da barra: sem nenhuma
   * marca, um RH que esqueceu a prévia ligada lê o portal inteiro como se
   * fosse o dele. A marca é o aviso, no lugar onde se desliga.
   *
   * E a classe porque no telefone de pé o seletor só cabe quando é a ÚNICA
   * saída: a prévia mora no `sessionStorage` DA ABA, então, ligada ali, não há
   * outro caminho de volta — nem recarregar resolve. Sem prévia, ele é
   * ferramenta de conferência e o CSS o esconde. Ver a faixa dos 560px.
   */
  const emPrevia = viewAsRole != null
  const rotuloDoGrupo = 'Ver a interface como outro papel'

  return (
    <div className={emPrevia ? 'view-as em-previa' : 'view-as'}>
      {/* Fora do controle, e não dentro como placeholder: nunca há "nada
          escolhido" (há sempre uma visão em curso), e sem o rótulo o campo
          diria só "RH" — que é um estado, não uma pergunta. O CSS o esconde
          quando a barra aperta; aí o rótulo acessível do controle responde. */}
      <span className="va-label" aria-hidden="true">
        Ver como
      </span>

      {estreita ? (
        <Select
          className="va-select"
          aria-label={rotuloDoGrupo}
          value={role ?? ''}
          onChange={(v) => {
            // Confere contra as PRÓPRIAS opções, e não só contra o tipo: é o
            // mesmo que `setViewAs` exige, e assim a conferência mora ao lado
            // da lista que a produziu.
            const escolhida = opcoes.find((o) => o === v)
            if (escolhida != null) setViewAs(escolhida)
          }}
          opcoes={opcoes.map((v) => ({ valor: v, label: VISAO_LABEL[v] }))}
        />
      ) : (
        /* Rádios de verdade, com um `name` só: é escolha exclusiva, e a
           navegação por setas dentro do grupo vem do navegador de graça. A
           pílula é o `<span>` ao lado do rádio; o `input` fica invisível por
           `opacity`, nunca por `display: none` — que o tiraria da ordem de
           tabulação e mataria justamente o que ele está aqui para dar. */
        <div className="va-pilulas" role="group" aria-label={rotuloDoGrupo}>
          {opcoes.map((v) => (
            <label key={v}>
              <input
                type="radio"
                name="view-as-role"
                value={v}
                checked={role === v}
                onChange={() => setViewAs(v)}
              />
              <span>{VISAO_LABEL[v]}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
