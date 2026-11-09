> Extraído do PDF do pacote Builder (Viver de IA), 09/11/2026. Texto convertido automaticamente — tabelas podem ter perdido a formatação.

Páginas

Todas as telas do sistema

Documentação de Páginas — OTTIMIZZARE Workforce Planning
Este documento descreve cada página do frontend do OTTIMIZZARE Workforce Planning, usando literalmente as
rotas e páginas definidas na ESTRUTURA. O frontend é React + Tailwind (caminho Claude Code + Supabase), com
autenticação por e-mail e senha via Supabase Auth e isolamento multi-tenant por RLS (current_company_id() /
is_master()).

Os papéis referenciados são os definidos no PROCESSO:
Master = Administrador OTTIMIZZARE (role = 'master').
Gestor = Gestor da Empresa-Cliente, ex: Promed (role = 'company_manager').
---

/login
Rota: /login
Propósito: Porta única de entrada que autentica o usuário por e-mail e senha e o direciona ao painel correto conforme
seu papel.
Seções da tela:
Logo / cabeçalho da OTTIMIZZARE.
Formulário de login: campos E-mail e Senha + botão "Entrar".
Link discreto de recuperação de acesso (orientando a contatar a OTTIMIZZARE, já que os acessos são criados
pelo Master — sem auto-cadastro).
Mensagem de rodapé identificando que o acesso é restrito.
Estados:
Vazia (inicial): formulário limpo, botão "Entrar" habilitado quando os dois campos têm conteúdo.
Carregando: botão "Entrar" com spinner e desabilitado enquanto o Supabase Auth valida as credenciais; ao
sucesso, redireciona (Master -> /master/companies; Gestor -> /dashboard).
Erro: alerta "E-mail ou senha inválidos" sem revelar qual campo falhou; se a empresa estiver inativa (active =
false), mensagem "Acesso desativado — contate a OTTIMIZZARE".

Permissões: Pública (não autenticada). Após login, a própria página lê o role em profiles e redireciona. Usuário já
autenticado que acessar /login é enviado direto ao seu painel.
---

/master/companies
Rota: /master/companies
Propósito: Lista todas as empresas-clientes cadastradas pela OTTIMIZZARE, com status e acesso rápido a cada
uma.
Seções da tela:
Cabeçalho com título "Empresas-clientes" e botão primário "Cadastrar empresa" (leva a /master/companies/new
).
Campo de busca por nome + filtro por status (ativas / inativas).
Tabela/lista de empresas: colunas Nome, Tipo de cliente (B2B/B2C), Status (ativa/inativa), Criada em, e ações
(Abrir, Desativar).
Indicadores resumo no topo (cards): total de empresas, empresas ativas, empresas com sobrecarga detectada na
última análise.
Estados:
Vazia: ilustração + texto "Nenhuma empresa-cliente cadastrada ainda" e botão "Cadastrar primeira empresa".
Carregando: skeleton de linhas na tabela e nos cards de resumo.
Erro: banner "Não foi possível carregar as empresas" com botão "Tentar novamente".
Permissões: Somente Master. Gestor que tentar acessar é redirecionado ao /dashboard (RLS de companies +
guard de rota por role).
---

/master/companies/new
Rota: /master/companies/new
Propósito: Permite ao Master cadastrar uma nova empresa-cliente e criar o acesso (e-mail/senha) do gestor dela.
Seções da tela:
Formulário "Dados da empresa": Nome da empresa (ex: Promed), Tipo de cliente (seleção B2B ou B2C).
Formulário "Acesso do gestor": Nome do gestor, E-mail (vira login) e Senha inicial.
Aviso informando que o gestor receberá esse e-mail/senha para o primeiro acesso.
Botões "Criar empresa" (chama a Edge Function create-company-client) e "Cancelar".
Estados:
Vazia (inicial): formulário em branco; botão "Criar empresa" desabilitado até os campos obrigatórios estarem
preenchidos.
Carregando: botão em estado de processamento enquanto a create-company-client cria companies, o usuário
no Auth e o profiles (role company_manager).
Erro: mensagem específica — ex: "Este e-mail já está em uso" ou "Falha ao criar o acesso do gestor"; o formulário
mantém os dados preenchidos.
Permissões: Somente Master. (INSERT em companies/profiles restrito ao Master por RLS; criação do usuário via
service role na Edge Function.)
---

/master/companies/:companyId
Rota: /master/companies/:companyId
Propósito: Visão consolidada de uma empresa-cliente específica para o Master acompanhar seus setores,
indicadores e análises da IA.
Seções da tela:
Cabeçalho com nome da empresa, tipo de cliente (B2B/B2C), status e ações "Desativar empresa" (chama
deactivate-company).

Resumo de dimensionamento: cards com nº de setores, nº de colaboradores, nº de conveniadas ativas e quantos
setores estão em sobrecarga/equilíbrio/ociosidade.
Tabela de indicadores por setor (os cinco indicadores OTZ + status) a partir de sector_indicators.
Painel de última análise da IA (ai_analyses): diagnóstico textual e sugestões de redistribuição, com link para o
histórico.
Botões "Recalcular empresa" (calculate_company_indicators) e "Solicitar análise da IA" (
generate-ai-analysis).

Estados:
Vazia: se a empresa ainda não tem setores/indicadores, exibe "Esta empresa ainda não cadastrou dados
operacionais" e mostra apenas os dados básicos.
Carregando: skeletons nos cards, tabela e painel de IA.
Erro: banner por bloco (ex: "Não foi possível carregar os indicadores desta empresa") com retry; se :companyId
não existir, tela "Empresa não encontrada".
Permissões: Somente Master. O Gestor nunca acessa a rota /master/...; sua visão equivalente é o próprio
/dashboard.

---

/dashboard
Rota: /dashboard
Propósito: Painel inicial do gestor com a visão geral do dimensionamento da própria empresa e atalhos para as áreas
de cadastro e análise.
Seções da tela:
Saudação e nome da empresa.
Cards de resumo: nº de setores, nº de colaboradores, nº de conveniadas ativas, nº de POPs.
Painel de status por setor: cada setor com badge Sobrecarga / Equilíbrio / Ociosidade (de
sector_indicators.status).

Destaque da última recomendação da IA (resumo curto) com link para /ai-analysis.
Atalhos rápidos: "Gerenciar setores", "Colaboradores", "Conveniadas", "POPs", "Calcular indicadores".
Estados:
Vazia (empresa recém-criada): checklist de primeiros passos ("1. Defina o perfil da empresa, 2. Cadastre setores,
3. Cadastre colaboradores, 4. Cadastre conveniadas, 5. Suba os POPs, 6. Calcule os indicadores"), sem cards de
status.
Carregando: skeletons nos cards e no painel de status.

Erro: banner "Não foi possível carregar o painel" com retry.
Permissões: Gestor (vê apenas a própria empresa via RLS). O Master também pode cair aqui apenas se estiver
vinculado a uma empresa; o acompanhamento de empresas-clientes pelo Master é feito em
/master/companies/:companyId.

---

/company-profile
Rota: /company-profile
Propósito: Permite ao gestor definir o perfil da empresa, principalmente o tipo de cliente atendido (B2B ou B2C) e
dados básicos.
Seções da tela:
Formulário "Dados da empresa": Nome (somente leitura, definido pelo Master) e Tipo de cliente (seletor
B2B/B2C).
Texto explicativo sobre o impacto do tipo de cliente na caracterização da operação.
Botão "Salvar alterações".
Estados:
Vazia: se o tipo de cliente ainda não foi definido, destaque pedindo para escolher B2B ou B2C antes de prosseguir
com os cálculos.
Carregando: campos em skeleton ao abrir; botão "Salvar" em processamento ao enviar.
Erro: mensagem "Não foi possível salvar o perfil" mantendo a seleção do usuário.
Permissões: Gestor edita o perfil da própria empresa (UPDATE restrito à própria company_id, sem poder alterar
is_master). Master pode visualizar/editar via a visão da empresa, mas a edição de perfil pelo gestor acontece aqui.

---

/sectors
Rota: /sectors
Propósito: Gestão dos setores da empresa, incluindo as horas produtivas diárias disponíveis de cada um.
Seções da tela:
Cabeçalho "Setores" + botão "Novo setor".
Tabela de setores: colunas Nome, Horas produtivas diárias, nº de colaboradores, nº de POPs, e ações (Editar,
Excluir).
Formulário/modal de criação e edição: Nome do setor e Horas produtivas diárias (daily_productive_hours).
Estados:
Vazia: "Nenhum setor cadastrado — comece criando setores como Medicina do Trabalho ou Administrativo" +
botão "Novo setor".
Carregando: skeleton da tabela.
Erro: banner de falha ao carregar/salvar com retry; validação inline quando horas ficam negativas ou nome vazio.
Permissões: Gestor cria/edita/exclui setores da própria empresa; Master pode fazer o mesmo em qualquer empresa

(INSERT/UPDATE/DELETE permitidos ao manager da própria empresa ou ao Master por RLS).
---

/employees
Rota: /employees
Propósito: Cadastro dos colaboradores por setor e da carga operacional (tarefas por colaborador), base dos cálculos
OTZ.
Seções da tela:
Cabeçalho "Colaboradores" + botão "Novo colaborador".
Filtro por setor.
Tabela: colunas Nome, Setor, Tarefas por colaborador (tasks_per_employee), e ações (Editar, Excluir).
Formulário/modal: Nome, Setor (seleção dos setores da empresa) e Tarefas por colaborador.
Estados:
Vazia: "Nenhum colaborador cadastrado" — se não houver setores ainda, orienta a cadastrar setores primeiro (
/sectors).

Carregando: skeleton da tabela e do seletor de setores.
Erro: banner de falha; validação para impedir salvar sem setor selecionado.
Permissões: Gestor da própria empresa e Master (nas empresas que acompanha). Só aparecem colaboradores da
empresa do usuário (RLS por company_id).
---

/conveniadas
Rota: /conveniadas
Propósito: Cadastro dos clientes/Conveniadas — contratos ativos e permanentes (ex: os 555 da Promed) que geram
carga administrativa contínua.
Seções da tela:
Cabeçalho "Conveniadas" + botão "Nova conveniada".
Card de resumo: total de conveniadas ativas.
Filtro por status (ativas / inativas) e busca por nome.
Tabela: colunas Nome, Status (ativa/permanente), Observações (ASO, PCMSO, vencimentos etc.), e ações
(Editar, Desativar/Excluir).
Formulário/modal: Nome do contrato, Ativo (toggle) e Observações (notes).
Estados:
Vazia: "Nenhuma conveniada cadastrada — registre os contratos ativos permanentes da empresa" + botão "Nova
conveniada".
Carregando: skeleton da tabela e do card de total.
Erro: banner de falha ao carregar/salvar com retry.
Permissões: Gestor da própria empresa e Master. Registros isolados por company_id via RLS.

---

/pops
Rota: /pops
Propósito: Gestão dos Procedimentos Operacionais Padrão (POPs) por setor, incluindo o upload dos arquivos
baixados do Drive, definindo a complexidade documental.
Seções da tela:
Cabeçalho "POPs" + botão "Enviar POP".
Filtro por setor.
Lista/tabela de POPs: colunas Título, Setor, Arquivo (link de download do Storage), Enviado em, e ações
(Baixar, Excluir).
Formulário/modal de upload: Título do POP, Setor (seleção) e Arquivo (upload do arquivo baixado do Drive) —
envia via Edge Function upload-pop para o bucket pops sob company_id/sector_id/.
Estados:
Vazia: "Nenhum POP enviado — faça upload dos POPs já separados por setor" + botão "Enviar POP"; se não
houver setores, orienta criar setores antes.
Carregando: skeleton da lista; barra de progresso durante o upload do arquivo.
Erro: mensagem específica (ex: "Falha no upload do arquivo", "Arquivo acima do tamanho permitido") mantendo o
formulário preenchido.
Permissões: Gestor da própria empresa e Master. O bucket pops é privado e lido/escrito apenas por membros da
empresa (ou Master), por policy de pasta company_id/….
---

/indicators
Rota: /indicators
Propósito: Dispara o cálculo dos cinco indicadores OTZ e exibe a tabela por setor com o status de dimensionamento.
Seções da tela:
Cabeçalho "Indicadores OTZ" com botões "Calcular indicadores" (por setor) e "Recalcular empresa" (
calculate_company_indicators).

Tabela por setor com os cinco indicadores: Clientes por colaborador (clients_per_employee), Carga
operacional (operational_load), Complexidade documental (documental_complexity), Horas produtivas
disponíveis (available_productive_hours), Índice de ocupação (occupancy_index) e Status (Sobrecarga /
Equilíbrio / Ociosidade).
Legenda explicando cada indicador e cada status.
Data/hora do último cálculo (calculated_at) e indicação de que os snapshots formam histórico.
Estados:
Vazia: se os dados-base de um setor (clientes, colaboradores, tarefas, POPs, horas) não estiverem completos,
mostra aviso "Complete os cadastros do setor antes de calcular" e desabilita o cálculo para aquele setor; se nunca
houve cálculo, tabela vazia com CTA "Calcular indicadores".
Carregando: spinner no botão enquanto a RPC calcula e grava o novo snapshot; skeleton da tabela ao abrir.

Erro: banner "Não foi possível calcular os indicadores" com retry; mensagem clara se a empresa ainda não tem
setores.
Permissões: Gestor da própria empresa e Master. Os snapshots em sector_indicators são gravados via function
(service role) e são imutáveis (sem UPDATE pela interface).
---

/ai-analysis
Rota: /ai-analysis
Propósito: Solicita a análise da IA (Claude), exibe o diagnóstico textual e as sugestões de redistribuição de
colaboradores, e mantém o histórico das análises.
Seções da tela:
Cabeçalho "Análise da IA" + botão "Solicitar análise da IA" (chama generate-ai-analysis).
Painel da análise mais recente: diagnóstico textual (summary) e bloco de sugestões de redistribuição (
redistribution_suggestions) apresentadas de forma estruturada (ex: "mover 2 colaboradores do setor Y para

o setor X").
Rótulo do modelo utilizado (model_used, ex: claude-sonnet-4.6) e data da análise.
Lista de histórico de análises (ai_analyses), ordenada por data, com possibilidade de abrir cada uma.
Estados:
Vazia: se nenhum indicador foi calculado ainda, mensagem "Calcule os indicadores antes de solicitar a análise da
IA" com link para /indicators; se há indicadores mas nenhuma análise, CTA "Solicitar primeira análise".
Carregando: indicador de processamento enquanto a Edge Function monta o prompt e chama a API da Anthropic
(Claude); skeleton no histórico ao abrir.
Erro: mensagem específica — ex: "A IA não pôde ser contatada, tente novamente" ou "Calcule os indicadores
primeiro"; preserva o histórico já existente.
Permissões: Gestor da própria empresa e Master (que também pode solicitar/consultar análises das empresas que
acompanha). As análises são isoladas por company_id via RLS e gravadas via Edge Function (service role), sem
edição manual.
---

Observações gerais de navegação e permissões
Guards de rota por papel: rotas sob /master/... exigem is_master(); tentativas do Gestor são redirecionadas
ao /dashboard. As rotas de operação (/dashboard, /company-profile, /sectors, /employees, /conveniadas,
/pops, /indicators, /ai-analysis) são acessadas pelo Gestor no contexto da sua empresa e pelo Master no

contexto da empresa que estiver acompanhando.
Isolamento multi-tenant: em todas as páginas de dados, o usuário só enxerga registros da própria empresa (
company_id = current_company_id()), exceto o Master, que enxerga todas as empresas — garantido por RLS

no Supabase.
Sem alertas externos: conforme definido, todas as recomendações e status aparecem somente dentro do
sistema — não há páginas ou componentes de notificação por e-mail ou WhatsApp.
Acesso exclusivo via navegador web (desktop/mobile responsivo), com login por e-mail e senha; não há
auto-cadastro público — os acessos das empresas-clientes são criados pelo Master em /master/companies/new.
