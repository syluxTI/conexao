import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { Esqueleto, GrupoDeEsqueleto } from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { apiFetch } from '../../../shared/services/api'
import { supabase } from '../../../shared/services/supabaseClient'
import { useAuth } from '../../auth/useAuth'
import { Abertura, Moldura, Questionario } from '../../saida-form/telas'
import { paragrafosDaMensagem } from '../../saida-form/lib'
import type { PerguntaSaida } from '../../saida-form/lib'
import { estaNoAlvo, pesquisaExpirada } from '../lib'
import type { Pergunta, Pesquisa } from '../lib'

/**
 * O FORMULÁRIO DE UMA PESQUISA DA EMPRESA — a outra ponta do "Link de
 * formulário" que o RH dispara por e-mail.
 *
 * Rota `/formulario/:id`, DENTRO do ProtectedRoute e FORA do AppLayout. As duas
 * decisões têm motivo:
 *
 *   • DENTRO: quem responde precisa estar logado. É isso que torna o link
 *     seguro sem token nenhum — ele é o mesmo para os trinta destinatários, e
 *     quem identifica a resposta é a sessão de quem abriu, conferida de novo no
 *     backend (`responderPesquisa`).
 *   • FORA DO LAYOUT: o e-mail trouxe a pessoa para RESPONDER. Sidebar e topbar
 *     ao redor convidam a clicar em outra coisa antes da primeira pergunta — e
 *     convidam quem não é do portal no dia a dia a se perder nele.
 *
 * ⚠️ A LEITURA É PELO SUPABASE, NÃO PELO BACKEND, e isto é o oposto do que o
 * formulário de saída faz. Lá o questionário SÓ existe depois de o servidor
 * validar um token de uso único; aqui as duas tabelas já são legíveis por
 * qualquer autenticado pelo RLS da 0011 (`pesquisas` e `pesquisa_perguntas`,
 * `using (true)`), e `pesquisa_respostas` só devolve as próprias. Uma rota de
 * leitura nova não acrescentaria defesa nenhuma — só uma segunda definição de
 * "o que é esta pesquisa" para divergir da primeira.
 *
 * O QUE ESTA TELA NÃO DECIDE: quem pode gravar. As quatro recusas abaixo
 * (encerrada, expirada, outro setor, já respondida) existem para a pessoa não
 * preencher catorze perguntas e levar um 400 no fim. Quem recusa de verdade é
 * `responderPesquisa`, com as mesmas quatro regras — e é lá que elas valem.
 */

type Fase = 'carregando' | 'indisponivel' | 'abertura' | 'questionario' | 'agradecimento'

export default function ResponderFormularioPage() {
  const { id = '' } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { profile, session } = useAuth()

  const [fase, setFase] = useState<Fase>('carregando')
  const [pesquisa, setPesquisa] = useState<Pesquisa | null>(null)
  const [perguntas, setPerguntas] = useState<Pergunta[]>([])
  /** A lista da pergunta "Colaboradores" (0142); null = a pesquisa não tem uma. */
  const [colaboradores, setColaboradores] = useState<
    { id: string; nome: string | null; setor: string | null }[] | null
  >(null)
  const [erro, setErro] = useState('')

  useDocumentTitle(pesquisa?.nome ?? 'Formulário')

  const meuId = session?.user.id ?? ''

  useEffect(() => {
    let vivo = true
    if (meuId === '') return
    void (async () => {
      const [{ data: dataPesquisa }, { data: dataPerguntas }, { data: minhas }] = await Promise.all(
        [
          supabase.from('pesquisas').select('*').eq('id', id).maybeSingle(),
          supabase
            .from('pesquisa_perguntas')
            .select('*')
            .eq('pesquisa_id', id)
            .order('ordem', { ascending: true }),
          supabase
            .from('pesquisa_respostas')
            .select('id')
            .eq('pesquisa_id', id)
            .eq('user_id', meuId),
        ],
      )
      if (!vivo) return

      const p = dataPesquisa as Pesquisa | null
      if (p == null) {
        setErro('Este formulário não existe mais. Confira o link com o RH.')
        setFase('indisponivel')
        return
      }
      setPesquisa(p)

      if (p.status !== 'ativa') {
        setErro('Esta pesquisa foi encerrada e não aceita mais respostas.')
        setFase('indisponivel')
        return
      }
      if (pesquisaExpirada(p)) {
        setErro('O prazo desta pesquisa terminou e ela não aceita mais respostas.')
        setFase('indisponivel')
        return
      }
      if (!estaNoAlvo(p, profile?.setor ?? null)) {
        setErro('Esta pesquisa é de outro setor. Se acha que é engano, fale com o RH.')
        setFase('indisponivel')
        return
      }
      if ((minhas ?? []).length > 0) {
        // Não é erro: é a pessoa voltando ao link depois de já ter respondido.
        // A tela de agradecimento diz isso melhor do que uma caixa vermelha.
        setFase('agradecimento')
        return
      }

      const lista = (dataPerguntas ?? []) as Pergunta[]
      // A pergunta "Colaboradores" precisa da lista de ativos, e ela vem do
      // servidor: o RLS de `profiles` não mostra a um colaborador quem não é do
      // time dele. Sem a lista, a pergunta fica pulada com aviso — não trava o resto.
      if (lista.some((q) => q.tipo === 'colaborador')) {
        try {
          const r = await apiFetch<{ colaboradores: { id: string; nome: string | null; setor: string | null }[] }>(
            `/api/pesquisas/${id}/colaboradores`,
          )
          if (!vivo) return
          setColaboradores(r.colaboradores)
        } catch {
          if (!vivo) return
          setColaboradores(null)
        }
      }
      setPerguntas(lista)
      const abertura = (p.mensagem_inicial ?? '').trim()
      setFase(abertura === '' ? 'questionario' : 'abertura')
    })()
    return () => {
      vivo = false
    }
  }, [id, meuId, profile?.setor])

  const primeiroNome = (profile?.nome ?? '').trim().split(/\s+/)[0] || 'tudo bem'

  if (fase === 'carregando') {
    return (
      <Moldura>
        <GrupoDeEsqueleto rotulo="Abrindo o formulário…" className="skel-pilha">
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
        <h2 className="sf-titulo">Formulário indisponível</h2>
        <p className="sf-info">{erro}</p>
        <button type="button" className="sf-secundario" onClick={() => navigate('/')}>
          Ir para o portal
        </button>
      </Moldura>
    )
  }

  if (fase === 'agradecimento') {
    /*
     * A DESPEDIDA DESTA TELA NÃO É A `Agradecimento` do módulo da saída, e não
     * por estilo: aquela tem o botão que ENCERRA O ACESSO da pessoa ao portal.
     * Aqui quem respondeu continua trabalhando amanhã — o que ela precisa é de
     * um caminho de volta para o portal, não de uma porta que se tranca.
     */
    const paragrafos = paragrafosDaMensagem(pesquisa?.mensagem_final ?? null)
    return (
      <Moldura>
        <div className="sf-coracao">
          <CheckCircle2 size={26} />
        </div>
        <h2 className="sf-titulo">Obrigado, {primeiroNome}</h2>
        {paragrafos.length > 0 ? (
          paragrafos.map((p, i) => (
            <p className="sf-info" key={i}>
              {p}
            </p>
          ))
        ) : (
          <p className="sf-info">
            As suas respostas chegaram ao RH. Cada pessoa responde uma vez só — não é preciso
            preencher de novo.
          </p>
        )}
        <button type="button" className="sf-principal" onClick={() => navigate('/')}>
          Ir para o portal
        </button>
      </Moldura>
    )
  }

  if (fase === 'abertura') {
    return (
      <Moldura>
        <Abertura
          primeiroNome={primeiroNome}
          mensagem={pesquisa?.mensagem_inicial ?? ''}
          perguntas={perguntas.length}
          obrigatorias="marcadas"
          aoComecar={() => setFase('questionario')}
        />
      </Moldura>
    )
  }

  return (
    <Moldura>
      {/*
       * `h1`, e não `h2`: o enunciado da pergunta JÁ é um `h2` (`.sf-enunciado`),
       * e dois `h2` irmãos — um deles o nome do formulário, o outro a pergunta
       * — deixam quem navega por cabeçalho sem saber qual é o título da tela.
       * A classe é a mesma; `.sf-titulo` não olha a tag.
       */}
      <h1 className="sf-titulo">{pesquisa?.nome}</h1>
      <Questionario
        /* `/api/pesquisas/<id>/responder` é a rota que já existia para quem
           responde a si mesmo — o mesmo corpo `{ itens }` das duas portas da
           saída. Reaproveitar a tela não exigiu rota nova nenhuma. */
        rotaBase={`/api/pesquisas/${id}`}
        perguntas={perguntas as PerguntaSaida[]}
        /* O editor do RH marca pergunta a pergunta (0113). Cobrar as que ele
           deixou opcionais faria a marca não significar nada — e é a diferença
           desta tela para a entrevista de saída, onde não se pula nenhuma. */
        obrigatorias="marcadas"
        colaboradores={colaboradores}
        aoConcluir={() => setFase('agradecimento')}
      />
    </Moldura>
  )
}
