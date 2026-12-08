-- ============================================================================
-- 0036_onboarding_conteudo.sql — o conteúdo das trilhas de onboarding.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   As tabelas de onboarding existem desde a 0013, mas nasceram VAZIAS: a aba
--   "Onboarding" da Cultura abria num "nenhuma trilha cadastrada" e o RH teria
--   de digitar tudo à mão. O protótipo (`template.html`, `var ONBOARDS`) já
--   trazia cinco trilhas escritas — 91 seções — e é esse conteúdo que entra
--   aqui, palavra por palavra.
--
--   Trilhas: RH (a geral da empresa), TI, Consultoria, Comercial e Marketing.
--
-- `setor` DA TRILHA: filtra os cards da seção do tipo 'time'. Fica VAZIO na
-- trilha de RH de propósito — a seção "Nosso time" dela apresenta a empresa
-- inteira a quem está chegando, não um setor. Nas demais, o setor acompanha o
-- nome usado no Cadastro e na NR-1 ('Tecnologia', 'Consultoria', …), para o dia
-- em que alguma delas ganhar uma seção de time.
--
-- IDEMPOTÊNCIA, e por que ela é mais cuidadosa aqui do que de costume:
--   Cada trilha só é semeada se NÃO existir outra com o mesmo nome. Este
--   arquivo nunca faz update. É conteúdo editável pelo RH pela própria tela —
--   um `on conflict do update` reescreveria, no próximo deploy, o texto que
--   alguém ajustou, e sem deixar rastro. Semear uma vez e nunca mais encostar é
--   o comportamento certo para dado que tem dono humano.
--
-- Os textos vão em dollar-quoting ($ob$…$ob$) porque contêm apóstrofo, cifrão e
-- quebras de linha — em 'lista', cada linha do texto é um item.
-- ============================================================================

-- ── Onboarding RH (19 seções) ───────────────────────────────
do $$
declare v_trilha uuid;
begin
  -- Só semeia se a trilha NÃO existir. Se o RH já criou ou editou uma com este
  -- nome, este bloco não encosta nela: reexecutar a migration nunca sobrescreve
  -- nem duplica conteúdo que passou pela mão de alguém.
  if exists (select 1 from public.onboarding_trilhas where nome = $ob$Onboarding RH$ob$) then
    return;
  end if;

  insert into public.onboarding_trilhas (nome, setor, ordem)
  values ($ob$Onboarding RH$ob$, null, 0)
  returning id into v_trilha;

  insert into public.onboarding_secoes (trilha_id, tipo, titulo, texto, ordem) values
    (v_trilha, 'capa', $ob$Onboarding$ob$, $ob$Você não entrou apenas em uma empresa. Entrou em um movimento que transforma empresários e seus negócios todos os dias.$ob$, 0),
    (v_trilha, 'texto', $ob$Como surgiu a BRL Educação$ob$, $ob$A BRL nasceu para transformar a vida de empresários. Ensinamos empresários a viver melhor por meio de empresas saudáveis.
BRL: transformando empresas em ambientes de prosperidade.$ob$, 1),
    (v_trilha, 'texto', $ob$O que é a BRL Educação$ob$, $ob$Somos uma escola de negócios prática e direta. Formamos empresários que querem crescer com inteligência, estrutura e método. Nosso foco está em resultado, cultura e legado.$ob$, 2),
    (v_trilha, 'lista', $ob$Nossos valores$ob$, $ob$Educação
Transparência
Comprometimento
Lealdade
Protagonismo: quem vê, resolve
Trabalho em equipe é inegociável$ob$, 3),
    (v_trilha, 'texto', $ob$Nossa missão$ob$, $ob$Capacitar líderes com estratégias modernas e aplicáveis, alinhadas às necessidades reais do mercado, ajudando-os a alcançar resultados excepcionais.$ob$, 4),
    (v_trilha, 'texto', $ob$Nossa visão$ob$, $ob$Formar uma comunidade de profissionais e empresários que apliquem o conhecimento adquirido para transformar suas vidas, negócios e setores de atuação.$ob$, 5),
    (v_trilha, 'texto', $ob$Nosso DNA$ob$, $ob$Na veia da BRL corre paixão por conhecimento e inovação. Faz parte da nossa identidade aprender, ensinar e inovar, indo muito além do ensino convencional. Nosso DNA é inquieto, vanguardista e criativo.$ob$, 6),
    (v_trilha, 'texto', $ob$O que nos guia · Pilares$ob$, $ob$Cuidamos de quem faz o negócio acontecer. Nosso foco está em gente, porque são as pessoas que constroem resultados.$ob$, 7),
    (v_trilha, 'time', $ob$Nosso time$ob$, null, 8),
    (v_trilha, 'lista', $ob$Nossos entregáveis · Eventos$ob$, $ob$Salus · formação de 3 dias em Gestão, Marketing e Vendas com IA para o universo da saúde
Turbo · formação de 3 dias em Marketing e Vendas com IA
Focus · formação de 3 dias em Processos, Cultura, Marketing e Planejamento Estratégico com IA
Grande evento de 2 dias em Gestão, Marketing e Vendas com IA, mais de 3 mil empreendedores$ob$, 9),
    (v_trilha, 'lista', $ob$Nossos entregáveis · Produtos e serviços$ob$, $ob$Auditório disponível para locação e eventos externos
Consultoria de 12 meses com 6 encontros e diagnóstico personalizado
Programa de 12 meses para empresários de alto nível
Consultoria de 6 meses com encontros quinzenais
Plataforma de IA para posicionar marcas e estruturar Marketing, Vendas e Planejamento
Marketplace que conecta empresas, compradores, vendedores e prestadores$ob$, 10),
    (v_trilha, 'lista', $ob$Como nos organizamos$ob$, $ob$ClickUp · projetos internos
Clint · CRM da base de leads
Plataforma de produtos$ob$, 11),
    (v_trilha, 'lista', $ob$Nossos benefícios$ob$, $ob$Kit colaborativo
Recesso remunerado
Recesso coletivo no fim do ano
Day Off no aniversário
Traje social · elegância e sofisticação
Foto profissional
Plano de saúde Amil
Atendimento psicológico
Manicure na empresa
Acesso às nossas mentorias
Desconto de 50% na Wizard
Desconto de 10% no restaurante Dellis
Desconto de 5% no restaurante DaTerra
Desconto nas 12 primeiras mensalidades$ob$, 12),
    (v_trilha, 'texto', $ob$Premiações$ob$, $ob$Todo e qualquer prêmio, bonificação, recesso ou benefício oferecido pela empresa deve ser usufruído dentro do período de contrato.$ob$, 13),
    (v_trilha, 'lista', $ob$Financeiro$ob$, $ob$Pagamento todo dia 10, mediante emissão de NF
Pagamentos mensais de 1 a 30
Todas as quartas: reembolsos e pagamentos extras
Pagamento extra em caso de atividades extras
Sempre informar, registrar e trazer comprovantes
Transportes eventuais: Uber pela empresa
Adiantamentos: reincidência só após 60 dias, máximo de 30%, procurar o RH
Diárias em eventos fora do horário: seg a sex R$ 125,00 · sáb e dom R$ 250,00$ob$, 14),
    (v_trilha, 'lista', $ob$Cheque Power$ob$, $ob$Entregue mensagens aos seus colegas e receba mensagens de volta
O valor das palavras transcende e transforma
No evento de RH é dado um prêmio para o sorteado$ob$, 15),
    (v_trilha, 'lista', $ob$Seu papel direto$ob$, $ob$Se organize
Foco nas metas e entregas
Seja dono da sua entrega
Entregue com responsabilidade
Cuidado com os prazos
Comunique com clareza
Peça ajuda quando precisar
Traga solução para os problemas
Tenha ética com as informações
Respeite as regras da empresa
Em caso de problemas, procure o seu líder ou o RH$ob$, 16),
    (v_trilha, 'texto', $ob$Escolha o seu Buddy$ob$, $ob$Um buddy é um amigo, companheiro ou colega, uma pessoa com quem se tem uma relação de amizade ou parceria para te acompanhar nesta jornada.$ob$, 17),
    (v_trilha, 'capa', $ob$Seja Bem-Vindo(a)! Você agora é um BRLÉR$ob$, $ob$Resultados não acontecem por acaso. Nós fazemos acontecer.$ob$, 18);
end $$;

-- ── Onboarding TI (11 seções) ───────────────────────────────
do $$
declare v_trilha uuid;
begin
  -- Só semeia se a trilha NÃO existir. Se o RH já criou ou editou uma com este
  -- nome, este bloco não encosta nela: reexecutar a migration nunca sobrescreve
  -- nem duplica conteúdo que passou pela mão de alguém.
  if exists (select 1 from public.onboarding_trilhas where nome = $ob$Onboarding TI$ob$) then
    return;
  end if;

  insert into public.onboarding_trilhas (nome, setor, ordem)
  values ($ob$Onboarding TI$ob$, $ob$Tecnologia$ob$, 1)
  returning id into v_trilha;

  insert into public.onboarding_secoes (trilha_id, tipo, titulo, texto, ordem) values
    (v_trilha, 'capa', $ob$Onboarding · Setor de TI$ob$, $ob$Bem-vindo ao time de Tecnologia da BRL Educação. Aqui estão os acessos, a infraestrutura, os produtos, o fluxo de backlog e a resolução de chamados internos do setor.$ob$, 0),
    (v_trilha, 'texto', $ob$O setor de TI$ob$, $ob$O setor de Tecnologia é responsável pelo desenvolvimento, manutenção e infraestrutura de todos os produtos digitais da empresa, de plataformas SaaS de entrega contínua a sistemas de credenciamento de eventos.
Use este manual como referência viva: atualize sempre que um processo mudar.$ob$, 1),
    (v_trilha, 'lista', $ob$Produtos do ecossistema (6)$ob$, $ob$Maestro · SaaS contínuo · plataforma de coaching empresarial, entrega de conteúdo e acompanhamento do cliente
CORE · SaaS contínuo · diagnóstico de Customer Success em 5 pilares com agentes de IA e scoring
Vanguard · SaaS contínuo · produto do hub integrado ao modelo de usuário unificado
Match · SaaS contínuo · networking B2B entre empresas clientes: perfil, busca, match e indicação
Pulso · Acesso a evento · credenciamento e check-in para evento da área médica/saúde
Atlas · Acesso a evento · credenciamento e check-in para evento aberto a todos os nichos$ob$, 2),
    (v_trilha, 'lista', $ob$Acessos e credenciais$ob$, $ob$Nenhum acesso é liberado fora do fluxo: solicite sempre ao gestor direto ou ao responsável de TI
Vaultwarden (vault.brleducacao.com.br) é o PRIMEIRO acesso: a partir dele você recebe as credenciais dos demais sistemas
Google Workspace (e-mail, Drive, Meet, Agenda) · com o responsável de TI
GitHub (repositórios) e Supabase (banco, Edge Functions) · com o gestor
brl-server via Tailscale (VPS de infraestrutura) · com o responsável de TI
Ferramenta de backlog e chamados · com o gestor direto$ob$, 3),
    (v_trilha, 'lista', $ob$Infraestrutura e stack$ob$, $ob$brl-server: VPS Ubuntu 24.04 na Hostinger (8 vCPU, 32GB RAM), acesso via Tailscale
Docker + Nginx + Certbot: containerização e proxy reverso com TLS automático
Supabase: Postgres, Edge Functions e Realtime, schema isolado por produto
Evolution Go (whatsmeow): automação de WhatsApp para confirmação de presença em Pulso e Atlas
Stack fixa: Frontend Next.js + TypeScript · Backend Node.js e Deno · Banco Supabase · WhatsApp Evolution Go e Meta Cloud API · IA e voz Claude API e ElevenLabs$ob$, 4),
    (v_trilha, 'lista', $ob$Convenções de código e fluxo$ob$, $ob$Clone o repositório do produto pelo GitHub da organização e siga o README (variáveis via Vaultwarden)
Comandos de terminal em linha única, evite multilinha
Branch a partir de main ou develop, commits pequenos e descritivos
PR com descrição do que mudou e por quê, revisão de ao menos um par antes do merge
CI/CD em construção: testes, migrations e validação de Edge Functions antes do merge, com banco de teste dedicado$ob$, 5),
    (v_trilha, 'lista', $ob$Gestão de backlog$ob$, $ob$Fonte única de verdade: todo trabalho relevante é registrado antes de começar
Tipos: Feature, Bug, Débito técnico, Spike/investigação, Chamado interno
Ciclo de vida: Backlog, Priorizado, Em andamento, Em revisão, Concluído
Cada item precisa de título claro, descrição do problema (não da solução) e critério de aceite
Priorização: impacto em cliente/receita, risco de infra/segurança, dependências, esforço vs. valor
Refino do backlog em cadência semanal$ob$, 6),
    (v_trilha, 'lista', $ob$Resolução de chamados internos$ob$, $ob$Chamado interno: solicitação de suporte técnico de outra área (CS, Marketing, Financeiro, eventos) sobre os 6 produtos
Fluxo: Abertura, Triagem, Atribuição (vira backlog se for maior), Execução, validação e fechamento com nota
Severidade Crítica (sistema fora do ar ou credenciamento indisponível no dia): resposta imediata
Alta (funcionalidade importante quebrada): mesmo dia útil
Média (problema com contorno possível): até 2 dias úteis
Baixa (dúvida, ajuste cosmético): até 5 dias úteis
Chamados de Pulso ou Atlas perto da data do evento são tratados como Alta por padrão$ob$, 7),
    (v_trilha, 'lista', $ob$Primeiras tarefas$ob$, $ob$Conta no Vaultwarden criada e coleções compartilhadas
Acesso a Google Workspace, GitHub, Supabase e Tailscale confirmados
Ambiente local rodando para pelo menos um produto
Acesso à ferramenta de backlog e ao canal de chamados internos
Com o gestor, escolher uma tarefa pequena do backlog e percorrer o fluxo completo: item, desenvolvimento, PR, review, deploy$ob$, 8),
    (v_trilha, 'lista', $ob$Contatos e escalonamento$ob$, $ob$Acessos e credenciais · Responsável de TI
Infraestrutura (brl-server, Supabase, deploy) · Gestor
Dúvida de produto · Gestor do produto correspondente
Chamado de outra área · Canal oficial de chamados
Priorização de backlog · Gestor direto$ob$, 9),
    (v_trilha, 'capa', $ob$Bem-vindo ao time de Tecnologia!$ob$, $ob$Aqui a gente constrói, mantém e evolui o que faz a BRL funcionar. Qualquer bloqueio, procure o seu gestor ou o responsável de TI.$ob$, 10);
end $$;

-- ── Onboarding Consultoria (11 seções) ──────────────────────
do $$
declare v_trilha uuid;
begin
  -- Só semeia se a trilha NÃO existir. Se o RH já criou ou editou uma com este
  -- nome, este bloco não encosta nela: reexecutar a migration nunca sobrescreve
  -- nem duplica conteúdo que passou pela mão de alguém.
  if exists (select 1 from public.onboarding_trilhas where nome = $ob$Onboarding Consultoria$ob$) then
    return;
  end if;

  insert into public.onboarding_trilhas (nome, setor, ordem)
  values ($ob$Onboarding Consultoria$ob$, $ob$Consultoria$ob$, 2)
  returning id into v_trilha;

  insert into public.onboarding_secoes (trilha_id, tipo, titulo, texto, ordem) values
    (v_trilha, 'capa', $ob$Onboarding · Time Leões$ob$, $ob$Consultoria Empresarial. Bem-vindo ao time que entrega resultado em todas as frentes do negócio!$ob$, 0),
    (v_trilha, 'texto', $ob$Objetivo do onboarding$ob$, $ob$Garantir que cada novo membro do Time Leões entre no ritmo com segurança, clareza e capacidade de gerar resultado para o cliente e para a empresa, atuando em Marketing, Comercial, Finanças, Planejamento Estratégico e Gestão de Pessoas.
Ao final, o novato deve conhecer o portfólio das cinco áreas, operar com autonomia nos sistemas, conduzir diagnóstico e atendimento com consistência e entregar com qualidade e suporte decrescente da liderança.$ob$, 1),
    (v_trilha, 'lista', $ob$As 5 áreas de atuação$ob$, $ob$Marketing · diagnóstico de posicionamento, estratégia e performance
Comercial · estruturação de funil, processos e metas de vendas
Finanças · fluxo de caixa, custos, demonstrações contábeis e indicadores
Gestão de Pessoas · estrutura organizacional, clima e desenvolvimento de equipes
Planejamento Estratégico · diagnóstico, metas, OKRs e plano de crescimento$ob$, 2),
    (v_trilha, 'lista', $ob$Etapas do processo de integração$ob$, $ob$01 · Treinamento de produtos e serviços · todo o time · Semana 1 · portfólio das 5 áreas, posicionamento, argumentos e teste ao final
02 · Treinamento de playbooks e metodologia · todo o time · Semanas 1 e 2 · método Leões, postura de consultor, simulação de diagnóstico
03 · Treinamento prático lado a lado · consultor da área · Semanas 2 e 3 · shadowing, reverse shadowing, debriefing diário, escalonamento progressivo
04 · Treinamento de processos e sistemas · todo o time · Semana 2 · CRM, planilhas, Google Agenda, repositório de materiais
05 · Acompanhamento contínuo · Márcia Barreira · Meses 1 a 3 · 1:1 mensal, kick off semanal, avaliação no 1º e 3º mês$ob$, 3),
    (v_trilha, 'lista', $ob$Metodologia das 5 etapas de consultoria$ob$, $ob$1. Diagnóstico
2. Análise de dados
3. Plano de ação
4. Implementação
5. Acompanhamento de resultados$ob$, 4),
    (v_trilha, 'lista', $ob$Sistemas e ferramentas do setor$ob$, $ob$CRM e anotações pessoais · carteira de clientes, propostas e histórico de atendimento
Planilhas / Google Sheets · indicadores, relatórios e KPIs das cinco áreas
Google Agenda e BRL Labs · agendamento de reuniões com clientes e 1:1
WhatsApp e presencial · comunicação interna do time e entre áreas
Google Drive · materiais, playbooks e relatórios do setor$ob$, 5),
    (v_trilha, 'lista', $ob$Período de acompanhamento$ob$, $ob$Imersão · Semanas 1 e 2 · acompanhamento diário, treino intensivo, shadowing
Prática · Semanas 3 e 4 · reverse shadowing, análise de entregas, debriefing diário
Consolidação · Mês 2 · 1:1 mensal, kick off semanal e análise de KPIs
Autonomia · Mês 3 · avaliação formal e definição de metas individuais por área$ob$, 6),
    (v_trilha, 'lista', $ob$Boas práticas$ob$, $ob$Chegue antes de todos · pontualidade é postura
Anote tudo no CRM no mesmo dia · registro atrasado é informação perdida
Pergunte antes de travar · dúvida parada é entrega atrasada
Revise suas próprias entregas · releia o relatório antes de enviar ao cliente
Participe do kick off com presença total · câmera aberta, energia alta
Comemore cada entrega bem-sucedida · vitória individual é vitória do time$ob$, 7),
    (v_trilha, 'lista', $ob$Materiais de apoio$ob$, $ob$Materiais de consultoria (Google Drive do setor)
Apresentação do portfólio de serviços por área
Modelos de relatório e diagnóstico, as melhores entregas do time
Guia de uso do CRM, passo a passo
Cultura do Time Leões: missão, valores, DNA e grito de guerra$ob$, 8),
    (v_trilha, 'lista', $ob$Feedback contínuo$ob$, $ob$Feedback é ferramenta de crescimento: dado com respeito, recebido com abertura
Feedback imediato após cada entrega revisada
Feedback estruturado no 1:1 mensal com base nos KPIs da área
Feedback coletivo no kick off semanal, sem nome, com aprendizado
Avaliação formal ao final do 1º e do 3º mês com plano de ação$ob$, 9),
    (v_trilha, 'capa', $ob$UMA EQUIPE! UMA MISSÃO! UM RUGIDO DE LEÕES!$ob$, $ob$Você agora é um Leão do Time Leões. Bem-vindo à consultoria que entrega resultado.$ob$, 10);
end $$;

-- ── Onboarding Comercial (18 seções) ────────────────────────
do $$
declare v_trilha uuid;
begin
  -- Só semeia se a trilha NÃO existir. Se o RH já criou ou editou uma com este
  -- nome, este bloco não encosta nela: reexecutar a migration nunca sobrescreve
  -- nem duplica conteúdo que passou pela mão de alguém.
  if exists (select 1 from public.onboarding_trilhas where nome = $ob$Onboarding Comercial$ob$) then
    return;
  end if;

  insert into public.onboarding_trilhas (nome, setor, ordem)
  values ($ob$Onboarding Comercial$ob$, $ob$Comercial$ob$, 3)
  returning id into v_trilha;

  insert into public.onboarding_secoes (trilha_id, tipo, titulo, texto, ordem) values
    (v_trilha, 'capa', $ob$Onboarding · Time Águias$ob$, $ob$Time Comercial da BRL Educação. Bem-vindo ao time que não para até cravar o alvo.$ob$, 0),
    (v_trilha, 'texto', $ob$Objetivo do onboarding$ob$, $ob$Garantir que cada novo membro do Time Águias entre no ritmo com segurança, clareza e resultado. Este documento estrutura a integração do setor comercial da BRL Educação, definindo atividades, responsáveis, ferramentas e prazos.$ob$, 1),
    (v_trilha, 'lista', $ob$Ao final do onboarding, o novato consegue$ob$, $ob$Conhecer e apresentar todos os produtos do portfólio BRL
Operar com autonomia nos sistemas e ferramentas do setor
Executar o playbook de vendas com consistência
Atingir metas individuais com suporte decrescente da liderança$ob$, 2),
    (v_trilha, 'lista', $ob$Etapa 01 · Treinamento de produtos · Matheus (Gerente Comercial), Semana 1$ob$, $ob$Apresentação completa do portfólio BRL: Focus, Turbo, Salus, Experience, Vanguard, Iron Business, BRL Talent, Maestro IA, MATCH, Educação Digital
Posicionamento de cada produto: público-alvo, proposta de valor, preço
Argumentos de venda e diferenciais competitivos
Perguntas e objeções mais comuns por produto
Teste de conhecimento ao final da semana$ob$, 3),
    (v_trilha, 'lista', $ob$Etapa 02 · Treinamento de playbooks · Matheus (Gerente Comercial), Semanas 1 e 2$ob$, $ob$Leitura e estudo do Playbook do Closer Águias
Metodologia dos 7 passos (Flávio Augusto): 1. Autoridade, 2. Conexão, 3. Diagnóstico, 4. Apresentação, 5. Fechamento Financeiro, 6. Indicações, 7. Validação
Doutrina Closer Faixa Preta: mentalidade e postura de fechamento
Técnicas de ancoragem de valor, gatilhos de escassez e urgência
Roleplay simulado com o gerente ao final da etapa$ob$, 4),
    (v_trilha, 'lista', $ob$Etapa 03 · Treinamento prático lado a lado · Closer Sênior do time, Semanas 2 e 3$ob$, $ob$Shadowing: o novato acompanha calls reais do colega mais experiente
Observação de abordagem, cadência e manejo de objeções
Reverse shadowing: o colega acompanha a call do novato e dá feedback
Análise conjunta de gravações via SnipeSell IA
Debriefing diário: o que funcionou, o que ajustar
Escalonamento progressivo: de observador a protagonista$ob$, 5),
    (v_trilha, 'lista', $ob$Etapa 04 · Treinamento de processos e sistemas · Matheus (Gerente Comercial), Semana 2$ob$, $ob$CRM Clint: cadastro e gestão de leads, pipeline, histórico, follow-ups e agendamentos
Discord: canais do time, comunicação interna e protocolos
Google Agenda: agendamento de reuniões, 1:1 e kick offs
Discadora: operação, cadência de ligações e boas práticas
ClickSign: fluxo de assinatura de contratos
ClickUp: gestão de tarefas e acompanhamento de projetos$ob$, 6),
    (v_trilha, 'lista', $ob$Etapa 05 · Acompanhamento contínuo · Matheus (Gerente Comercial), Meses 1 a 3$ob$, $ob$1:1 quinzenal: revisão de métricas individuais (Leads, Agendamentos, Show Rate, Conversão, Receita), gargalos, plano de desenvolvimento, feedback e metas do próximo ciclo
Kick off semanal: alinhamento de metas e campanhas, aprendizados e casos de sucesso, grito de guerra
Análise de calls via SnipeSell IA com devolutiva personalizada
Avaliação formal ao final do 1º mês e do 3º mês$ob$, 7),
    (v_trilha, 'lista', $ob$Sistemas e ferramentas do setor$ob$, $ob$Clint (CRM) · gestão de leads, pipeline, follow-up e histórico · treina Matheus
SnipeSell IA · análise de calls e feedback de performance · treina Matheus
ClickSign · assinatura digital de contratos · treina Matheus
ClickUp · gestão de tarefas e projetos do setor · treina Matheus
Discord · comunicação interna do time · treina Closer Sênior
Google Agenda · agendamento de reuniões e 1:1 · treina Closer Sênior
Discadora · operação de ligações e cadência ativa · treina Closer Sênior
Google Drive · materiais, playbooks e documentos do setor · treina Matheus$ob$, 8),
    (v_trilha, 'lista', $ob$Período de acompanhamento$ob$, $ob$Imersão · Semanas 1 e 2 · acompanhamento diário, treino intensivo, shadowing
Prática · Semanas 3 e 4 · reverse shadowing, análise de calls, debriefing diário
Consolidação · Mês 2 · 1:1 quinzenal, kick off semanal e análise de KPIs
Autonomia · Mês 3 · avaliação formal e definição de metas individuais$ob$, 9),
    (v_trilha, 'lista', $ob$Boas práticas$ob$, $ob$Chegue antes de todos · pontualidade é postura, entra no ritmo certo
Anote tudo no CRM no mesmo dia · registro atrasado é informação perdida
Pergunte antes de travar · dúvida parada é meta perdida, use o colega e o gerente
Ouça suas próprias calls · o SnipeSell IA é seu espelho, use todo dia
Participe do kick off com presença total · câmera aberta, energia alta
Comemore cada fechamento · vitória individual é vitória do time$ob$, 10),
    (v_trilha, 'lista', $ob$Materiais de apoio$ob$, $ob$Playbook do Closer Águias (Google Drive do setor)
Apresentação completa do portfólio BRL (Google Drive)
Gravações de calls modelo, os melhores fechamentos do time
Regulamento da campanha de incentivo vigente
Fluxo de assinatura de contratos no ClickSign
Guia de uso do Clint CRM, passo a passo
Cultura do Time Águias: missão, valores, DNA e grito de guerra$ob$, 11),
    (v_trilha, 'lista', $ob$Feedback contínuo$ob$, $ob$O feedback é ferramenta de crescimento: dado com respeito, recebido com abertura
Feedback imediato após cada call analisada no SnipeSell
Feedback estruturado no 1:1 quinzenal com base nos KPIs
Feedback coletivo no kick off semanal, sem nome, com aprendizado
Avaliação formal ao final do 1º e do 3º mês com plano de ação$ob$, 12),
    (v_trilha, 'texto', $ob$Cultura · Grito de guerra$ob$, $ob$Líder: Time Águias, o que é que você faz?
Time: CAI DE CIMA, FECHA TUDO E NÃO OLHA PRA TRÁS!
Líder: Time Águias, qual é sua missão?
Time: BATER CADA META COM SANGUE E DETERMINAÇÃO!
Ritual: bater no peito 3x antes de gritar.$ob$, 13),
    (v_trilha, 'texto', $ob$Cultura · Missão$ob$, $ob$Conquistar cada cliente com excelência, fechar com convicção e superar metas com consistência, porque Águia não para até cravar o alvo.$ob$, 14),
    (v_trilha, 'lista', $ob$Cultura · Valores$ob$, $ob$Garra · dificuldade não paralisa, acelera
Excelência · entrega acima do esperado, sempre
Responsabilidade · meta é compromisso, não sugestão
União · um voa alto, todos voam mais alto
Fome · quem é Águia acorda com sede de resultado$ob$, 15),
    (v_trilha, 'texto', $ob$Cultura · DNA Águias$ob$, $ob$Águia não segue o vento, ela usa o vento.
Não reclama da tempestade, voa acima dela.
Não espera oportunidade, ela cria.
Não aceita mediano, porque mediano não é Águia.
Aqui a cultura é simples: fecha, evolui e repete.$ob$, 16),
    (v_trilha, 'capa', $ob$Águia não erra o alvo, FECHA!$ob$, $ob$Gerente Comercial: Matheus · Time Águias, BRL Educação. Bem-vindo ao time que não para até cravar o alvo.$ob$, 17);
end $$;

-- ── Onboarding Marketing (32 seções) ────────────────────────
do $$
declare v_trilha uuid;
begin
  -- Só semeia se a trilha NÃO existir. Se o RH já criou ou editou uma com este
  -- nome, este bloco não encosta nela: reexecutar a migration nunca sobrescreve
  -- nem duplica conteúdo que passou pela mão de alguém.
  if exists (select 1 from public.onboarding_trilhas where nome = $ob$Onboarding Marketing$ob$) then
    return;
  end if;

  insert into public.onboarding_trilhas (nome, setor, ordem)
  values ($ob$Onboarding Marketing$ob$, $ob$Marketing$ob$, 4)
  returning id into v_trilha;

  insert into public.onboarding_secoes (trilha_id, tipo, titulo, texto, ordem) values
    (v_trilha, 'capa', $ob$Onboarding · Marketing BRL$ob$, $ob$Guia de entrada do time de Marketing. Aqui você vê como o Marketing funciona, quem faz parte do time, quais acessos usar, como trabalhar no dia a dia e qual será a sua trilha inicial.$ob$, 0),
    (v_trilha, 'texto', $ob$Missão, visão e valores$ob$, $ob$MISSÃO
Transformar a estratégia da BRL em conteúdos, campanhas e experiências de alto nível para gerar autoridade, conexão e crescimento.
VISÃO
Ser um time com entregas de excelência, comunicação alinhada e comprometido com resultados, para gerar receita e construir uma marca forte que nos leva ao próximo nível.
VALORES
Comprometimento, unidade de execução, clareza na comunicação e velocidade na entrega.$ob$, 1),
    (v_trilha, 'lista', $ob$Nossos valores$ob$, $ob$Comprometimento · assumir cada entrega com responsabilidade, atenção e senso de dono
Prioridade com o time · agir em conjunto, apoiar as demandas e entender que o resultado depende de todos
Clareza na comunicação · alinhar objetivos, prazos e expectativas para evitar ruídos e retrabalho
Velocidade na entrega · executar com agilidade, mantendo qualidade e foco no que precisa ser feito$ob$, 2),
    (v_trilha, 'texto', $ob$O que é Marketing$ob$, $ob$Marketing é a área que constrói percepção de valor. Conecta marca, público e oferta, e transforma ideias, campanhas e produtos em comunicação clara. Apoia vendas, posicionamento e crescimento da empresa.
Não é apenas postar: é comunicar com estratégia.$ob$, 3),
    (v_trilha, 'lista', $ob$Princípios do Marketing$ob$, $ob$Clareza antes de criatividade
Estratégia antes de execução
Consistência constrói marca
Velocidade com responsabilidade
Toda entrega comunica
Conteúdo precisa gerar movimento$ob$, 4),
    (v_trilha, 'texto', $ob$O time de Marketing$ob$, $ob$Atuamos de forma integrada entre Social Media, Design, Vídeo, Copywriting, Tráfego, Eventos e Campanhas.
Cada pessoa tem uma função, mas todos trabalham para o mesmo objetivo: fortalecer a marca e gerar demanda.$ob$, 5),
    (v_trilha, 'lista', $ob$Membros da equipe$ob$, $ob$Ricky · Liderança · validação final
Thiago · Copywriter e Gestor de Demandas · prioridades, aprovações e desenvolvimento de copy
Ciro · Coordenador de Audiovisual · coordena e supervisiona as demandas do Audiovisual
Ana Beatriz · Coordenadora de Arte Visual · coordena e supervisiona as demandas do Design
Giovana · Social Media / Storymaker · redes, cronograma e publicações
Lucas · Designer · artes, apresentações e identidade visual
Bernardo · Vídeo · captação, edição e cortes
Paulo · Filmmaker · sombra do Ravell
Tráfego · a definir · anúncios e campanhas pagas$ob$, 6),
    (v_trilha, 'lista', $ob$Nossos entregáveis$ob$, $ob$Salus · formação de 3 dias em Gestão, Marketing e Vendas com IA para o universo da saúde
Turbo · formação de 3 dias em Marketing e Vendas com IA
Focus · formação de 3 dias em Processos, Cultura, Marketing e Planejamento com IA
Grande evento de 2 dias em Gestão, Marketing e Vendas com IA, com mais de 3 mil empreendedores
Consultorias de 6 e 12 meses com encontros e acompanhamento estratégico
Plataformas de IA para posicionar marcas e estruturar Marketing, Vendas e Planejamento
Auditório para locação e marketplace que conecta empresas$ob$, 7),
    (v_trilha, 'lista', $ob$Acessos e logins$ob$, $ob$E-mail corporativo
Google Drive
ClickUp
Meta Business Suite
Redes sociais, quando necessário
Pastas de fotos, vídeos, logos e templates
Ferramentas de criação e edição
Grupos internos de comunicação
Importante: os acessos devem ser usados com segurança e nunca compartilhados sem autorização.$ob$, 8),
    (v_trilha, 'lista', $ob$Ferramentas do dia a dia$ob$, $ob$ClickUp · demandas, prazos e responsáveis
Google Drive · arquivos, materiais e entregas finais
Google Docs e Sheets · roteiros, textos e cronogramas
Meta Business Suite · agendamento e publicação
Photoshop, Illustrator e Canva · criação de peças
Premiere, After Effects, DaVinci Resolve e CapCut · edição de vídeos
WhatsApp · alinhamentos rápidos
Claude e GPT · consultas e agilidade no trabalho$ob$, 9),
    (v_trilha, 'lista', $ob$Como usar o ClickUp$ob$, $ob$Toda demanda deve estar registrada
Mantenha o status atualizado
Confira prazo e responsável
Comente dúvidas dentro da tarefa
Marque pessoas quando precisar de retorno
Anexe arquivos ou links importantes
Não deixe tarefa parada sem justificativa
Finalize apenas quando a entrega estiver concluída$ob$, 10),
    (v_trilha, 'lista', $ob$Onde encontrar materiais$ob$, $ob$Logos · pasta do branding kit
Fotos de eventos · pasta de cobertura
Vídeos brutos · pasta de captação
Templates · pasta de modelos
Apresentações · pasta de PPTs
Campanhas antigas · pasta de campanhas
Materiais comerciais · pasta do produto
Cronogramas · planilhas ou ClickUp
Referências · pasta de inspiração ou banco de ideias$ob$, 11),
    (v_trilha, 'lista', $ob$O que você vai fazer ao entrar$ob$, $ob$Conhecer a empresa e os produtos
Entender o posicionamento da marca
Receber acessos e entrar nos canais internos
Estudar campanhas e conteúdos anteriores
Acompanhar demandas no ClickUp
Executar tarefas simples com orientação
Receber feedbacks e aplicar ajustes$ob$, 12),
    (v_trilha, 'lista', $ob$Rituais e rotinas$ob$, $ob$Conferir o ClickUp
Ver as prioridades do dia
Participar da Daily, toda manhã às 9h10
Responder alinhamentos importantes
Atualizar o status das tarefas
Executar demandas por prioridade
Avisar quando algo estiver travado
Enviar materiais para revisão no prazo
Organizar os arquivos finais
Acompanhar publicações, se necessário$ob$, 13),
    (v_trilha, 'lista', $ob$Fluxo de trabalho$ob$, $ob$Demanda entra no ClickUp
Responsável entende o briefing
Se faltar informação, pergunta antes
Material é produzido
Conteúdo passa por revisão
Ajustes são aplicados
Material é aprovado
Entrega é publicada ou finalizada$ob$, 14),
    (v_trilha, 'lista', $ob$Como uma demanda deve chegar$ob$, $ob$Toda demanda precisa ter objetivo, prazo, responsável, produto relacionado, formato da entrega, canal onde será usada, informações obrigatórias, referências e responsável pela aprovação.
As demandas chegam pelo ClickUp e são distribuídas, pela Bia ou pelo Ciro, para o responsável.$ob$, 15),
    (v_trilha, 'lista', $ob$Fluxo de aprovação$ob$, $ob$Nunca publique material sem aprovação prévia.
Envie a versão correta para o responsável
Aguarde retorno antes de finalizar
Aplique todos os ajustes solicitados
Reenvie informando o que foi alterado
Só finalize após aprovação clara
Depois de aprovado, organize o arquivo final na pasta correta$ob$, 16),
    (v_trilha, 'lista', $ob$Comunicação no time$ob$, $ob$Avise quando começar uma demanda importante, verbalmente e por mensagem no ClickUp
Avise quando finalizar
Avise se algo estiver atrasando
Pergunte quando faltar informação
Confirme quando receber algo urgente
Não deixe mensagens importantes sem resposta
Não espere o problema crescer para comunicar
Seja direto, claro e objetivo.$ob$, 17),
    (v_trilha, 'lista', $ob$Sua trilha inicial$ob$, $ob$Entender a empresa: cultura, processos e prazos
Estudar produtos e formações
Conhecer a identidade visual e verbal (Branding Kit)
Aprender as ferramentas do time
Acompanhar demandas reais
Executar com supervisão
Receber feedback
Ganhar autonomia$ob$, 18),
    (v_trilha, 'lista', $ob$Primeira semana$ob$, $ob$Conhecer o time
Receber os acessos
Entrar nos grupos necessários
Acessar o Drive e o ClickUp
Estudar materiais anteriores
Entender o fluxo de aprovação
Acompanhar demandas em andamento$ob$, 19),
    (v_trilha, 'lista', $ob$Como esperamos que você trabalhe$ob$, $ob$Com organização
Com atenção aos detalhes
Com comunicação clara
Com senso de urgência
Com responsabilidade
Com abertura para feedback
Com cuidado pela marca
Com parceria: o Marketing é um time muito unido.$ob$, 20),
    (v_trilha, 'lista', $ob$Checklist de entrada$ob$, $ob$Conheci o time
Recebi os acessos
Entrei nos grupos internos
Acessei o Drive
Acessei o ClickUp
Entendi os produtos principais
Estudei conteúdos anteriores
Sei onde encontrar arquivos
Sei quem procurar em caso de dúvida$ob$, 21),
    (v_trilha, 'lista', $ob$Audiovisual · as três funções$ob$, $ob$Videomaker · produção audiovisual completa: captar, editar e finalizar vídeos com qualidade técnica, e cobrir eventos
Cortador e Clipador · transformação de conteúdo longo: criar cortes estratégicos para redes sociais
Storymaker e Social Media · conteúdo em tempo real e estratégia: captar, publicar e pensar a narrativa das redes$ob$, 22),
    (v_trilha, 'lista', $ob$Audiovisual · Videomaker$ob$, $ob$Captação de vídeos: formações, bastidores, depoimentos, campanhas e institucionais
Direção de imagem: enquadramento, iluminação, composição e movimento de câmera
Captação de áudio limpo e utilizável
Edição de reels, vídeos comerciais e institucionais
Tratamento visual: cor, luz, contraste e identidade da marca
Finalização: trilha, cortes, legendas, transições e logos
Exportação nos formatos certos para cada canal
Organização de brutos, projetos, áudios e versões finais$ob$, 23),
    (v_trilha, 'lista', $ob$Audiovisual · Cortador e Clipador$ob$, $ob$Decupagem de aulas, palestras, lives, mentorias e talkshows
Seleção de falas fortes com potencial de atenção e autoridade
Criação de cortes curtos para Reels, Shorts e TikTok
Construção de narrativa: começo forte, desenvolvimento claro e fechamento objetivo
Limpeza do vídeo: remover pausas, vícios e repetições
Legendas dinâmicas alinhadas ao padrão visual
Adaptação de ritmo, formato e duração por plataforma
Organização de versões: V1, V2, Final e Aprovado$ob$, 24),
    (v_trilha, 'lista', $ob$Audiovisual · Storymaker e Social Media$ob$, $ob$Captação de bastidores, rotina, equipe, formações e eventos
Cobertura em tempo real de formações, lives e ações presenciais
Criação de stories com começo, meio e fim
Estratégia de conteúdo: o que e quando postar e o objetivo
Postagens nas redes seguindo calendário, legenda, CTA e padrão da marca
Acompanhar a performance dos stories, posts e vídeos
Interação com o público: respostas, enquetes e chamadas
Registro de oportunidades para reels, prints e depoimentos$ob$, 25),
    (v_trilha, 'lista', $ob$Audiovisual · fluxo, padrão e checklist$ob$, $ob$Fluxo: receber briefing, entender objetivo, prazo e canal, captar ou receber os arquivos, organizar nas pastas, produzir, editar ou publicar, revisar áudio e legenda, enviar para aprovação, ajustar e entregar a versão final
Padrão de qualidade: começo forte, áudio limpo, legendas sem erro, ritmo dinâmico, identidade visual correta, arquivos bem nomeados e entrega no prazo
Checklist antes de entregar: qualidade de imagem e áudio, legendas, cortes e ritmo, padrão da marca, formato por canal, ortografia, nomes de pessoas e produtos, CTA final e arquivo salvo na pasta correta$ob$, 26),
    (v_trilha, 'lista', $ob$Design · entregas do Designer$ob$, $ob$Peças visuais para campanhas, formações, comunicação interna e institucional
Identidade visual: aplicar cores, fontes, logos e padrões da marca
Materiais impressos: crachás, placas, banners, folders e sinalização
Materiais digitais: anúncios, WhatsApp, e-mails, landing pages e redes
Apresentações: PPTs para aulas, formações, reuniões e treinamentos
Apostilas e manuais: guias, materiais de apoio e onboarding
Organização visual: transformar textos longos em layouts claros
Finalização e organização de editáveis, assets e versões finais$ob$, 27),
    (v_trilha, 'lista', $ob$Design · fluxo, padrão e checklist$ob$, $ob$Fluxo: receber briefing, entender objetivo, prazo e canal, conferir textos e medidas, criar o layout, aplicar a identidade visual, revisar ortografia e hierarquia, enviar para aprovação, ajustar e salvar a versão final
Padrão de qualidade: visual limpo e profissional, boa leitura, hierarquia clara, cores e fontes corretas, alinhamento e espaçamento consistentes, entrega no prazo
Checklist antes de entregar: ortografia, hierarquia, alinhamento, legibilidade, uso correto de logos, cores e fontes da marca, qualidade das imagens, formato correto, margens e informações obrigatórias$ob$, 28),
    (v_trilha, 'lista', $ob$Tráfego · Gestor de Tráfego$ob$, $ob$Campanhas pagas no Meta Ads, Google Ads e outras plataformas
Segmentação de público, região, interesse e comportamento
Criativos: solicita e testa vídeos, imagens e copies
Otimização para reduzir custo e melhorar o resultado
Relatórios de leads, cliques, conversões, CPL, CPA e ROI
Testes A e B de públicos, criativos, páginas e mensagens
Gestão de verba: investimento diário, orçamento total e distribuição
Alinhamento comercial sobre a qualidade dos leads$ob$, 29),
    (v_trilha, 'lista', $ob$Copy · Copywriter$ob$, $ob$Copies de anúncios para campanhas pagas e criativos
Legendas para posts, reels, carrosséis e stories
Headlines e chamadas fortes para captar atenção
Roteiros de vídeos, reels, VSLs e conteúdos comerciais
Páginas de venda: landing pages e ofertas
E-mails e WhatsApp para relacionamento, nutrição e vendas
CTAs claros e estratégicos
Revisão de texto: clareza, tom e correção$ob$, 30),
    (v_trilha, 'capa', $ob$O Marketing não trabalha apenas para postar$ob$, $ob$Trabalhamos para posicionar, gerar desejo e apoiar o crescimento da empresa. Cada entrega comunica a força da marca. Este onboarding é o ponto de partida para a sua evolução no time.$ob$, 31);
end $$;

-- ============================================================================
-- FIM 0036.
-- ============================================================================
