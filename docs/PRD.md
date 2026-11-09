> Extraído do PDF do pacote Builder (Viver de IA), 09/11/2026. Texto convertido automaticamente — tabelas podem ter perdido a formatação.

PRD

Requisitos do produto

1. Contexto
O OTTIMIZZARE Workforce Planning é uma plataforma web de gestão e dimensionamento de equipes baseada na
Metodologia de Dimensionamento OTZ (Workforce Planning). A OTTIMIZZARE é uma consultoria que atende
múltiplas empresas-clientes (como a Promed) e precisa dimensionar quantos colaboradores cada setor precisa, com
base em dados operacionais reais — por exemplo, os 555 contratos ativos (Conveniadas) da Promed, que geram
carga administrativa contínua (ASO, PCMSO, vencimentos, periódicos, e-Social SST, NR-1, laudos). Hoje essa
decisão é tomada pela percepção dos gestores, não por indicadores. O sistema cruza clientes, colaboradores, tarefas,
POPs e horas produtivas por setor para calcular a capacidade real de cada área, apontar sobrecarga ou ociosidade e,
via IA integrada do Claude, gerar recomendações textuais e sugestões de redistribuição de equipe. O acesso é
multi-tenant: a OTTIMIZZARE enxerga todas as empresas, cada empresa-cliente enxerga apenas os próprios dados.

2. Problema
Você descreveu que hoje "quantos colaboradores preciso por setor" é decidido pela percepção dos gestores, não
por dados, o que leva a sobrecarga em alguns setores e ociosidade em outros. Não há uma forma estruturada de
medir a capacidade real de cada setor cruzando o volume de clientes/Conveniadas, a carga de tarefas por
colaborador, a quantidade de POPs mantidos e as horas produtivas disponíveis. Isso impede identificar gargalos
operacionais, redistribuir pessoas sem aumentar o quadro total e garantir conformidade legal e capacidade de
crescimento com a mesma estrutura. Além disso, a OTTIMIZZARE atende várias empresas e precisa de um ambiente
onde cada empresa-cliente veja somente seus próprios registros com login simples de e-mail e senha, enquanto a
OTTIMIZZARE gerencia todas. O sistema resolve isso aplicando os cinco critérios da metodologia OTZ de forma
automatizada e interpretando os resultados com IA.

3. Objetivos
1.

Substituir a decisão por percepção por decisão baseada em dados: calcular automaticamente os 5
indicadores OTZ (clientes por colaborador, carga operacional, complexidade documental, horas produtivas
disponíveis e índice de ocupação) para 100% dos setores cadastrados.

2.

Diagnosticar status operacional por setor: classificar cada setor como sobrecarga, equilíbrio ou ociosidade
imediatamente após o cálculo dos indicadores.

3.

Gerar recomendações acionáveis via IA: produzir diagnóstico textual e sugestões de redistribuição de
colaboradores entre setores sem obrigatoriamente aumentar o quadro total.

4.

Operar em modelo multi-tenant seguro: garantir que cada empresa-cliente acesse exclusivamente seus
próprios dados, com a OTTIMIZZARE (Master) gerenciando todas as empresas.

5.

Centralizar o cadastro do zero: permitir que todos os dados (empresas, setores, colaboradores, Conveniadas,
POPs) sejam cadastrados dentro da própria plataforma, sem dependência de sistemas externos.

4. Personas
Camila — Administradora OTTIMIZZARE (Master)
Papel: gerencia todas as empresas-clientes da consultoria.
Dor: não tem uma visão consolidada e baseada em dados do dimensionamento de cada cliente; cada análise hoje
é manual e por percepção.
Objetivo: cadastrar empresas, criar acessos, acompanhar indicadores e análises de IA de todas as empresas num
só lugar.
Citação: "Preciso dimensionar a equipe com base em dados e não apenas na percepção dos gestores."
Rafael — Gestor da Empresa-Cliente (Promed)
Papel: responsável pela operação da Promed, com acesso restrito aos próprios dados.
Dor: tem 555 Conveniadas gerando carga contínua e não sabe objetivamente se cada setor está sobrecarregado
ou ocioso.
Objetivo: cadastrar setores, colaboradores, Conveniadas e POPs, calcular os indicadores e receber
recomendações de redistribuição.
Citação: "Cada empresa-cliente pode visualizar e editar os próprios dados."
IA de Análise (Claude) — Agente automático do sistema
Papel: interpreta os indicadores calculados e gera recomendações.
Dor: —(não é pessoa); precisa de indicadores já calculados para operar.
Objetivo: identificar gargalos, redigir diagnóstico textual e sugerir redistribuição de colaboradores entre setores.
Citação: "Também gerar recomendações... a IA também sugira redistribuição de colaboradores entre setores
automaticamente quando necessário."

5. Requisitos funcionais
RF-01: O sistema deve permitir que o Administrador OTTIMIZZARE (Master) faça login com e-mail e senha e seja
direcionado ao painel master.
RF-02: O sistema deve permitir que o Administrador Master cadastre uma nova empresa-cliente, informando dados
básicos e criando o acesso (e-mail e senha) do gestor daquela empresa.
RF-03: O sistema deve permitir que o Administrador Master visualize a lista de todas as empresas-clientes
cadastradas e acesse qualquer uma delas.
RF-04: O sistema deve permitir que o Administrador Master consulte, para cada empresa, os indicadores de
dimensionamento e as recomendações geradas pela IA de forma consolidada.
RF-05: O sistema deve permitir que o Administrador Master edite ou desative o acesso de uma empresa-cliente.
RF-06: O sistema deve permitir que o Gestor da Empresa-Cliente faça login com o e-mail e senha criados pela
OTTIMIZZARE e acesse um painel restrito aos próprios dados.
RF-07: O sistema deve permitir que o Gestor defina o perfil da empresa, escolhendo o tipo de cliente atendido
(B2B ou B2C).
RF-08: O sistema deve permitir que o Gestor cadastre, edite e exclua setores da sua empresa (ex: Medicina do
Trabalho, Administrativo).
RF-09: O sistema deve permitir que o Gestor cadastre as horas produtivas diárias disponíveis de cada setor.
RF-10: O sistema deve permitir que o Gestor cadastre colaboradores por setor e a quantidade de tarefas
mapeadas por colaborador (carga operacional).
RF-11: O sistema deve permitir que o Gestor cadastre os clientes/Conveniadas como contratos ativos e
permanentes (ex: os 555 da Promed).

RF-12: O sistema deve permitir que o Gestor faça upload dos POPs por setor (incluindo os baixados do Drive já
separados por setor), definindo a complexidade documental.
RF-13: O sistema deve permitir que o Gestor dispare o cálculo dos cinco indicadores OTZ de um setor (clientes
por colaborador, carga operacional, complexidade documental, horas produtivas disponíveis e índice de ocupação).
RF-14: O sistema deve permitir que o Gestor recalcule os indicadores de todos os setores da empresa de uma
vez.
RF-15: O sistema deve classificar e exibir, para cada setor, o status de sobrecarga, equilíbrio ou ociosidade após o
cálculo.
RF-16: O sistema deve permitir que o Gestor solicite a análise da IA (Claude) e receba diagnóstico textual
interpretando os indicadores de cada setor.
RF-17: O sistema deve gerar, via IA, sugestões de redistribuição de colaboradores entre setores priorizando o
equilíbrio da carga sem obrigatoriamente aumentar o quadro total.
RF-18: O sistema deve armazenar o histórico de indicadores calculados e de análises da IA para consulta e
comparação da evolução ao longo do tempo.
RF-19: O sistema deve exibir todas as recomendações e alertas somente dentro da própria plataforma, sem envio
por e-mail ou WhatsApp.
RF-20: O sistema deve garantir que cada empresa-cliente visualize e edite exclusivamente os próprios dados,
nunca os de outra empresa.
RF-21: O sistema deve impedir o cálculo dos indicadores e a geração de análise da IA enquanto os dados-base do
setor não estiverem preenchidos.

6. Requisitos não-funcionais
Performance: o cálculo dos cinco indicadores OTZ de um setor deve concluir em menos de 2 segundos; a análise
da IA (sob demanda) deve retornar em até 30 segundos.
Disponibilidade: a plataforma deve rodar sobre Supabase (PostgreSQL gerenciado, Auth, Storage, Edge
Functions), com disponibilidade adequada ao uso web em horário comercial; acesso exclusivamente via navegador
web (desktop/mobile responsivo).
Segurança (multi-tenant): isolamento de dados garantido por Row Level Security (RLS) no Supabase, com
helpers current_company_id() e is_master(); cada registro só é visível se pertencer à empresa do usuário ou
se o usuário for Master. Autenticação por e-mail e senha via Supabase Auth; apenas a OTTIMIZZARE cria os
acessos das empresas-clientes.
Proteção de chaves: a integração com a API da Anthropic (Claude) deve ocorrer exclusivamente via Supabase
Edge Functions (service role), nunca expondo chaves no frontend.
Storage: os arquivos de POP ficam em bucket privado, organizados por company_id/sector_id/, com acesso
restrito a membros da empresa ou ao Master.
LGPD/dados pessoais: o sistema armazena nomes de colaboradores e dados de empresas-clientes; o acesso
deve ser restrito por RLS, com possibilidade de desativar empresas e com tratamento desses dados limitado à
finalidade de dimensionamento de equipe. Recomenda-se registrar base legal e permitir exclusão de registros a
pedido.

7. Métricas de sucesso
1.

100% dos setores cadastrados com os cinco indicadores OTZ calculados e status
(sobrecarga/equilíbrio/ociosidade) definido.

2.

Redução de decisões por percepção: pelo menos 80% das decisões de dimensionamento passam a ser
baseadas nos indicadores e nas análises de IA do sistema.

3.

Tempo de geração de diagnóstico: 100% das análises da IA entregues em menos de 30 segundos após
solicitação.

4.

Isolamento de dados: 0 incidentes de uma empresa-cliente acessando dados de outra (verificado via RLS).

5.

Adoção multi-empresa: todas as empresas-clientes atendidas pela OTTIMIZZARE cadastradas e operando na
plataforma, cada uma com seu próprio acesso.

8. Fora de escopo
Sincronização automática com o Google Drive: os POPs são carregados manualmente por setor (upload); não
há integração automática de importação do Drive nesta versão.
Importação de planilhas/Excel: nesta versão os dados são inseridos manualmente via formulário, conforme você
indicou.
Alertas por e-mail ou WhatsApp: não há envio de notificações externas; todos os alertas e recomendações
aparecem somente dentro do sistema.
Múltiplos usuários por empresa-cliente: assume-se um gestor por empresa; perfis adicionais e granularidade de
permissões por usuário não estão no escopo inicial.
Definição numérica final das faixas de corte OTZ: os limites exatos que separam "sobrecarga" de "ociosidade"
seguem os conceitos informados e serão ajustados com você; a calibração fina das faixas não está fechada nesta
versão.
Integração com ERPs, sistemas de RH ou gestão de documentos externos: tudo é cadastrado do zero na
própria plataforma.
