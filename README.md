> Extraído do PDF do pacote Builder (Viver de IA), 09/11/2026. Texto convertido automaticamente — tabelas podem ter perdido a formatação.

README

O mapa do pacote — a IDE lê primeiro

Sobre o projeto
O OTTIMIZZARE Workforce Planning é uma plataforma web multi-tenant de gestão e dimensionamento de equipes
baseada na Metodologia de Dimensionamento OTZ (Workforce Planning). A OTTIMIZZARE (consultoria master)
cadastra e gerencia múltiplas empresas-clientes — como a Promed, com seus 555 contratos ativos (Conveniadas)
que geram carga administrativa contínua (ASO, PCMSO, periódicos, e-Social SST, NR-1, laudos) — e cada
empresa-cliente acessa um painel restrito para cadastrar e editar seus próprios setores, colaboradores, POPs e
tarefas. A partir desses dados o sistema calcula os cinco indicadores da metodologia OTZ (clientes por colaborador,
carga operacional, complexidade documental, horas produtivas disponíveis e índice de ocupação) e usa a IA do
Claude (Anthropic) para gerar recomendações interpretativas em texto e sugerir redistribuição de colaboradores
entre setores quando houver sobrecarga ou ociosidade — tudo visualizado dentro do próprio sistema, sem alertas
externos.

Antes de tudo
LEIA O `SKILL.md` ANTES DE ESCREVER QUALQUER LINHA DE CÓDIGO OU CRIAR QUALQUER TABELA.
O SKILL.md é o guia operacional específico de como construir o OTTIMIZZARE Workforce Planning: convenções
de nomenclatura, padrão de isolamento multi-tenant por RLS (current_company_id() / is_master()), ordem de
implementação, como integrar a IA do Claude e como aplicar corretamente as fórmulas da Metodologia OTZ.
Nenhum arquivo deste pacote deve ser implementado "de cabeça" — o SKILL.md define o contrato de execução
que amarra PRD, ESTRUTURA, schemas e functions. Pular esse passo gera retrabalho e quebra de
rastreabilidade.

Mapa de arquivos

Arquivo

O que contém

Quando consultar

SKILL.md

Guia operacional de como construir este sistema:
convenções, padrões de RLS multi-tenant, ordem de
build, integração com a IA do Claude e aplicação da
Metodologia OTZ.

PRIMEIRO, sempre. Antes de qualquer código ou
tabela.

docs/PROCESS
O.md

O fluxo de negócio: papéis (Master OTTIMIZZARE /
Gestor da empresa-cliente), jornada de cadastro,
cálculo de indicadores e geração de recomendações.

Para entender o "porquê" de cada regra antes de
modelar fluxos.

docs/ESTRUTU
RA.md

Fonte canônica de nomes: tabelas, colunas, RPCs,
Edge Functions e rotas de página — usados
literalmente em todos os outros docs.

Sempre que precisar do nome exato de uma tabela,
function ou rota.

Arquivo

O que contém

Quando consultar

docs/PRD.md

Contexto do produto, objetivos de negócio, escopo da
Metodologia OTZ e critérios de sucesso (ex:
dimensionar por dados, não por percepção).

Para alinhar escopo e prioridades do produto.

docs/PRS.md

Requisitos de sistema técnicos e testáveis (RS)
rastreando os requisitos funcionais (RF-01 a RF-xx).

Ao implementar uma feature e ao escrever testes de
aceitação.

db/schemas.sql

DDL completo do Supabase: tabelas (companies,
profiles, setores, colaboradores, POPs, tarefas,
indicadores), RLS, triggers e funções auxiliares.

Logo após criar o projeto Supabase — é o primeiro
script a rodar.

docs/PLANO.md

Plano de desenvolvimento em 3 fases (Fundação ->
Núcleo -> IA/Recomendações) na ordem de
dependência obrigatória.

Para sequenciar o trabalho e saber o que construir
primeiro.

docs/FUNCTION
S.md

Documentação canônica de todas as Edge Functions
e RPCs do backend (cálculo OTZ, integração Claude,
gestão multi-tenant).

Ao implementar lógica server-side e webhooks.

docs/PAGINAS.
md

Cada página do frontend React + Tailwind, com rotas,
papéis que acessam e dados que exibe.

Ao construir a UI e definir o roteamento por papel.

docs/DEPARA.m
d

Rastreabilidade Tabela -> Functions/Endpoints ->
Páginas, garantindo que nada fique órfão.

Ao revisar integrações e validar cobertura de ponta a
ponta.

Primeiros passos no Lovable
Observação: você pediu para construir o OTTIMIZZARE Workforce Planning no Claude com a IA da Anthropic
integrada — o caminho oficial deste pacote é Claude Code + Supabase (seção seguinte). Esta seção fica disponível
caso opte pelo Lovable.

1.

Criar o projeto — Acesse o Lovable, crie um novo projeto e dê o nome ottimizzare-workforce-planning.

2.

Ativar o Supabase — No painel do Lovable, conecte a integração nativa com o Supabase (crie um novo projeto
Supabase ou conecte um existente). O backend é sempre Supabase (PostgreSQL + Auth email/senha +
Storage + Edge Functions + RLS).

3.

Rodar o schema — No SQL Editor do Supabase, cole e execute o conteúdo de db/schemas.sql. Confirme que
RLS está habilitado e que as funções current_company_id() e is_master() foram criadas.

4.

Configurar segredos — Em Supabase -> Edge Functions -> Secrets, adicione a chave da Anthropic (
ANTHROPIC_API_KEY) para a IA do Claude que gera recomendações.

5.

Colar o prompt inicial — No chat do Lovable, use um prompt como:
"Construa o OTTIMIZZARE Workforce Planning seguindo rigorosamente os documentos do pacote. Leia primeiro
SKILL.md, depois docs/PROCESSO.md e docs/ESTRUTURA.md (nomes literais de tabelas/rotas), e implemente

conforme docs/PRD.md, docs/PRS.md, docs/FUNCTIONS.md e docs/PAGINAS.md. O banco já foi criado por
db/schemas.sql. Garanta login por e-mail/senha com dois papéis (Master OTTIMIZZARE e Gestor da

empresa-cliente) e isolamento multi-tenant por RLS."

6.

Iterar por fases — Siga docs/PLANO.md: Fundação (auth + multi-tenant) -> Núcleo (cadastros e indicadores
OTZ) -> IA (recomendações e redistribuição).

Primeiros passos no Claude Code

Este é o caminho oficial do projeto — você pediu para construí-lo no Claude com a IA integrada. Claude Code +
Supabase dá ao time técnico controle total sobre a stack React + Tailwind e sobre as Edge Functions que chamam a
API do Claude.
1.

Iniciar o projeto — Crie a pasta do projeto e inicialize o repositório. Coloque este pacote de documentos (
SKILL.md, docs/, db/) na raiz para o Claude Code enxergar tudo.

2.

Instalar e logar na Supabase CLI — npm install -g supabase e supabase login. Em seguida supabase
init e supabase link --project-ref <seu-ref> para conectar ao projeto Supabase.

3.

Configurar credenciais — Crie o .env local com SUPABASE_URL, SUPABASE_ANON_KEY e
SUPABASE_SERVICE_ROLE_KEY. Adicione ANTHROPIC_API_KEY como secret das Edge Functions (supabase
secrets set ANTHROPIC_API_KEY=...) para a IA do Claude.

4.

Rodar o schema — Aplique db/schemas.sql ao banco (via SQL Editor do Supabase ou supabase db
execute). Verifique RLS habilitado e as funções auxiliares current_company_id() e is_master().

5.

Apontar o Claude Code para o SKILL.md primeiro — Abra o Claude Code na pasta e instrua:
"Antes de escrever qualquer código, leia SKILL.md por completo. Depois leia docs/PROCESSO.md e
docs/ESTRUTURA.md para usar os nomes de tabelas, functions e rotas literalmente. Implemente o OTTIMIZZARE

Workforce Planning seguindo docs/PLANO.md (3 fases), respeitando docs/PRS.md, docs/FUNCTIONS.md,
docs/PAGINAS.md e docs/DEPARA.md. Backend é Supabase; frontend é React + Tailwind."

6.

Desenvolver por fases e deployar — Siga docs/PLANO.md. Faça deploy das Edge Functions com supabase
functions deploy e valide o isolamento multi-tenant e os cálculos OTZ antes de ativar as recomendações da

IA.
