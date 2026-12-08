import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  AtSign,
  ChevronDown,
  KeyRound,
  Link2,
  Search,
} from 'lucide-react'
import { EsqueletoDeLista, Modal, SmallButton } from '../../shared/components'
import { copiarTexto } from '../../shared/lib/areaDeTransferencia'
import { canon } from '../../shared/lib/ordenacaoDeTabela'
import { apiFetch } from '../../shared/services/api'
import { supabase } from '../../shared/services/supabaseClient'
import { linkDaSaida } from '../saida-form/lib'
import type { PessoaAtiva } from '../saida-form/lib'
import { useAuth } from '../auth/useAuth'
import { EntrevistaDeSaida } from './EntrevistaDeSaida'

/**
 * A LISTA DE DESLIGADOS, com o acesso de saída de cada um (0125).
 *
 * O RH abre, acha a pessoa, clica no nome, e o cartão se expande com os três
 * botões de copiar: link, e-mail e senha. Nada é gerado aqui — o acesso nasce no
 * DESLIGAMENTO (0123, `enviarAcessoDaSaida`) e já vai por e-mail para a pessoa.
 * Esta tela só mostra o que foi mandado, para quando o e-mail não chegou, caiu
 * no spam ou a pessoa apagou.
 *
 * ⚠️ DE ONDE VÊM OS TRÊS VALORES, porque a resposta não é óbvia: de
 * `convites_saida_acesso`, uma tabela que existe SÓ para esta tela. Até a 0125
 * eles não podiam ser relidos — a 0081 guarda o sha256 do token ("o token cru
 * NUNCA é gravado") e a senha vai cifrada para o Auth. O cabeçalho da 0125
 * registra a decisão de passar a guardá-los em claro, o custo disso e as três
 * mitigações. Duas delas aparecem aqui:
 *
 *   • SÓ O RH LÊ. A policy daquela tabela é `current_papel() = 'rh'` — mais
 *     estreita que a de `convites_saida`, que libera 'rh' e 'cfo'. O C-Level
 *     chega nesta aba e enxerga a lista, mas não os valores; a tela diz isso em
 *     vez de mostrar campos vazios.
 *   • A LINHA MORRE COM O ACESSO. Concluir a entrevista, cancelar o acesso ou
 *     reverter o desligamento apagam o que foi guardado. Daí os estados sem
 *     VALOR — "acesso encerrado", "nunca houve" e "só o RH vê" —, que são os
 *     três botões apagados e a frase que os explica.
 *
 * ONDE CADA COISA MORA, e isto é regra de desenho, não arranjo:
 *
 *   • NA LINHA DO CARTÃO, sempre à vista: o selo "Enviado" e o "Cancelar
 *     acesso". São o que o RH decide SEM precisar ver credencial nenhuma — e
 *     cancelar, em particular, não pode exigir abrir um bloco que mostra uma
 *     senha na tela para só então fechar a porta.
 *   • NO BLOCO QUE ABRE, sob um clique: link, e-mail e senha. Credencial não
 *     fica aberta numa lista de dez pessoas — e, fechada, nem no DOM.
 *
 * ⚠️ OS TRÊS BOTÕES APARECEM SEMPRE QUE O CARTÃO ABRE, e isto é uma correção de
 * rota: eles SUMIAM quando não havia valor para copiar.
 *
 * O que desfez aquele desenho foi o banco. No dia seguinte à 0125 havia 61
 * desligados na lista e ZERO linhas em `convites_saida_acesso` — a tabela só é
 * preenchida NO DESLIGAMENTO, e quem saiu antes dela existir nunca teve linha.
 * Resultado: o RH abria cartão atrás de cartão e não encontrava botão nenhum,
 * sem nada na tela que separasse "esta tela não funciona" de "esta pessoa não
 * tem acesso guardado". Presentes e apagados, com a frase ao lado, os dois
 * casos ficam distinguíveis — e a tela passa a ser a mesma em todos os cartões.
 *
 * O QUE NÃO MUDOU: botão apagado não copia, e o valor dele não existe no DOM.
 * `disabled` aqui não é estética — ele e o `null` do valor são a mesma decisão
 * escrita duas vezes, porque copiar string vazia e avisar "senha copiada" é o
 * pior resultado que esta tela pode produzir.
 *
 * E ELES SÓ HABILITAM ENQUANTO A ENTREVISTA NÃO FOI RESPONDIDA. Depois de
 * respondida não há mais nada a reenviar: o acesso cumpriu o que tinha para
 * cumprir, e mandar de novo um login que não serve mais não ajuda ninguém.
 */

/** O acesso guardado de um convite — o que o bloco aberto mostra. */
interface AcessoGuardado {
  convite_id: string
  user_id: string
  token: string
  senha: string | null
  login: string | null
}

/** O convite de saída daquela pessoa, do jeito que esta tela precisa vê-lo. */
interface ConviteDaLista {
  id: string
  user_id: string
  nome: string
  created_at: string
  respondido_em: string | null
  concluido_em: string | null
  revogado_em: string | null
  falha_revogacao?: string | null
  email_enviado_em?: string | null
  email_destino?: string | null
}

/** Da mais recente para a mais antiga, ou o contrário. */
type Ordem = 'recentes' | 'antigos'

/** '2026-09-12T13:40:00Z' → '12/09/2026'. Serve para data pura também. */
function dia(iso: string): string {
  const [ano, mes, resto] = iso.split('-')
  return `${(resto ?? '').slice(0, 2)}/${mes}/${ano}`
}

/**
 * O valor, ou `null` quando não há valor nenhum.
 *
 * `''` e `null` chegam os dois do banco e significam a mesma coisa aqui: nada a
 * copiar. Sem isto, `login: ''` passaria por valor presente, o botão nasceria
 * habilitado e copiaria string vazia — exatamente o que o `disabled` existe para
 * impedir.
 */
function valor(bruto: string | null | undefined): string | null {
  const limpo = (bruto ?? '').trim()
  return limpo === '' ? null : limpo
}

/** As iniciais do nome, para o cartão ter rosto sem depender de foto. */
function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  const primeira = partes[0]?.[0] ?? ''
  const ultima = partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? '') : ''
  return (primeira + ultima).toUpperCase()
}

export function ModalLinkDeSaida({
  pesquisaId,
  avisar,
  aoFechar,
}: {
  pesquisaId: string
  avisar: (msg: string) => void
  aoFechar: () => void
}) {
  const [pessoas, setPessoas] = useState<PessoaAtiva[]>([])
  /** Quando cada pessoa saiu (AAAA-MM-DD) — é por isto que a lista ordena. */
  const [saidaDe, setSaidaDe] = useState<Record<string, string>>({})
  const [convites, setConvites] = useState<ConviteDaLista[]>([])
  const [acessos, setAcessos] = useState<Record<string, AcessoGuardado>>({})
  const [carregando, setCarregando] = useState(true)
  const [busca, setBusca] = useState('')
  const [ordem, setOrdem] = useState<Ordem>('recentes')
  /** Quem está com o cartão aberto. Um por vez: são credenciais na tela. */
  const [aberto, setAberto] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [agindo, setAgindo] = useState(false)
  /** O convite cuja entrevista está aberta (0113, vinda do painel antigo). */
  const [entrevista, setEntrevista] = useState<string | null>(null)
  const { role } = useAuth()
  const ehRh = role === 'rh'

  const recarregar = useCallback(async () => {
    /*
     * `protegido` pode não existir em bancos que ainda não rodaram a 0074 — a
     * mesma defesa que o Cadastro faz. Sem ela, a lista inteira vem vazia e o
     * modal parece dizer que a empresa não desligou ninguém.
     */
    const comColuna = await supabase
      .from('profiles')
      .select('id, nome, cargo, setor, protegido')
      .order('nome')
    const perfis = comColuna.error
      ? await supabase.from('profiles').select('id, nome, cargo, setor').order('nome')
      : comColuna

    const [{ data: desligados }, { data: convitesData }, { data: acessosData }] =
      await Promise.all([
        // `data` vem junto: é a data de SAÍDA, e é por ela que a lista ordena.
        supabase.from('desligamentos').select('user_id, data'),
        supabase
          .from('convites_saida')
          .select('*')
          .eq('pesquisa_id', pesquisaId)
          .order('created_at', { ascending: false }),
        /*
         * A tabela da 0125. Para quem não é RH, a policy devolve VAZIO — não
         * erro —, e é por isso que o `ehRh` acima existe: sem ele a tela diria
         * "nenhum acesso registrado" ao C-Level, que é uma informação falsa.
         */
        supabase.from('convites_saida_acesso').select('*'),
      ])

    const saiu: Record<string, string> = {}
    for (const d of (desligados ?? []) as { user_id: string; data?: string | null }[]) {
      saiu[d.user_id] = d.data ?? ''
    }

    setSaidaDe(saiu)
    setPessoas(
      ((perfis.data ?? []) as PessoaAtiva[]).filter(
        (p) => saiu[p.id] !== undefined && p.protegido !== true,
      ),
    )
    setConvites((convitesData ?? []) as ConviteDaLista[])

    const porConvite: Record<string, AcessoGuardado> = {}
    for (const a of (acessosData ?? []) as AcessoGuardado[]) porConvite[a.convite_id] = a
    setAcessos(porConvite)
  }, [pesquisaId])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
  }, [recarregar])

  /**
   * O convite mais recente de cada pessoa.
   *
   * `convites` já vem ordenado por `created_at desc`, então o primeiro que
   * aparece para um `user_id` é o atual. Uma pessoa pode ter vários ao longo do
   * tempo (gerou, cancelou, desligou de novo), e o que interessa na tela é o
   * último — é dele que o acesso guardado é.
   */
  const conviteDaPessoa = useMemo(() => {
    const mapa: Record<string, ConviteDaLista> = {}
    for (const c of convites) if (mapa[c.user_id] == null) mapa[c.user_id] = c
    return mapa
  }, [convites])

  const filtradas = useMemo(() => {
    const alvo = canon(busca)
    // Nome, cargo e setor: numa empresa com homônimos, "comercial" é a busca
    // que separa os dois Brunos.
    const achadas =
      alvo === ''
        ? [...pessoas]
        : pessoas.filter((p) =>
            canon(`${p.nome ?? ''} ${p.cargo ?? ''} ${p.setor ?? ''}`).includes(alvo),
          )

    /*
     * Ordena por DATA DE SAÍDA, não pelo convite.
     *
     * Quem saiu antes da 0123 não tem convite nenhum, e ordenar pelo
     * `created_at` dele jogaria essas pessoas todas para uma ponta, como se
     * tivessem saído no mesmo dia. A data de saída existe para todos — é o que
     * define estar nesta lista.
     *
     * Empate cai no nome, em ordem alfabética: sem isso, duas pessoas
     * desligadas no mesmo dia trocam de lugar entre renderizações, porque a
     * ordenação do JS não é estável para comparador que devolve 0 em dados
     * vindos de dois `Promise.all` diferentes.
     */
    return achadas.sort((a, b) => {
      const quando = (saidaDe[b.id] ?? '').localeCompare(saidaDe[a.id] ?? '')
      if (quando !== 0) return ordem === 'recentes' ? quando : -quando
      return (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')
    })
  }, [pessoas, busca, ordem, saidaDe])

  async function copiar(valor: string, que: string) {
    if (await copiarTexto(valor)) {
      avisar(`${que} copiado.`)
      return
    }
    // Nem a área de transferência nem o plano B do `copiarTexto`. Sem campo de
    // texto na tela para selecionar, o jeito honesto é mostrar o valor no aviso
    // e deixar a pessoa copiar com o dedo.
    avisar(`Não consegui copiar sozinho. ${que}: ${valor}`)
  }

  async function cancelar(c: ConviteDaLista) {
    if (
      !window.confirm(
        `Cancelar o acesso de ${c.nome}?\n\n` +
          'O link deixa de abrir, o login dela volta a ser bloqueado agora e o ' +
          'link, o e-mail e a senha saem desta tela para sempre.',
      )
    ) {
      return
    }
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/pesquisas/convites-saida/${c.id}`, { method: 'DELETE' })
      avisar('Acesso cancelado.')
      setAberto(null)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível cancelar o acesso.')
    } finally {
      setAgindo(false)
    }
  }

  /** A frase do estado de quem não tem os três valores para copiar. */
  function semAcesso(c: ConviteDaLista | undefined): string {
    if (!ehRh) return 'O link, o e-mail e a senha são visíveis apenas para o RH.'
    if (c == null) {
      return 'Nenhum acesso de saída foi criado para esta pessoa — ela foi desligada antes de o envio automático existir.'
    }
    if (c.revogado_em != null) return `Acesso cancelado em ${dia(c.revogado_em)}.`
    if (c.concluido_em != null) {
      return `Entrevista respondida em ${dia(c.concluido_em)}: o acesso foi encerrado e a senha deixou de valer.`
    }
    // Respondeu e o RH ainda não encerrou: o acesso existe, mas não há mais o
    // que reenviar — mandar a senha de novo agora não serve a ninguém.
    if (c.respondido_em != null) {
      return `A entrevista já foi respondida em ${dia(c.respondido_em)}. Não há mais acesso a reenviar.`
    }
    return 'O acesso desta pessoa não ficou guardado — ela foi desligada antes desta tela existir.'
  }

  return (
    <Modal
      open
      desfoque
      rolagemInterna
      title="Lista de desligados"
      subtitle="O acesso que cada pessoa recebeu por e-mail ao ser desligada."
      onClose={aoFechar}
    >
      <div className="mls-busca">
        <Search size={15} />
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, cargo ou setor…"
          aria-label="Buscar colaborador desligado"
        />
      </div>

      <div className="mls-filtros">
        {/*
         * A PÍLULA DA ORDEM. A seta é o que diz, sem texto, que aquilo é um
         * filtro e não um rótulo — e ela VIRA, para o estado atual ser legível
         * sem o usuário precisar clicar para descobrir. `aria-label` carrega a
         * frase inteira porque "Mais recentes" sozinho não diz o que acontece
         * ao clicar.
         */}
        <button
          type="button"
          className="mls-pilula"
          onClick={() => setOrdem((o) => (o === 'recentes' ? 'antigos' : 'recentes'))}
          aria-label={
            ordem === 'recentes'
              ? 'Ordem: saídas mais recentes primeiro. Clique para inverter.'
              : 'Ordem: saídas mais antigas primeiro. Clique para inverter.'
          }
        >
          {ordem === 'recentes' ? (
            <ArrowDownWideNarrow size={13} aria-hidden="true" />
          ) : (
            <ArrowUpNarrowWide size={13} aria-hidden="true" />
          )}
          {ordem === 'recentes' ? 'Mais recentes' : 'Mais antigos'}
        </button>
        <span className="mls-conta">
          {filtradas.length} de {pessoas.length}
        </span>
      </div>

      {erro && <p className="login-err">{erro}</p>}

      {carregando ? (
        <EsqueletoDeLista quantidade={4} rotulo="Carregando os desligados…" />
      ) : pessoas.length === 0 ? (
        <p className="pqs-vazio">Ninguém desligado por aqui.</p>
      ) : filtradas.length === 0 ? (
        <p className="pqs-vazio">Nenhum desligado com esse nome.</p>
      ) : (
        <ul className="mls-lista">
          {filtradas.map((p) => {
            const convite = conviteDaPessoa[p.id]
            const acesso = convite != null ? acessos[convite.id] : undefined
            const estaAberto = aberto === p.id
            const nome = p.nome?.trim() || 'Sem nome'
            const saiu = saidaDe[p.id]
            // O acesso vivo é o que ainda não foi concluído nem cancelado.
            const vivo =
              convite != null && convite.concluido_em == null && convite.revogado_em == null
            /*
             * OS TRÊS SÓ ENQUANTO O FORMULÁRIO NÃO FOI PREENCHIDO. Respondida a
             * entrevista, não há o que reenviar — e um botão "Senha" ali
             * convidaria a mandar de novo um login que já cumpriu a função.
             */
            const podeCopiar = acesso != null && vivo && convite?.respondido_em == null
            /*
             * UM A UM, e não os três de uma vez. O acesso guardado pode ter
             * token e não ter senha — é o caso de `gerarConviteSaida` para quem
             * ainda estava no quadro (senha `null`, porque não houve reabertura).
             * Um `podeCopiar` só, valendo para os três, habilitaria ali um botão
             * de senha que copia nada.
             */
            const link =
              podeCopiar && acesso != null
                ? linkDaSaida(window.location.origin, acesso.token, nome)
                : null
            const login = podeCopiar ? valor(acesso?.login) : null
            const senha = podeCopiar ? valor(acesso?.senha) : null

            return (
              <li key={p.id} className={`mls-item ${estaAberto ? 'aberto' : ''}`.trim()}>
                {/*
                 * A LINHA NÃO É UM BOTÃO, é uma faixa com um botão invisível por
                 * cima (`.mls-abrir`, `inset: 0`). Era um `<button>` envolvendo
                 * tudo, e o "Cancelar acesso" não cabia ali: botão dentro de
                 * botão é HTML inválido e o clique de dentro nunca chega.
                 * Com a sobreposição, a faixa inteira continua clicável, o
                 * cancelar fica por cima dela, e os dois são alcançáveis pelo
                 * teclado na ordem em que aparecem.
                 */}
                <div className="mls-card">
                  <button
                    type="button"
                    className="mls-abrir"
                    aria-expanded={estaAberto}
                    aria-label={`${nome} — ver o acesso de saída`}
                    onClick={() => setAberto((atual) => (atual === p.id ? null : p.id))}
                  />
                  <span className="mls-avatar" aria-hidden="true">
                    {iniciais(nome)}
                  </span>
                  <span className="mls-quem">
                    <span className="mls-nome">{nome}</span>
                    <span className="mls-cargo">
                      {[
                        [p.cargo?.trim(), p.setor?.trim()].filter(Boolean).join(' · ') ||
                          'Sem cargo',
                        // A data de saída à vista porque é por ELA que a lista
                        // ordena: pílula de ordenação sobre um campo invisível
                        // deixa o RH sem saber o que mudou de lugar.
                        saiu != null && saiu !== '' ? `saiu ${dia(saiu)}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  {convite?.email_enviado_em != null && (
                    <span className="mls-selo">Enviado {dia(convite.email_enviado_em)}</span>
                  )}
                  {ehRh && convite != null && vivo && (
                    <SmallButton
                      tone="reject"
                      className="mls-cancelar"
                      disabled={agindo}
                      onClick={() => void cancelar(convite)}
                    >
                      Cancelar acesso
                    </SmallButton>
                  )}
                  <ChevronDown className="mls-seta" size={17} aria-hidden="true" />
                </div>

                {/*
                 * O BLOCO ABERTO — e ele SÓ EXISTE quando está aberto.
                 *
                 * Já ficou sempre montado, escondido por `grid-template-rows:
                 * 0fr`, com `inert` e `visibility: hidden` para sair do caminho
                 * do Tab. Aquilo existia por um motivo só: animar o FECHAMENTO,
                 * que exige o conteúdo de pé durante a transição. Sem animação,
                 * o custo some e sobram duas vantagens — a lista tem menos nós,
                 * e a senha de quem não foi aberto não fica no DOM à espera de
                 * um inspetor aberto numa tela compartilhada.
                 */}
                {estaAberto && (
                  <div className="mls-acesso">
                    {/*
                      * A FRASE VEM ANTES DOS BOTÕES, de propósito. Quando eles
                      * estão apagados, ela é a única coisa na tela que explica
                      * por quê — e quem lê em ordem (leitor de tela, ou o olho
                      * de cima para baixo) tem de encontrar o motivo antes de
                      * encontrar o botão morto, não depois.
                      */}
                    <p className="mls-dica">
                      {!podeCopiar
                        ? semAcesso(convite)
                        : convite?.email_destino != null
                          ? `Enviado para ${convite.email_destino}. Copie para reenviar à mão:`
                          : 'Copie para reenviar à mão:'}
                    </p>
                    <div className="mls-botoes">
                      {/*
                        * OS TRÊS, SEMPRE. O `disabled` sai do valor, e o
                        * `onClick` o confere de novo — não por desconfiança do
                        * React, mas porque os dois guardam coisas diferentes: um
                        * impede o clique, o outro impede o `copiar('')` de quem
                        * chegar por outro caminho.
                        */}
                      <SmallButton
                        tone="approve"
                        disabled={link == null}
                        onClick={() => {
                          if (link != null) void copiar(link, 'O link')
                        }}
                      >
                        <Link2 size={12} /> Link
                      </SmallButton>
                      <SmallButton
                        tone="approve"
                        disabled={login == null}
                        onClick={() => {
                          if (login != null) void copiar(login, 'O e-mail')
                        }}
                      >
                        <AtSign size={12} /> E-mail
                      </SmallButton>
                      <SmallButton
                        tone="approve"
                        disabled={senha == null}
                        onClick={() => {
                          if (senha != null) void copiar(senha, 'A senha')
                        }}
                      >
                        <KeyRound size={12} /> Senha
                      </SmallButton>
                    </div>

                    {convite?.respondido_em != null && (
                      <div className="mls-botoes">
                        <SmallButton tone="neutral" onClick={() => setEntrevista(convite.id)}>
                          Ver entrevista
                        </SmallButton>
                      </div>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {convites.some((c) => c.falha_revogacao != null) && (
        <p className="login-err">
          Algum encerramento não completou a revogação. Confira a ficha da pessoa no Cadastro e
          desligue por lá para fechar o que ficou aberto.
        </p>
      )}

      {entrevista != null && (
        <EntrevistaDeSaida
          conviteId={entrevista}
          podeAnotar={ehRh}
          aoFechar={() => setEntrevista(null)}
          avisar={avisar}
        />
      )}
    </Modal>
  )
}
