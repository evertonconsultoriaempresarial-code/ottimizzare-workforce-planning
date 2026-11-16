-- =============================================================================
-- Teste ponta a ponta no banco real: duas empresas-clientes (Promed e Clínica
-- Vida), cada gestor cadastrando os próprios dados sob o RLS, cálculo dos 5
-- indicadores OTZ com o cenário real da Promed (555 conveniadas) e isolamento.
-- GERADO por tests/scenario/gen-sql.mjs a partir de tests/scenario/promed.mjs —
-- não edite à mão. Roda numa transação com ROLLBACK (não deixa dados).
-- Sucesso: "TESTE PONTA A PONTA PROMED PASSOU".
-- =============================================================================
begin;

create function pg_temp.check(ok boolean, msg text) returns void language plpgsql as $f$
begin
  if not coalesce(ok, false) then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok  %', msg;
end $f$;
create function pg_temp.err(cmd text, out code text, out msg text) language plpgsql as $f$
begin
  code := ''; msg := '';
  execute cmd;
exception when others then code := sqlstate; msg := sqlerrm;
end $f$;

-- Master cria as duas empresas e os gestores (o que create-company-client faz com service role)
insert into auth.users (id, email) values
  ('aaaaaaaa-1111-0000-0000-000000000000', 'e2e-master@test.local'),
  ('bbbbbbbb-1111-0000-0000-000000000000', 'paula@promed.test'),
  ('cccccccc-1111-0000-0000-000000000000', 'vitor@vida.test');
insert into public.companies (id, name, client_type, is_master, created_by) values
  ('a1111111-0000-0000-0000-000000000000', 'OTTIMIZZARE (teste)', 'b2b', true, null),
  ('b1111111-0000-0000-0000-000000000000', 'Promed', 'b2b', false, 'aaaaaaaa-1111-0000-0000-000000000000'),
  ('c1111111-0000-0000-0000-000000000000', 'Clínica Vida', 'b2c', false, 'aaaaaaaa-1111-0000-0000-000000000000');
insert into public.profiles (id, company_id, role, full_name, email) values
  ('aaaaaaaa-1111-0000-0000-000000000000', 'a1111111-0000-0000-0000-000000000000', 'master', 'Master', 'e2e-master@test.local'),
  ('bbbbbbbb-1111-0000-0000-000000000000', 'b1111111-0000-0000-0000-000000000000', 'company_manager', 'Paula Gestora', 'paula@promed.test'),
  ('cccccccc-1111-0000-0000-000000000000', 'c1111111-0000-0000-0000-000000000000', 'company_manager', 'Vitor Gestor', 'vitor@vida.test');

set local role authenticated;

-- Promed: cadastrado pelo próprio gestor, sob o RLS
select set_config('request.jwt.claim.sub', 'bbbbbbbb-1111-0000-0000-000000000000', true);
insert into public.sectors (company_id, name, daily_productive_hours) values
  (public.current_company_id(), 'Medicina do Trabalho', 36),
  (public.current_company_id(), 'SST / e-Social', 21),
  (public.current_company_id(), 'Administrativo', 28),
  (public.current_company_id(), 'Faturamento', 14),
  (public.current_company_id(), 'Agendamento', 21),
  (public.current_company_id(), 'Laudos', 7);
insert into public.employees (company_id, sector_id, full_name, tasks_per_employee)
select public.current_company_id(), s.id, v.n, v.t from public.sectors s,
  (values ('Medicina do Trabalho — colaborador 1', 14), ('Medicina do Trabalho — colaborador 2', 13), ('Medicina do Trabalho — colaborador 3', 15), ('Medicina do Trabalho — colaborador 4', 12), ('Medicina do Trabalho — colaborador 5', 14), ('Medicina do Trabalho — colaborador 6', 16)) v(n, t)
where s.name = 'Medicina do Trabalho';
insert into public.pops (company_id, sector_id, title, storage_path)
select public.current_company_id(), s.id, 'POP ' || g, public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 9) g where s.name = 'Medicina do Trabalho';
insert into storage.objects (bucket_id, name)
select 'pops', public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 9) g where s.name = 'Medicina do Trabalho';
insert into public.employees (company_id, sector_id, full_name, tasks_per_employee)
select public.current_company_id(), s.id, v.n, v.t from public.sectors s,
  (values ('SST / e-Social — colaborador 1', 18), ('SST / e-Social — colaborador 2', 17), ('SST / e-Social — colaborador 3', 19)) v(n, t)
where s.name = 'SST / e-Social';
insert into public.pops (company_id, sector_id, title, storage_path)
select public.current_company_id(), s.id, 'POP ' || g, public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 7) g where s.name = 'SST / e-Social';
insert into storage.objects (bucket_id, name)
select 'pops', public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 7) g where s.name = 'SST / e-Social';
insert into public.employees (company_id, sector_id, full_name, tasks_per_employee)
select public.current_company_id(), s.id, v.n, v.t from public.sectors s,
  (values ('Administrativo — colaborador 1', 8), ('Administrativo — colaborador 2', 9), ('Administrativo — colaborador 3', 7), ('Administrativo — colaborador 4', 8)) v(n, t)
where s.name = 'Administrativo';
insert into public.pops (company_id, sector_id, title, storage_path)
select public.current_company_id(), s.id, 'POP ' || g, public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 3) g where s.name = 'Administrativo';
insert into storage.objects (bucket_id, name)
select 'pops', public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 3) g where s.name = 'Administrativo';
insert into public.employees (company_id, sector_id, full_name, tasks_per_employee)
select public.current_company_id(), s.id, v.n, v.t from public.sectors s,
  (values ('Faturamento — colaborador 1', 11), ('Faturamento — colaborador 2', 12)) v(n, t)
where s.name = 'Faturamento';
insert into public.pops (company_id, sector_id, title, storage_path)
select public.current_company_id(), s.id, 'POP ' || g, public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 4) g where s.name = 'Faturamento';
insert into storage.objects (bucket_id, name)
select 'pops', public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 4) g where s.name = 'Faturamento';
insert into public.employees (company_id, sector_id, full_name, tasks_per_employee)
select public.current_company_id(), s.id, v.n, v.t from public.sectors s,
  (values ('Agendamento — colaborador 1', 10), ('Agendamento — colaborador 2', 9), ('Agendamento — colaborador 3', 10)) v(n, t)
where s.name = 'Agendamento';
insert into public.pops (company_id, sector_id, title, storage_path)
select public.current_company_id(), s.id, 'POP ' || g, public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 2) g where s.name = 'Agendamento';
insert into storage.objects (bucket_id, name)
select 'pops', public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 2) g where s.name = 'Agendamento';
insert into public.employees (company_id, sector_id, full_name, tasks_per_employee)
select public.current_company_id(), s.id, v.n, v.t from public.sectors s,
  (values ('Laudos — colaborador 1', 6)) v(n, t)
where s.name = 'Laudos';
insert into public.conveniadas (company_id, name, active)
select public.current_company_id(), 'Promed' || ' — conveniada ' || g, true from generate_series(1, 555) g;
insert into public.conveniadas (company_id, name, active)
select public.current_company_id(), 'Promed' || ' — contrato encerrado ' || g, false from generate_series(1, 12) g;

-- Clínica Vida: cadastrado pelo próprio gestor, sob o RLS
select set_config('request.jwt.claim.sub', 'cccccccc-1111-0000-0000-000000000000', true);
insert into public.sectors (company_id, name, daily_productive_hours) values
  (public.current_company_id(), 'Recepção', 14),
  (public.current_company_id(), 'Enfermagem', 21);
insert into public.employees (company_id, sector_id, full_name, tasks_per_employee)
select public.current_company_id(), s.id, v.n, v.t from public.sectors s,
  (values ('Recepção — colaborador 1', 9), ('Recepção — colaborador 2', 9)) v(n, t)
where s.name = 'Recepção';
insert into public.pops (company_id, sector_id, title, storage_path)
select public.current_company_id(), s.id, 'POP ' || g, public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 2) g where s.name = 'Recepção';
insert into storage.objects (bucket_id, name)
select 'pops', public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 2) g where s.name = 'Recepção';
insert into public.employees (company_id, sector_id, full_name, tasks_per_employee)
select public.current_company_id(), s.id, v.n, v.t from public.sectors s,
  (values ('Enfermagem — colaborador 1', 12), ('Enfermagem — colaborador 2', 11), ('Enfermagem — colaborador 3', 13)) v(n, t)
where s.name = 'Enfermagem';
insert into public.pops (company_id, sector_id, title, storage_path)
select public.current_company_id(), s.id, 'POP ' || g, public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 5) g where s.name = 'Enfermagem';
insert into storage.objects (bucket_id, name)
select 'pops', public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'
from public.sectors s, generate_series(1, 5) g where s.name = 'Enfermagem';
insert into public.conveniadas (company_id, name, active)
select public.current_company_id(), 'Clínica Vida' || ' — conveniada ' || g, true from generate_series(1, 40) g;

-- Promed: o gestor calcula e confere os 5 indicadores de cada setor
select set_config('request.jwt.claim.sub', 'bbbbbbbb-1111-0000-0000-000000000000', true);
do $$
declare j jsonb; r record;
begin
  j := public.calculate_company_indicators(public.current_company_id());
  perform pg_temp.check((j->>'calculated')::int = 5, 'Promed: 5 setores calculados' || ' ' || j::text);
  perform pg_temp.check(exists (select 1 from jsonb_array_elements(j->'skipped') x where x->>'name' = 'Laudos' and x->'missing' = '["POPs"]'::jsonb),
    'Promed: "Laudos" pulado por falta de POPs');
  select i.* into r from public.sector_indicators i join public.sectors s on s.id = i.sector_id
    where s.name = 'Medicina do Trabalho' and i.company_id = public.current_company_id() order by i.calculated_at desc limit 1;
  perform pg_temp.check(r.clients_per_employee = 92.5 and r.operational_load = 84 and r.documental_complexity = 9 and r.available_productive_hours = 36 and r.occupancy_index = 1.1667 and r.status = 'overload',
    'Promed / Medicina do Trabalho: clientes/colab 92.5 · carga 84 · POPs 9 · 36 h · ocupação 116.67% → overload'
    || ' (obtido: ' || row(r.clients_per_employee, r.operational_load, r.documental_complexity, r.available_productive_hours, r.occupancy_index, r.status)::text || ')');
  select i.* into r from public.sector_indicators i join public.sectors s on s.id = i.sector_id
    where s.name = 'SST / e-Social' and i.company_id = public.current_company_id() order by i.calculated_at desc limit 1;
  perform pg_temp.check(r.clients_per_employee = 185 and r.operational_load = 54 and r.documental_complexity = 7 and r.available_productive_hours = 21 and r.occupancy_index = 1.2857 and r.status = 'overload',
    'Promed / SST / e-Social: clientes/colab 185 · carga 54 · POPs 7 · 21 h · ocupação 128.57% → overload'
    || ' (obtido: ' || row(r.clients_per_employee, r.operational_load, r.documental_complexity, r.available_productive_hours, r.occupancy_index, r.status)::text || ')');
  select i.* into r from public.sector_indicators i join public.sectors s on s.id = i.sector_id
    where s.name = 'Administrativo' and i.company_id = public.current_company_id() order by i.calculated_at desc limit 1;
  perform pg_temp.check(r.clients_per_employee = 138.75 and r.operational_load = 32 and r.documental_complexity = 3 and r.available_productive_hours = 28 and r.occupancy_index = 0.5714 and r.status = 'idle',
    'Promed / Administrativo: clientes/colab 138.75 · carga 32 · POPs 3 · 28 h · ocupação 57.14% → idle'
    || ' (obtido: ' || row(r.clients_per_employee, r.operational_load, r.documental_complexity, r.available_productive_hours, r.occupancy_index, r.status)::text || ')');
  select i.* into r from public.sector_indicators i join public.sectors s on s.id = i.sector_id
    where s.name = 'Faturamento' and i.company_id = public.current_company_id() order by i.calculated_at desc limit 1;
  perform pg_temp.check(r.clients_per_employee = 277.5 and r.operational_load = 23 and r.documental_complexity = 4 and r.available_productive_hours = 14 and r.occupancy_index = 0.8214 and r.status = 'balanced',
    'Promed / Faturamento: clientes/colab 277.5 · carga 23 · POPs 4 · 14 h · ocupação 82.14% → balanced'
    || ' (obtido: ' || row(r.clients_per_employee, r.operational_load, r.documental_complexity, r.available_productive_hours, r.occupancy_index, r.status)::text || ')');
  select i.* into r from public.sector_indicators i join public.sectors s on s.id = i.sector_id
    where s.name = 'Agendamento' and i.company_id = public.current_company_id() order by i.calculated_at desc limit 1;
  perform pg_temp.check(r.clients_per_employee = 185 and r.operational_load = 29 and r.documental_complexity = 2 and r.available_productive_hours = 21 and r.occupancy_index = 0.6905 and r.status = 'idle',
    'Promed / Agendamento: clientes/colab 185 · carga 29 · POPs 2 · 21 h · ocupação 69.05% → idle'
    || ' (obtido: ' || row(r.clients_per_employee, r.operational_load, r.documental_complexity, r.available_productive_hours, r.occupancy_index, r.status)::text || ')');
end $$;

-- Clínica Vida: o gestor calcula e confere os 5 indicadores de cada setor
select set_config('request.jwt.claim.sub', 'cccccccc-1111-0000-0000-000000000000', true);
do $$
declare j jsonb; r record;
begin
  j := public.calculate_company_indicators(public.current_company_id());
  perform pg_temp.check((j->>'calculated')::int = 2, 'Clínica Vida: 2 setores calculados' || ' ' || j::text);
  select i.* into r from public.sector_indicators i join public.sectors s on s.id = i.sector_id
    where s.name = 'Recepção' and i.company_id = public.current_company_id() order by i.calculated_at desc limit 1;
  perform pg_temp.check(r.clients_per_employee = 20 and r.operational_load = 18 and r.documental_complexity = 2 and r.available_productive_hours = 14 and r.occupancy_index = 0.6429 and r.status = 'idle',
    'Clínica Vida / Recepção: clientes/colab 20 · carga 18 · POPs 2 · 14 h · ocupação 64.29% → idle'
    || ' (obtido: ' || row(r.clients_per_employee, r.operational_load, r.documental_complexity, r.available_productive_hours, r.occupancy_index, r.status)::text || ')');
  select i.* into r from public.sector_indicators i join public.sectors s on s.id = i.sector_id
    where s.name = 'Enfermagem' and i.company_id = public.current_company_id() order by i.calculated_at desc limit 1;
  perform pg_temp.check(r.clients_per_employee = 13.33 and r.operational_load = 36 and r.documental_complexity = 5 and r.available_productive_hours = 21 and r.occupancy_index = 0.8571 and r.status = 'balanced',
    'Clínica Vida / Enfermagem: clientes/colab 13.33 · carga 36 · POPs 5 · 21 h · ocupação 85.71% → balanced'
    || ' (obtido: ' || row(r.clients_per_employee, r.operational_load, r.documental_complexity, r.available_productive_hours, r.occupancy_index, r.status)::text || ')');
end $$;

-- Promed: distribuição de status
select set_config('request.jwt.claim.sub', 'bbbbbbbb-1111-0000-0000-000000000000', true);
do $$
begin
  perform pg_temp.check((select count(*) from (select distinct on (sector_id) status from public.sector_indicators order by sector_id, calculated_at desc) x where status = 'overload') = 2,
    'Promed: 2 setores em sobrecarga');
  perform pg_temp.check((select count(*) from (select distinct on (sector_id) status from public.sector_indicators order by sector_id, calculated_at desc) x where status = 'balanced') = 1,
    'Promed: 1 setor(es) em equilíbrio');
  perform pg_temp.check((select count(*) from (select distinct on (sector_id) status from public.sector_indicators order by sector_id, calculated_at desc) x where status = 'idle') = 2,
    'Promed: 2 setores em ociosidade');
end $$;

-- análises da IA gravadas pelo backend (service role), uma por empresa
reset role;
set local role service_role;
insert into public.ai_analyses (company_id, summary, model_used) values
  ('b1111111-0000-0000-0000-000000000000', 'Análise da Promed', 'claude-sonnet-5-5'),
  ('c1111111-0000-0000-0000-000000000000', 'Análise da Clínica Vida', 'claude-sonnet-5-5');
reset role;
set local role authenticated;

-- Promed nunca enxerga nem altera dados de Clínica Vida
select set_config('request.jwt.claim.sub', 'bbbbbbbb-1111-0000-0000-000000000000', true);
do $$
declare t text; n bigint; e record;
begin
  foreach t in array array['sectors','employees','conveniadas','pops','sector_indicators','ai_analyses','profiles'] loop
    execute format('select count(*) from public.%I where company_id = $1', t) into n using 'c1111111-0000-0000-0000-000000000000'::uuid;
    perform pg_temp.check(n = 0, format('Promed: 0 linhas de Clínica Vida em %s', t));
  end loop;
  select count(*) into n from public.companies where id = 'c1111111-0000-0000-0000-000000000000';
  perform pg_temp.check(n = 0, 'Promed: não vê a empresa Clínica Vida');
  select count(*) into n from storage.objects where name like 'c1111111-0000-0000-0000-000000000000/%';
  perform pg_temp.check(n = 0, 'Promed: não vê os arquivos de POP de Clínica Vida');
  select count(*) into n from public.conveniadas;
  perform pg_temp.check(n = 567, 'Promed: vê exatamente as próprias conveniadas (567)');
  e := pg_temp.err($c$insert into public.sectors (company_id, name) values ('c1111111-0000-0000-0000-000000000000', 'invasão')$c$);
  perform pg_temp.check(e.code = '42501', 'Promed: não cria setor em Clínica Vida');
  e := pg_temp.err($c$select public.calculate_company_indicators('c1111111-0000-0000-0000-000000000000')$c$);
  perform pg_temp.check(e.code = '42501', 'Promed: não calcula indicadores de Clínica Vida');
  execute $c$update public.conveniadas set active = false where company_id = 'c1111111-0000-0000-0000-000000000000'$c$;
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, 'Promed: não altera conveniadas de Clínica Vida');
end $$;

-- Clínica Vida nunca enxerga nem altera dados de Promed
select set_config('request.jwt.claim.sub', 'cccccccc-1111-0000-0000-000000000000', true);
do $$
declare t text; n bigint; e record;
begin
  foreach t in array array['sectors','employees','conveniadas','pops','sector_indicators','ai_analyses','profiles'] loop
    execute format('select count(*) from public.%I where company_id = $1', t) into n using 'b1111111-0000-0000-0000-000000000000'::uuid;
    perform pg_temp.check(n = 0, format('Clínica Vida: 0 linhas de Promed em %s', t));
  end loop;
  select count(*) into n from public.companies where id = 'b1111111-0000-0000-0000-000000000000';
  perform pg_temp.check(n = 0, 'Clínica Vida: não vê a empresa Promed');
  select count(*) into n from storage.objects where name like 'b1111111-0000-0000-0000-000000000000/%';
  perform pg_temp.check(n = 0, 'Clínica Vida: não vê os arquivos de POP de Promed');
  select count(*) into n from public.conveniadas;
  perform pg_temp.check(n = 40, 'Clínica Vida: vê exatamente as próprias conveniadas (40)');
  e := pg_temp.err($c$insert into public.sectors (company_id, name) values ('b1111111-0000-0000-0000-000000000000', 'invasão')$c$);
  perform pg_temp.check(e.code = '42501', 'Clínica Vida: não cria setor em Promed');
  e := pg_temp.err($c$select public.calculate_company_indicators('b1111111-0000-0000-0000-000000000000')$c$);
  perform pg_temp.check(e.code = '42501', 'Clínica Vida: não calcula indicadores de Promed');
  execute $c$update public.conveniadas set active = false where company_id = 'b1111111-0000-0000-0000-000000000000'$c$;
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, 'Clínica Vida: não altera conveniadas de Promed');
end $$;

-- Master vê as duas empresas e tudo delas
select set_config('request.jwt.claim.sub', 'aaaaaaaa-1111-0000-0000-000000000000', true);
do $$
declare n bigint; j jsonb;
begin
  select count(*) into n from public.companies where id in ('b1111111-0000-0000-0000-000000000000', 'c1111111-0000-0000-0000-000000000000');
  perform pg_temp.check(n = 2, 'Master: vê as duas empresas-clientes');
  select count(*) into n from public.conveniadas where company_id in ('b1111111-0000-0000-0000-000000000000', 'c1111111-0000-0000-0000-000000000000');
  perform pg_temp.check(n = 607, 'Master: vê as conveniadas das duas (607)');
  select count(*) into n from public.sectors where company_id in ('b1111111-0000-0000-0000-000000000000', 'c1111111-0000-0000-0000-000000000000');
  perform pg_temp.check(n = 8, 'Master: vê os setores das duas (8)');
  select count(*) into n from public.ai_analyses where company_id in ('b1111111-0000-0000-0000-000000000000', 'c1111111-0000-0000-0000-000000000000');
  perform pg_temp.check(n = 2, 'Master: vê as análises da IA das duas');
  select count(*) into n from storage.objects where name like 'b1111111-0000-0000-0000-000000000000/%' or name like 'c1111111-0000-0000-0000-000000000000/%';
  perform pg_temp.check(n = 32, 'Master: vê os arquivos de POP das duas');
  j := public.calculate_company_indicators('c1111111-0000-0000-0000-000000000000');
  perform pg_temp.check((j->>'calculated')::int = 2, 'Master: recalcula a Clínica Vida');
end $$;

reset role;
select 'TESTE PONTA A PONTA PROMED PASSOU' as resultado;
rollback;
