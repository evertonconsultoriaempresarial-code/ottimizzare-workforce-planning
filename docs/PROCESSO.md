> Extraído do PDF do pacote Builder (Viver de IA), 09/11/2026. Texto convertido automaticamente — tabelas podem ter perdido a formatação.

Processo do aplicativo
Como o aplicativo funciona, passo a passo, por papel de usuário

1. Visão geral
O OTTIMIZZARE Workforce Planning é uma plataforma web de gestão e dimensionamento de equipes baseada na
Metodologia de Dimensionamento OTZ (Workforce Planning). Ele resolve um problema real descrito por você:
hoje a decisão de "quantos colaboradores preciso por setor" é tomada pela percepção dos gestores, e não por dados.
O sistema cruza indicadores operacionais e de RH — como os 555 contratos ativos (Conveniadas) da Promed, a
carga de tarefas, a quantidade de POPs e as horas produtivas de cada setor — para calcular a capacidade real de
cada área e apontar sobrecarga ou ociosidade. A plataforma serve tanto a OTTIMIZZARE (consultoria que gerencia
várias empresas-clientes) quanto a cada empresa-cliente (como a Promed), que acessa somente seus próprios
dados. Além dos cálculos, uma IA integrada interpreta os resultados e gera recomendações em texto, inclusive
sugestões de redistribuição de colaboradores entre setores quando necessário.

2. Papéis de usuário
Administrador OTTIMIZZARE (Master): cadastra e gerencia todas as empresas-clientes, enxerga todos os
registros de todas as empresas e acompanha as análises de dimensionamento de cada uma.
Gestor da Empresa-Cliente (ex: Promed): acessa um painel restrito, vê e edita apenas os dados da sua própria
empresa (setores, colaboradores, clientes/Conveniadas, POPs e indicadores) e consulta as recomendações da IA.
IA de Análise (agente automático): não é uma pessoa, mas atua como um papel do sistema — interpreta os
indicadores calculados, identifica gargalos e gera recomendações textuais e sugestões de redistribuição de equipe.

3. Processo passo a passo por papel
Administrador OTTIMIZZARE (Master)
1.

Faz login no painel master com e-mail e senha.

2.

Cadastra uma nova empresa-cliente (ex: Promed), informando dados básicos e criando o acesso (e-mail e
senha) do gestor daquela empresa.

3.

Visualiza a lista de todas as empresas-clientes cadastradas e pode entrar em qualquer uma para acompanhar
seus dados.

4.

Consulta, para cada empresa, os indicadores de dimensionamento e as recomendações geradas pela IA.

5.

Acompanha a evolução das empresas (gargalos, sobrecargas, oportunidades de redistribuição) de forma
consolidada.

6.

Pode editar ou desativar o acesso de uma empresa-cliente quando necessário.

Gestor da Empresa-Cliente (ex: Promed)
1.

Faz login no painel restrito com o e-mail e senha criados pela OTTIMIZZARE.

2.

Define o perfil da empresa: tipo de cliente atendido (B2B ou B2C), conforme você pediu que cada empresa
cadastre o seu tipo de cliente.

3.

Cadastra seus setores (ex: Medicina do Trabalho, Administrativo, Atendimento).

4.

Cadastra os colaboradores de cada setor e as horas produtivas diárias disponíveis.

5.

Cadastra a quantidade de clientes/Conveniadas (ex: os 555 contratos ativos da Promed), informando que são
contratos permanentes que geram carga administrativa contínua.

6.

Registra a carga operacional de cada setor: quantidade de tarefas mapeadas por colaborador.

7.

Registra os POPs por setor — incluindo os que foram baixados do Drive já separados por setor — definindo a
complexidade documental de cada área.

8.

Com os dados preenchidos, o sistema calcula os cinco indicadores da metodologia OTZ: clientes por
colaborador, carga operacional, complexidade documental, horas produtivas disponíveis e índice de ocupação.

9.

Visualiza, para cada setor, se há sobrecarga, equilíbrio ou ociosidade.

10. Solicita a análise da IA e recebe recomendações em texto (ex: "o setor X está sobrecarregado, considere
realocar 2 colaboradores do setor Y") e sugestões de redistribuição.
11. Edita e atualiza os dados sempre que a realidade da empresa mudar e refaz a análise.

IA de Análise (agente automático)
1.

Recebe os indicadores já calculados de todos os setores da empresa.

2.

Interpreta os números e identifica gargalos e riscos de sobrecarga.

3.

Gera um texto explicativo com o diagnóstico de cada setor.

4.

Quando detecta desequilíbrio, sugere automaticamente a redistribuição de colaboradores entre setores — sem
necessariamente aumentar o quadro total.

5.

Entrega o resultado dentro do próprio sistema, para o gestor e para a OTTIMIZZARE.

4. Regras de negócio
Regra: cada empresa-cliente só enxerga e edita os próprios dados — nunca os de outra empresa.
Regra: apenas a OTTIMIZZARE (Master) pode cadastrar novas empresas-clientes e criar seus acessos.
Regra: a empresa-cliente pode cadastrar e editar seus próprios setores, colaboradores, clientes e POPs.
Regra: ao cadastrar o perfil, a empresa deve escolher o tipo de cliente (B2B ou B2C), o que caracteriza a natureza
da operação.
Regra: os cinco indicadores OTZ só são calculados quando os dados-base do setor (clientes, colaboradores,
tarefas, POPs e horas disponíveis) estiverem preenchidos.
Regra: clientes/Conveniadas contam como contratos ativos e permanentes — cada contrato gera carga
administrativa contínua, independente da quantidade de pessoas atendidas por mês.
Regra: o índice de ocupação é a relação entre a demanda operacional e a capacidade instalada de cada setor.
Regra: a IA só gera recomendações e sugestões de redistribuição após os indicadores do setor terem sido
calculados.
Regra: a sugestão de redistribuição prioriza equilibrar a carga entre setores sem obrigatoriamente aumentar o
quadro total de pessoal.
Regra: todas as recomendações e alertas são exibidos somente dentro do sistema — não há envio por e-mail ou
WhatsApp.
Regra: o acesso é feito exclusivamente via navegador web, com login por e-mail e senha.

5. Suposições assumidas

SUPOSIÇÃO: os POPs "baixados pelo Drive" são carregados/anexados ao sistema e associados ao setor
correspondente; assumi que o gestor faz esse upload manualmente por setor, já que você não detalhou se há
sincronização automática com o Drive.
SUPOSIÇÃO: as fórmulas exatas de cada indicador OTZ (ex: faixas que definem "sobrecarga" x "ociosidade")
seguem a definição descrita (ex: clientes por colaborador = nº de Conveniadas ÷ nº de colaboradores do setor);
assumi os limites de corte com base nos conceitos informados, pois você não forneceu os valores numéricos de
corte.
SUPOSIÇÃO: cada empresa-cliente tem um único gestor com acesso; não foi especificado se haverá múltiplos
usuários por empresa-cliente.
SUPOSIÇÃO: o histórico das análises fica disponível para consulta posterior dentro do sistema, permitindo
comparar a evolução do dimensionamento ao longo do tempo.
