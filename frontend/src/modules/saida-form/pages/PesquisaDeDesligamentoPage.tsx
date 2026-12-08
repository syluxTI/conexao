import { useEffect, useState } from 'react'
import { Esqueleto, GrupoDeEsqueleto } from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { Abertura, Agradecimento, Encerrado, Moldura, Questionario } from '../telas'
import type { Questionario as DadosDoQuestionario } from '../telas'

/**
 * A PESQUISA DE QUEM JÁ ESTÁ DESLIGADO — rota /pesquisa-de-desligamento, DENTRO
 * do ProtectedRoute (a pessoa tem sessão) e FORA do AppLayout (não há mais
 * portal para ela: sem sidebar, sem topbar, nenhum link para clicar).
 *
 * É a outra porta da mesma entrevista do link de saída (0117). Quem chega aqui
 * foi desligado pela ficha do Cadastro e entrou com o login de sempre; o
 * `ProtectedRoute` a trouxe para cá e não deixa sair enquanto `saida_pendente`
 * for verdadeiro. Daqui em diante o caminho é o do link, menos o login:
 *
 *   1. ABERTURA, o recado do RH — só quando ele existe (0103).
 *   2. QUESTIONÁRIO, uma pergunta por vez.
 *   3. AGRADECIMENTO, com as respostas já gravadas.
 *   4. "Ok, obrigado" — e é aqui, só aqui, que o acesso acaba de vez: o backend
 *      troca a senha e bane a conta, e a página encerra a sessão.
 *
 * ⚠️ A ORDEM É A MESMA DO LINK, pelo mesmo motivo: gravar as respostas depois
 * de revogar o acesso seria escrever em nome de uma conta que já não existe
 * para o portal. E quem fecha o navegador no agradecimento volta a cair aqui
 * no próximo login — a pendência só some no encerramento.
 */

type Fase = 'carregando' | 'indisponivel' | 'abertura' | 'questionario' | 'agradecimento' | 'encerrado'

/** O que `/api/saida-form/minha` devolve: o questionário, mais o nome de quem responde. */
interface MinhaSaida extends DadosDoQuestionario {
  primeiro_nome: string
}

const ROTA_BASE = '/api/saida-form/minha'

export default function PesquisaDeDesligamentoPage() {
  useDocumentTitle('Pesquisa de desligamento')
  const { signOut } = useAuth()

  const [fase, setFase] = useState<Fase>('carregando')
  const [dados, setDados] = useState<MinhaSaida | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let vivo = true
    void (async () => {
      try {
        const resposta = await apiFetch<MinhaSaida>(ROTA_BASE)
        if (!vivo) return
        setDados(resposta)
        // Quem já respondeu e voltou cai direto no agradecimento: o que falta
        // para essa pessoa é só o último clique. Sem mensagem de abertura, a
        // tela intermediária não existe.
        const abertura = (resposta.formulario.mensagem_inicial ?? '').trim()
        if (resposta.respondido) setFase('agradecimento')
        else setFase(abertura === '' ? 'questionario' : 'abertura')
      } catch (e) {
        if (!vivo) return
        setErro(e instanceof Error ? e.message : 'Não foi possível abrir a pesquisa.')
        setFase('indisponivel')
      }
    })()
    return () => {
      vivo = false
    }
  }, [])

  if (fase === 'carregando') {
    return (
      <Moldura>
        <GrupoDeEsqueleto rotulo="Abrindo a sua pesquisa…" className="skel-pilha">
          <Esqueleto altura={20} largura="60%" />
          <Esqueleto altura={56} radius={10} />
          <Esqueleto altura={56} radius={10} />
          <Esqueleto altura={42} radius={10} />
        </GrupoDeEsqueleto>
      </Moldura>
    )
  }

  if (fase === 'indisponivel') {
    return (
      <Moldura>
        <h2 className="sf-titulo">Pesquisa indisponível</h2>
        <p className="sf-info">{erro}</p>
        <button type="button" className="sf-secundario" onClick={() => void signOut()}>
          Sair desta conta
        </button>
      </Moldura>
    )
  }

  if (fase === 'encerrado') return <Encerrado />

  const primeiroNome = dados?.primeiro_nome ?? ''

  if (fase === 'abertura') {
    return (
      <Moldura>
        <Abertura
          primeiroNome={primeiroNome}
          mensagem={dados?.formulario.mensagem_inicial ?? ''}
          perguntas={dados?.perguntas.length ?? 0}
          aoComecar={() => setFase('questionario')}
        />
      </Moldura>
    )
  }

  if (fase === 'agradecimento') {
    return (
      <Moldura>
        <Agradecimento
          rotaBase={ROTA_BASE}
          primeiroNome={primeiroNome}
          mensagem={dados?.formulario.mensagem_final ?? ''}
          /* Chamado DEPOIS de o encerramento ter respondido: sair antes faria a
             chamada que revoga o acesso partir sem token, e a conta ficaria de
             pé com a pessoa presa nesta tela a cada login. */
          aoEncerrar={async () => {
            await signOut()
            setFase('encerrado')
          }}
        />
      </Moldura>
    )
  }

  return (
    <Moldura>
      <Questionario
        rotaBase={ROTA_BASE}
        perguntas={dados?.perguntas ?? []}
        aoConcluir={() => setFase('agradecimento')}
      />
    </Moldura>
  )
}
