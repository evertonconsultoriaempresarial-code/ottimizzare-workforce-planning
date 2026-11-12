-- =============================================================================
-- Teste das RPCs calculate_sector_indicators / calculate_company_indicators
-- (fórmulas OTZ, faixas de status, pré-condições, autorização e histórico).
-- Roda numa transação com ROLLBACK. Sucesso: "TODOS OS TESTES DE INDICADORES PASSARAM".
-- Valores esperados com os parâmetros padrão: 0,5 h por tarefa; sobrecarga > 100%;
-- ociosidade < 70% (docs/OTZ_CALCULO.md). Se recalibrar, ajuste este teste.
-- =============================================================================
begin;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'ind-master@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'ind-promed@test.local'),
  ('dddddddd-0000-0000-0000-000000000000', 'ind-inativa@test.local');
insert into public.companies (id, name, client_type, is_master, active) values
  ('a0000000-0000-0000-0000-00000000000a', 'TESTE OTTIMIZZARE', 'b2b', true,  true),
  ('b0000000-0000-0000-0000-00000000000b', 'TESTE Promed',      'b2b', false, true),
  ('c0000000-0000-0000-0000-00000000000c', 'TESTE Outra',       'b2b', false, true),
  ('d0000000-0000-0000-0000-00000000000d', 'TESTE Inativa',     'b2b', false, false);
insert into public.profiles (id, company_id, role, email) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-00000000000a', 'master',          'ind-master@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-00000000000b', 'company_manager', 'ind-promed@test.local'),
  ('dddddddd-0000-0000-0000-000000000000', 'd0000000-0000-0000-0000-00000000000d', 'company_manager', 'ind-inativa@test.local');

-- Promed: 3 conveniadas ativas + 1 inativa (a inativa NÃO conta, RS-08)
insert into public.conveniadas (company_id, name, active) values
  ('b0000000-0000-0000-0000-00000000000b', 'C1', true), ('b0000000-0000-0000-0000-00000000000b', 'C2', true),
  ('b0000000-0000-0000-0000-00000000000b', 'C3', true), ('b0000000-0000-0000-0000-00000000000b', 'C4 inativa', false),
  ('d0000000-0000-0000-0000-00000000000d', 'D1', true);

-- setores (horas = capacidade instalada do setor por dia)
insert into public.sectors (id, company_id, name, daily_productive_hours) values
  ('51000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'Medicina',    16),  -- 22 tarefas → 11 h → 68,75% → idle
  ('51000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-00000000000b', 'Administrativo', 8), -- 20 tarefas → 10 h → 125% → overload
  ('51000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-00000000000b', 'Faturamento', 10),  -- 16 tarefas → 8 h → 80% → balanced
  ('51000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-00000000000b', 'Limite 100',  10),  -- 20 tarefas → 10 h → 100% → balanced
  ('51000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-00000000000b', 'Limite 70',   10),  -- 14 tarefas → 7 h → 70% → balanced
  ('51000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-00000000000b', 'Vazio',        8),  -- sem colaboradores e sem POPs
  ('51000000-0000-0000-0000-000000000007', 'b0000000-0000-0000-0000-00000000000b', 'Sem horas',    0),  -- horas = 0
  ('5c000000-0000-0000-0000-00000000000c', 'c0000000-0000-0000-0000-00000000000c', 'Setor Outra', 8),
  ('5d000000-0000-0000-0000-00000000000d', 'd0000000-0000-0000-0000-00000000000d', 'Setor Inativa', 8);

insert into public.employees (company_id, sector_id, full_name, tasks_per_employee) values
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000001', 'A', 10),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000001', 'B', 12),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000002', 'C', 20),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000003', 'D', 8),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000003', 'E', 8),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000004', 'F', 20),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000005', 'G', 14),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000007', 'H', 5),
  ('c0000000-0000-0000-0000-00000000000c', '5c000000-0000-0000-0000-00000000000c', 'X', 5),
  ('d0000000-0000-0000-0000-00000000000d', '5d000000-0000-0000-0000-00000000000d', 'Y', 5);

insert into public.pops (company_id, sector_id, title) values
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000001', 'P1'),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000001', 'P2'),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000002', 'P3'),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000003', 'P4'),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000004', 'P5'),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000005', 'P6'),
  ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000007', 'P7'),
  ('c0000000-0000-0000-0000-00000000000c', '5c000000-0000-0000-0000-00000000000c', 'PX'),
  ('d0000000-0000-0000-0000-00000000000d', '5d000000-0000-0000-0000-00000000000d', 'PY');

create function pg_temp.check(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok  %', msg;
end $$;

-- executa e devolve o SQLSTATE do erro ('' se não houve erro) e a mensagem
create function pg_temp.err(cmd text, out code text, out msg text) language plpgsql as $$
begin
  code := ''; msg := '';
  execute cmd;
exception when others then
  code := sqlstate; msg := sqlerrm;
end $$;

-- =============================================================================
-- Gestor da Promed
-- =============================================================================
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000000', true);

do $$
declare r public.sector_indicators; e record; j jsonb;
begin
  -- Medicina: 3 conveniadas ativas / 2 colaboradores; 22 tarefas; 2 POPs; 16 h; 11 h / 16 h
  r := public.calculate_sector_indicators('51000000-0000-0000-0000-000000000001');
  perform pg_temp.check(r.clients_per_employee = 1.50, 'clients_per_employee = conveniadas ATIVAS ÷ colaboradores (3 ÷ 2 = 1,50)');
  perform pg_temp.check(r.operational_load = 22, 'operational_load = soma de tasks_per_employee (10 + 12 = 22)');
  perform pg_temp.check(r.documental_complexity = 2, 'documental_complexity = nº de POPs do setor (2)');
  perform pg_temp.check(r.available_productive_hours = 16, 'available_productive_hours = daily_productive_hours (16, RS-10)');
  perform pg_temp.check(r.occupancy_index = 0.6875, 'occupancy_index = demanda ÷ capacidade (22 × 0,5 h ÷ 16 h = 0,6875)');
  perform pg_temp.check(r.status = 'idle', 'status: 68,75% < 70% → idle (ociosidade)');
  perform pg_temp.check(r.company_id = 'b0000000-0000-0000-0000-00000000000b', 'snapshot gravado com o company_id do setor');

  r := public.calculate_sector_indicators('51000000-0000-0000-0000-000000000002');
  perform pg_temp.check(r.occupancy_index = 1.25 and r.status = 'overload', 'Administrativo: 10 h ÷ 8 h = 125% → overload (sobrecarga)');
  perform pg_temp.check(r.clients_per_employee = 3.00, 'Administrativo: 3 conveniadas ÷ 1 colaborador = 3,00');
  r := public.calculate_sector_indicators('51000000-0000-0000-0000-000000000003');
  perform pg_temp.check(r.occupancy_index = 0.80 and r.status = 'balanced', 'Faturamento: 8 h ÷ 10 h = 80% → balanced (equilíbrio)');
  r := public.calculate_sector_indicators('51000000-0000-0000-0000-000000000004');
  perform pg_temp.check(r.occupancy_index = 1.00 and r.status = 'balanced', 'limite: exatamente 100% ainda é equilíbrio');
  r := public.calculate_sector_indicators('51000000-0000-0000-0000-000000000005');
  perform pg_temp.check(r.occupancy_index = 0.70 and r.status = 'balanced', 'limite: exatamente 70% ainda é equilíbrio');

  -- pré-condição: dados-base incompletos
  e := pg_temp.err($c$select public.calculate_sector_indicators('51000000-0000-0000-0000-000000000006')$c$);
  perform pg_temp.check(e.code = 'OTZ01' and e.msg like '%colaboradores%' and e.msg like '%POPs%', 'setor sem colaboradores/POPs: recusa com OTZ01 listando o que falta (' || e.msg || ')');
  e := pg_temp.err($c$select public.calculate_sector_indicators('51000000-0000-0000-0000-000000000007')$c$);
  perform pg_temp.check(e.code = 'OTZ01' and e.msg like '%horas produtivas%', 'setor com 0 horas: recusa (sem divisão por zero)');

  -- autorização
  e := pg_temp.err($c$select public.calculate_sector_indicators('5c000000-0000-0000-0000-00000000000c')$c$);
  perform pg_temp.check(e.code = '42501', 'gestor não calcula setor de outra empresa (42501)');
  e := pg_temp.err($c$select public.calculate_company_indicators('c0000000-0000-0000-0000-00000000000c')$c$);
  perform pg_temp.check(e.code = '42501', 'gestor não recalcula outra empresa (42501)');
  e := pg_temp.err($c$select public.calculate_sector_indicators('00000000-0000-0000-0000-000000000000')$c$);
  perform pg_temp.check(e.code = 'P0002', 'setor inexistente → P0002');

  -- recalcular empresa: 5 calculados, 2 pulados com o motivo
  j := public.calculate_company_indicators('b0000000-0000-0000-0000-00000000000b');
  perform pg_temp.check((j->>'calculated')::int = 5, 'calculate_company_indicators: 5 setores calculados (' || j::text || ')');
  perform pg_temp.check(jsonb_array_length(j->'skipped') = 2
    and (select bool_or(x->>'name' = 'Vazio' and x->'missing' ? 'colaboradores' and x->'missing' ? 'POPs') from jsonb_array_elements(j->'skipped') x)
    and (select bool_or(x->>'name' = 'Sem horas' and x->'missing' ? 'horas produtivas') from jsonb_array_elements(j->'skipped') x),
    'calculate_company_indicators: pula "Vazio" e "Sem horas" informando o que falta');

  -- histórico: cada cálculo é um snapshot novo
  perform pg_temp.check((select count(*) from public.sector_indicators where sector_id = '51000000-0000-0000-0000-000000000001') = 2,
    'histórico: Medicina tem 2 snapshots (cálculo do setor + da empresa)');
  -- imutável
  e := pg_temp.err($c$update public.sector_indicators set status = 'overload'$c$);
  perform pg_temp.check(e.code = '42501', 'snapshot não pode ser alterado pelo gestor');
  -- o gestor não grava snapshot "na mão" (só via RPC)
  e := pg_temp.err($c$insert into public.sector_indicators (company_id, sector_id, status) values ('b0000000-0000-0000-0000-00000000000b', '51000000-0000-0000-0000-000000000001', 'balanced')$c$);
  perform pg_temp.check(e.code = '42501', 'insert direto em sector_indicators continua proibido (RS-19)');
end $$;

-- inativa: o setor é da empresa dela, mas a empresa está desativada (RS-18)
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000000', true);
do $$
declare e record;
begin
  e := pg_temp.err($c$select public.calculate_sector_indicators('5d000000-0000-0000-0000-00000000000d')$c$);
  perform pg_temp.check(e.code = '42501', 'empresa desativada: gestor não calcula nem os próprios setores');
end $$;

-- usuário autenticado sem profile (current_company_id() = NULL) também não calcula nada
select set_config('request.jwt.claim.sub', 'eeeeeeee-0000-0000-0000-000000000000', true);
do $$
declare e record;
begin
  e := pg_temp.err($c$select public.calculate_sector_indicators('51000000-0000-0000-0000-000000000001')$c$);
  perform pg_temp.check(e.code = '42501', 'usuário sem profile: não calcula setor de ninguém');
  e := pg_temp.err($c$select public.calculate_company_indicators('b0000000-0000-0000-0000-00000000000b')$c$);
  perform pg_temp.check(e.code = '42501', 'usuário sem profile: não recalcula empresa de ninguém');
end $$;

-- Master: calcula qualquer empresa; empresa sem conveniadas ativas é recusada pelo motivo certo
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000000', true);
do $$
declare e record; j jsonb;
begin
  e := pg_temp.err($c$select public.calculate_sector_indicators('5c000000-0000-0000-0000-00000000000c')$c$);
  perform pg_temp.check(e.code = 'OTZ01' and e.msg like '%conveniadas ativas%', 'Master: autorizado em outra empresa; recusa por falta de conveniadas ativas');
  j := public.calculate_company_indicators('b0000000-0000-0000-0000-00000000000b');
  perform pg_temp.check((j->>'calculated')::int = 5, 'Master: recalcula a empresa acompanhada');
end $$;

-- anon não executa as RPCs
reset role;
set local role anon;
do $$
declare e record;
begin
  e := pg_temp.err($c$select public.calculate_company_indicators('b0000000-0000-0000-0000-00000000000b')$c$);
  perform pg_temp.check(e.code = '42501', 'anon: sem permissão de executar as RPCs');
end $$;

reset role;
select 'TODOS OS TESTES DE INDICADORES PASSARAM' as resultado;
rollback;
