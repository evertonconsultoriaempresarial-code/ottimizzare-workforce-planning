# Cálculo dos indicadores OTZ

Implementado em `db/schemas.sql` (seção 7) pelas RPCs `calculate_sector_indicators(p_sector_id)`
e `calculate_company_indicators(p_company_id)`. Testado em `db/tests/indicators_test.sql`.

> **Atenção — parâmetros a calibrar com a OTTIMIZZARE.** O pacote (PRD, PROCESSO, FUNCTIONS) não
> define como medir a *demanda* e a *capacidade*, nem as faixas de corte do status; o PRD diz que
> "serão ajustadas com você". Os valores abaixo são **suposições explícitas** e ficam todos no
> topo de `calculate_sector_indicators` (bloco `parâmetros OTZ`). Ao mudá-los, ajuste também os
> valores esperados em `db/tests/indicators_test.sql`.

## Parâmetros

| Parâmetro | Valor atual | Significado |
|---|---|---|
| `c_hours_per_task` | **0,5 h** | Tempo de trabalho diário que cada tarefa mapeada consome |
| `c_overload_above` | **1,00** (100%) | Acima disso o setor está em **sobrecarga** |
| `c_idle_below` | **0,70** (70%) | Abaixo disso o setor está em **ociosidade** |

## Pré-condição (PROCESSO §4)

Só calcula se o setor tiver: conveniadas **ativas** na empresa, ao menos um colaborador, tarefas
mapeadas (soma > 0), ao menos um POP e horas produtivas > 0. Caso contrário a RPC responde com o
código `OTZ01` e a lista do que falta; `calculate_company_indicators` pula o setor e o informa em
`skipped`.

## Fórmulas

| Indicador | Coluna | Fórmula |
|---|---|---|
| Clientes por colaborador | `clients_per_employee` | conveniadas ativas da empresa ÷ colaboradores do setor (2 casas) |
| Carga operacional | `operational_load` | soma de `tasks_per_employee` do setor |
| Complexidade documental | `documental_complexity` | nº de POPs do setor |
| Horas produtivas disponíveis | `available_productive_hours` | `daily_productive_hours` do setor (PRS RS-10) |
| Índice de ocupação | `occupancy_index` | demanda ÷ capacidade (4 casas) |

- **Capacidade instalada (h/dia)** = `daily_productive_hours` — total do setor por dia, somando a equipe.
- **Demanda operacional (h/dia)** = `operational_load × c_hours_per_task`.
- A tela `/indicators` mostra também a **folga** (capacidade − demanda), positiva ou negativa.

## Status

| Índice de ocupação | Status |
|---|---|
| > 100% | `overload` — Sobrecarga |
| 70% a 100% (inclusive) | `balanced` — Equilíbrio |
| < 70% | `idle` — Ociosidade |

## Exemplo (Promed, Medicina do Trabalho)

3 conveniadas ativas, 2 colaboradores com 10 e 12 tarefas, 2 POPs, 16 h/dia:
clientes/colaborador = 1,50 · carga = 22 · complexidade = 2 · horas = 16 ·
demanda = 22 × 0,5 = 11 h · ocupação = 11 ÷ 16 = 68,75% → **ociosidade** (folga de 5 h/dia).

## Histórico

Cada cálculo grava um snapshot novo e imutável em `sector_indicators` (trigger
`handle_new_sector_indicator`). A tela mostra o último de cada setor e quantos existem.
