import { createBrowserRouter, Navigate } from 'react-router-dom'
import type { RouteObject } from 'react-router-dom'
import type { ReactElement } from 'react'
import { AppLayout } from '../shared/layouts/AppLayout'
import { Raiz } from '../shared/layouts/Raiz'
import { CHAVE_NA_LATERAL } from '../shared/components/ChaveDeTemaFlutuante'
import { ProtectedRoute } from './ProtectedRoute'
import { RoleRoute } from './RoleRoute'
import { MODULES } from '../shared/lib/modules'
import { LoginPage } from '../modules/auth'
import PrimeiroAcessoPage from '../modules/auth/pages/PrimeiroAcessoPage'
import HomePage from '../app/pages/HomePage'
import NaoEncontradaPage from '../app/pages/NaoEncontradaPage'
import { BlogPage, PostPage } from '../modules/blog'
import { AutocadastroPage, CadastroPage } from '../modules/cadastro'
import { CriativosPage } from '../modules/criativos'
import { DenunciaPage } from '../modules/denuncia'
import { CompliancePage } from '../modules/compliance'
import { MinhaContaPage } from '../modules/conta'
import { CulturaPage } from '../modules/cultura'
import { DocumentosPage } from '../modules/documentos'
import { EquipamentosPage } from '../modules/equipamentos'
import { FeedbackPdiPage } from '../modules/feedback-pdi'
import { FinanceiroPage } from '../modules/financeiro'
import { FolgasPage } from '../modules/folgas'
import { JdPage } from '../modules/jd'
import { KanbanPage } from '../modules/kanban'
import { ChecklistPage } from '../modules/checklist'
import { Nr1Page } from '../modules/nr1'
import { PeoplePage } from '../modules/people'
import { PesquisasPage, ResponderFormularioPage } from '../modules/pesquisas'
import { FormularioSaidaPage, PesquisaDeDesligamentoPage } from '../modules/saida-form'
import { PlanoSaudePage } from '../modules/plano-saude'
import { MeuPontoPage, PontoPage } from '../modules/ponto'
import { TempoDeCasaPage } from '../modules/tempo-de-casa'
import { TestePublicoPage, TestesPage } from '../modules/testes'
import { TreinamentosPage } from '../modules/treinamentos'
import {
  BancoTalentosPublicaPage,
  CandidaturaPublicaPage,
  RequisicaoPage,
  VagasPage,
} from '../modules/vagas'

/** Elemento de página de cada módulo, indexado pelo id do registro central. */
const MODULE_PAGES: Record<string, ReactElement> = {
  blog: <BlogPage />,
  cadastro: <CadastroPage />,
  criativos: <CriativosPage />,
  denuncia: <DenunciaPage />,
  compliance: <CompliancePage />,
  cultura: <CulturaPage />,
  /*
   * `/destaques` VIROU UM REDIRECIONAMENTO (11/10/2026): as duas abas do módulo
   * foram fundidas em Folgas & recessos e o item saiu da barra lateral.
   *
   * O registro do módulo FICA (é o gate das abas novas de Folgas, e é ele que
   * o `RoleRoute` daqui aplica), e o endereço antigo continua respondendo: há
   * link guardado em favorito e, até esta mudança, nos avisos do Início.
   * Mandar para '/' em vez de para a aba certa faria a pessoa procurar o
   * assunto no menu, onde ele já não está.
   */
  destaques: <Navigate to="/cultura?aba=destaques" replace />,
  documentos: <DocumentosPage />,
  equipamentos: <EquipamentosPage />,
  'feedback-pdi': <FeedbackPdiPage />,
  financeiro: <FinanceiroPage />,
  folgas: <FolgasPage />,
  jd: <JdPage />,
  kanban: <KanbanPage />,
  checklist: <ChecklistPage />,
  nr1: <Nr1Page />,
  people: <PeoplePage />,
  pesquisas: <PesquisasPage />,
  'plano-saude': <PlanoSaudePage />,
  ponto: <PontoPage />,
  'tempo-de-casa': <TempoDeCasaPage />,
  testes: <TestesPage />,
  treinamentos: <TreinamentosPage />,
  vagas: <VagasPage />,
}

/**
 * As rotas do portal.
 * Toda rota de módulo fica atrás de ProtectedRoute (sessão) e RoleRoute (papel),
 * com os papéis autorizados vindos do registro central de módulos.
 *
 * TODAS elas penduram na `Raiz` (ver o fim do arquivo), e é de lá que vem o
 * que não é de uma tela só — hoje, a chave do tema das telas sem lateral.
 */
const ROTAS: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  // Candidatura de vaga: página PÚBLICA (candidato externo, sem login).
  { path: '/candidatura', element: <CandidaturaPublicaPage /> },
  // Banco de talentos: currículo sem vaga. Também PÚBLICA, e sempre aberta.
  { path: '/banco-talentos', element: <BancoTalentosPublicaPage /> },
  // Autocadastro por convite: página PÚBLICA (o prestador ainda não tem conta).
  // `/convite/:token` e não `/cadastro/:token` — o módulo do RH já mora em
  // /cadastro, e um RH logado clicando no link cairia aqui.
  { path: '/convite/:token', element: <AutocadastroPage /> },

  /*
   * Formulário de saída por link de uso único. PÚBLICA pelo mesmo motivo do
   * /convite: quem chega aqui ainda não está logado — a própria página pede o
   * login, e é o backend que confere se o dono do token é quem entrou.
   *
   * O último segmento é o nome da pessoa e NÃO É LIDO por ninguém: existe para
   * o RH reconhecer o link antes de enviá-lo. Quem identifica é o token, e é
   * por isso que a rota também casa sem ele.
   */
  { path: '/saida/:token', element: <FormularioSaidaPage /> },
  { path: '/saida/:token/:nome', element: <FormularioSaidaPage /> },
  { path: '/teste/:teste', element: <TestePublicoPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      // FORA do AppLayout de propósito: sem sidebar e sem topbar, não há um
      // link sequer para clicar enquanto a senha for provisória.
      { path: 'primeiro-acesso', element: <PrimeiroAcessoPage /> },
      // Pelo mesmo motivo, e com o mesmo portão no ProtectedRoute: quem foi
      // desligado entra uma última vez, só para responder a pesquisa de
      // desligamento (0117). Nada de menu — não há mais portal para essa pessoa.
      { path: 'pesquisa-de-desligamento', element: <PesquisaDeDesligamentoPage /> },
      /*
       * O FORMULÁRIO DE UMA PESQUISA DA EMPRESA — o destino do "Link de
       * formulário" que o RH manda por e-mail.
       *
       * DENTRO do ProtectedRoute: o link é o mesmo para todos os
       * destinatários, e é a sessão de quem abre que identifica a resposta.
       * FORA do AppLayout pelo mesmo motivo das duas telas acima — quem veio
       * do e-mail veio responder, e menu em volta é convite a fazer outra
       * coisa antes da primeira pergunta.
       *
       * SEM gate de papel: pesquisa de clima é de todo mundo. Quem recusa quem
       * pode responder é o público-alvo, conferido na tela e no backend.
       */
      { path: 'formulario/:id', element: <ResponderFormularioPage /> },
      {
        element: <AppLayout />,
        // A ÚNICA tela com a chave do tema dentro: a lateral tem a seção
        // "Aparência". Sem esta marca, a chave flutuante da `Raiz` apareceria
        // por cima do portal — duas chaves com o mesmo nome acessível.
        handle: CHAVE_NA_LATERAL,
        children: [
          { index: true, element: <HomePage /> },
          // Fora de MODULES de propósito: não é um módulo do portal (não entra
          // na sidebar) e não tem restrição de papel — toda pessoa com login
          // administra a própria conta.
          { path: 'minha-conta', element: <MinhaContaPage /> },
          // Também fora de MODULES: o que abre "Meu ponto" é o CONTRATO da ficha
          // (CLT), e não o papel — um líder CLT bate ponto, um colaborador PJ
          // não. A sidebar só mostra o item a quem é CLT; quem recusa a batida
          // dos demais é o backend, e a página explica o motivo.
          { path: 'meu-ponto', element: <MeuPontoPage /> },
          {
            // A Requisição é do módulo Vagas, e não um assunto próprio na
            // barra lateral — no portal antigo ela é a outra metade do mesmo
            // segmento. Herda o gate de papel de `vagas`.
            path: 'vagas/requisicoes',
            element: (
              <RoleRoute modulo={MODULES.find((m) => m.id === 'vagas')!}>
                <RequisicaoPage />
              </RoleRoute>
            ),
          },
          {
            // A postagem no endereço dela é o alvo do botão "compartilhar" do
            // feed. Fora de MODULES de propósito: não é um assunto da barra
            // lateral, é o MESMO módulo `blog` — e herda o gate de papel dele.
            path: 'blog/:id',
            element: (
              <RoleRoute modulo={MODULES.find((m) => m.id === 'blog')!}>
                <PostPage />
              </RoleRoute>
            ),
          },
          ...MODULES.map((m) => ({
            path: m.path.replace(/^\//, ''),
            element: <RoleRoute modulo={m}>{MODULE_PAGES[m.id]}</RoleRoute>,
          })),
          /*
           * NÃO HÁ `*` AQUI DENTRO, e a ausência é deliberada.
           *
           * Até 24/10/2026 havia: `{ path: '*' }` mandava para `/`. Quem
           * clicasse num link velho caía no Início sem nenhuma pista de que o
           * endereço não existia — e quem NÃO estava logado nem chegava aqui,
           * porque o `ProtectedRoute` acima convertia o endereço errado num
           * pulo para o login. Dois sintomas, nenhuma mensagem.
           *
           * Quem atende agora é a ÚLTIMA rota de `ROTAS`, no primeiro nível:
           * a tela de 404, que diz o que não foi encontrado e vale para
           * logado e deslogado. Repor um redirecionamento aqui o
           * desligaria em silêncio para quem está dentro do portal — é o que
           * `nao-encontrada.test.tsx` guarda.
           */
        ],
      },
    ],
  },

  /*
   * O ENDEREÇO QUE NÃO EXISTE — a última rota da tabela, de propósito.
   *
   * `*` casa com qualquer coisa, e o React Router a classifica por último de
   * qualquer jeito; ficar no fim do arquivo é o que deixa isso evidente para
   * quem lê. No PRIMEIRO NÍVEL, fora do `ProtectedRoute`: endereço errado de
   * quem não está logado também merece a explicação, em vez de um pulo mudo
   * para o login.
   *
   * Vem pela `Raiz` como todas as outras, e portanto já nasce com a chave do
   * tema flutuante — a cena tem uma pintura de dia e uma de noite.
   */
  { path: '*', element: <NaoEncontradaPage /> },
]

/**
 * O roteador do portal: TODA rota entra pela `Raiz`.
 *
 * A raiz não pinta nada — ela só garante o que precisa existir em qualquer
 * tela, com lateral ou sem (hoje, a chave do tema). Rota nova vai em `ROTAS`,
 * e herda isso sem precisar saber que a raiz existe.
 */
export const router = createBrowserRouter([{ element: <Raiz />, children: ROTAS }])
