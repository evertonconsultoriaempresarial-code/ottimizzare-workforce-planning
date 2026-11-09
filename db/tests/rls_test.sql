-- =============================================================================
-- Teste de isolamento multi-tenant (RLS) — RF-03 / RS-04
--
-- Roda tudo numa transação e faz ROLLBACK no fim: não deixa dados no banco.
-- Pode ser rodado no SQL Editor do Supabase ou via psql. Se algum teste falhar,
-- a execução para com "FALHOU: ...". Se chegar ao fim, mostra
-- "TODOS OS TESTES DE RLS PASSARAM".
--
-- Personagens:
--   Master OTTIMIZZARE (aaaa…), gestor da Promed (bbbb…),
--   gestor da "Outra" (cccc…), gestor de empresa desativada (dddd…)
-- =============================================================================

begin;

-- ---------- massa de teste (como dono do banco, ignora RLS) ------------------
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'rls-test-master@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'rls-test-promed@test.local'),
  ('cccccccc-0000-0000-0000-000000000000', 'rls-test-outra@test.local'),
  ('dddddddd-0000-0000-0000-000000000000', 'rls-test-inativa@test.local');

insert into public.companies (id, name, client_type, is_master, active) values
  ('a0000000-0000-0000-0000-00000000000a', 'TESTE OTTIMIZZARE', 'b2b', true,  true),
  ('b0000000-0000-0000-0000-00000000000b', 'TESTE Promed',      'b2b', false, true),
  ('c0000000-0000-0000-0000-00000000000c', 'TESTE Outra',       'b2c', false, true),
  ('d0000000-0000-0000-0000-00000000000d', 'TESTE Inativa',     'b2b', false, false);

insert into public.profiles (id, company_id, role, full_name, email) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-00000000000a', 'master',          'Master',  'rls-test-master@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-00000000000b', 'company_manager', 'Gestor Promed', 'rls-test-promed@test.local'),
  ('cccccccc-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000c', 'company_manager', 'Gestor Outra',  'rls-test-outra@test.local'),
  ('dddddddd-0000-0000-0000-000000000000', 'd0000000-0000-0000-0000-00000000000d', 'company_manager', 'Gestor Inativa', 'rls-test-inativa@test.local');

insert into public.sectors (id, company_id, name, daily_productive_hours) values
  ('5b000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-00000000000b', 'Medicina do Trabalho', 8),
  ('5c000000-0000-0000-0000-00000000000c', 'c0000000-0000-0000-0000-00000000000c', 'Administrativo',       8),
  ('5d000000-0000-0000-0000-00000000000d', 'd0000000-0000-0000-0000-00000000000d', 'Atendimento',          8);

insert into public.employees (company_id, sector_id, full_name, tasks_per_employee) values
  ('b0000000-0000-0000-0000-00000000000b', '5b000000-0000-0000-0000-00000000000b', 'Colab Promed', 10),
  ('c0000000-0000-0000-0000-00000000000c', '5c000000-0000-0000-0000-00000000000c', 'Colab Outra',  10),
  ('d0000000-0000-0000-0000-00000000000d', '5d000000-0000-0000-0000-00000000000d', 'Colab Inativa', 10);

insert into public.conveniadas (company_id, name) values
  ('b0000000-0000-0000-0000-00000000000b', 'Conveniada Promed'),
  ('c0000000-0000-0000-0000-00000000000c', 'Conveniada Outra');

insert into public.pops (company_id, sector_id, title) values
  ('b0000000-0000-0000-0000-00000000000b', '5b000000-0000-0000-0000-00000000000b', 'POP Promed'),
  ('c0000000-0000-0000-0000-00000000000c', '5c000000-0000-0000-0000-00000000000c', 'POP Outra');

insert into public.sector_indicators (company_id, sector_id, status) values
  ('b0000000-0000-0000-0000-00000000000b', '5b000000-0000-0000-0000-00000000000b', 'balanced'),
  ('c0000000-0000-0000-0000-00000000000c', '5c000000-0000-0000-0000-00000000000c', 'overload');

insert into public.ai_analyses (company_id, summary) values
  ('b0000000-0000-0000-0000-00000000000b', 'Análise Promed'),
  ('c0000000-0000-0000-0000-00000000000c', 'Análise Outra');

-- Funções auxiliares do teste (temporárias: somem no rollback)
create function pg_temp.check(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok  %', msg;
end $$;

-- executa um comando que DEVE ser recusado com erro de permissão (42501)
create function pg_temp.must_deny(cmd text, msg text) returns void language plpgsql as $$
begin
  execute cmd;
  raise exception 'FALHOU (deveria ser recusado): %', msg;
exception when insufficient_privilege then
  raise notice 'ok  %', msg;
end $$;

-- executa um comando e devolve quantas linhas foram afetadas
create function pg_temp.affected(cmd text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute cmd;
  get diagnostics n = row_count;
  return n;
end $$;


-- =============================================================================
-- 1. Gestor da Promed
-- =============================================================================
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000000', true);

do $$
declare
  t text;
  promed constant uuid := 'b0000000-0000-0000-0000-00000000000b';
  own bigint; other bigint;
begin
  -- leitura: só a própria empresa, em TODAS as tabelas
  foreach t in array array['sectors','employees','conveniadas','pops','sector_indicators','ai_analyses','profiles'] loop
    execute format('select count(*) filter (where company_id = $1), count(*) filter (where company_id <> $1) from public.%I', t)
      into own, other using promed;
    perform pg_temp.check(own > 0 and other = 0, format('Promed: %s mostra só dados da própria empresa (%s próprios, %s de outras)', t, own, other));
  end loop;
  select count(*) into own from public.companies;
  perform pg_temp.check(own = 1, 'Promed: companies mostra só a própria empresa');

  -- escrita na empresa de outro tenant
  perform pg_temp.must_deny($c$insert into public.sectors (company_id, name) values ('c0000000-0000-0000-0000-00000000000c', 'Invasão')$c$,
    'Promed: não cria setor na empresa Outra');
  perform pg_temp.must_deny($c$insert into public.conveniadas (company_id, name) values ('c0000000-0000-0000-0000-00000000000c', 'Invasão')$c$,
    'Promed: não cria conveniada na empresa Outra');
  perform pg_temp.check(pg_temp.affected($c$update public.conveniadas set name = 'X' where company_id = 'c0000000-0000-0000-0000-00000000000c'$c$) = 0,
    'Promed: não altera conveniadas da Outra');
  perform pg_temp.check(pg_temp.affected($c$delete from public.employees where company_id = 'c0000000-0000-0000-0000-00000000000c'$c$) = 0,
    'Promed: não exclui colaboradores da Outra');
  perform pg_temp.check(pg_temp.affected($c$delete from public.sector_indicators where company_id = 'c0000000-0000-0000-0000-00000000000c'$c$) = 0,
    'Promed: não exclui indicadores da Outra');
  perform pg_temp.check(pg_temp.affected($c$update public.companies set name = 'X' where id = 'c0000000-0000-0000-0000-00000000000c'$c$) = 0,
    'Promed: não altera a empresa Outra');
  perform pg_temp.must_deny($c$update public.conveniadas set company_id = 'c0000000-0000-0000-0000-00000000000c' where company_id = 'b0000000-0000-0000-0000-00000000000b'$c$,
    'Promed: não move registro próprio para outra empresa');

  -- CRUD na própria empresa funciona
  perform pg_temp.check(pg_temp.affected($c$insert into public.sectors (company_id, name) values ('b0000000-0000-0000-0000-00000000000b', 'Novo setor')$c$) = 1,
    'Promed: cria setor na própria empresa');
  perform pg_temp.check(pg_temp.affected($c$update public.employees set tasks_per_employee = 15 where company_id = 'b0000000-0000-0000-0000-00000000000b'$c$) = 1,
    'Promed: edita colaborador da própria empresa');
  perform pg_temp.check(pg_temp.affected($c$delete from public.conveniadas where company_id = 'b0000000-0000-0000-0000-00000000000b'$c$) = 1,
    'Promed: exclui conveniada da própria empresa');

  -- companies: só Master cria; manager edita a própria sem mudar is_master/active
  perform pg_temp.must_deny($c$insert into public.companies (name, client_type) values ('Nova', 'b2b')$c$,
    'Promed: não cadastra empresa');
  perform pg_temp.check(pg_temp.affected($c$update public.companies set client_type = 'b2c' where id = 'b0000000-0000-0000-0000-00000000000b'$c$) = 1,
    'Promed: edita o perfil da própria empresa (client_type)');
  perform pg_temp.must_deny($c$update public.companies set is_master = true where id = 'b0000000-0000-0000-0000-00000000000b'$c$,
    'Promed: não se torna empresa master (is_master)');
  perform pg_temp.must_deny($c$update public.companies set active = false where id = 'b0000000-0000-0000-0000-00000000000b'$c$,
    'Promed: não altera active da própria empresa');
  perform pg_temp.check(pg_temp.affected($c$delete from public.companies where id = 'b0000000-0000-0000-0000-00000000000b'$c$) = 0,
    'Promed: não exclui empresa');

  -- profiles: só Master cria; usuário edita só o próprio nome
  perform pg_temp.must_deny($c$insert into public.profiles (id, company_id, role, email) values ('cccccccc-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-00000000000b', 'company_manager', 'x@x')$c$,
    'Promed: não cria profile');
  perform pg_temp.check(pg_temp.affected($c$update public.profiles set full_name = 'Novo Nome' where id = 'bbbbbbbb-0000-0000-0000-000000000000'$c$) = 1,
    'Promed: edita o próprio nome');
  perform pg_temp.must_deny($c$update public.profiles set role = 'master' where id = 'bbbbbbbb-0000-0000-0000-000000000000'$c$,
    'Promed: não se promove a master');
  perform pg_temp.must_deny($c$update public.profiles set company_id = 'c0000000-0000-0000-0000-00000000000c' where id = 'bbbbbbbb-0000-0000-0000-000000000000'$c$,
    'Promed: não troca de empresa');
  perform pg_temp.check(pg_temp.affected($c$delete from public.profiles where id = 'bbbbbbbb-0000-0000-0000-000000000000'$c$) = 0,
    'Promed: não exclui profile');

  -- sector_indicators / ai_analyses: só service role insere; ninguém altera
  perform pg_temp.must_deny($c$insert into public.sector_indicators (company_id, sector_id, status) values ('b0000000-0000-0000-0000-00000000000b', '5b000000-0000-0000-0000-00000000000b', 'idle')$c$,
    'Promed: não insere sector_indicators direto (RS-19)');
  perform pg_temp.must_deny($c$insert into public.ai_analyses (company_id, summary) values ('b0000000-0000-0000-0000-00000000000b', 'fake')$c$,
    'Promed: não insere ai_analyses direto (RS-19)');
  perform pg_temp.must_deny($c$update public.sector_indicators set status = 'idle' where company_id = 'b0000000-0000-0000-0000-00000000000b'$c$,
    'Promed: não altera snapshot de indicadores');
  perform pg_temp.must_deny($c$update public.ai_analyses set summary = 'x' where company_id = 'b0000000-0000-0000-0000-00000000000b'$c$,
    'Promed: não altera análise da IA');
  perform pg_temp.check(pg_temp.affected($c$delete from public.ai_analyses where company_id = 'b0000000-0000-0000-0000-00000000000b'$c$) = 1,
    'Promed: exclui análise da IA da própria empresa');
end $$;

-- =============================================================================
-- 2. Gestor da Outra (simétrico: não vê a Promed)
-- =============================================================================
select set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000000', true);
do $$
declare n bigint;
begin
  select count(*) into n from public.sectors where company_id = 'b0000000-0000-0000-0000-00000000000b';
  perform pg_temp.check(n = 0, 'Outra: não vê setores da Promed');
  select count(*) into n from public.employees where company_id = 'b0000000-0000-0000-0000-00000000000b';
  perform pg_temp.check(n = 0, 'Outra: não vê colaboradores da Promed');
  select count(*) into n from public.companies where id = 'b0000000-0000-0000-0000-00000000000b';
  perform pg_temp.check(n = 0, 'Outra: não vê a empresa Promed');
end $$;

-- =============================================================================
-- 3. Gestor de empresa desativada (RS-18): perde todo acesso
-- =============================================================================
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000000', true);
do $$
declare n bigint;
begin
  select count(*) into n from public.companies;  perform pg_temp.check(n = 0, 'Inativa: não vê nenhuma empresa');
  select count(*) into n from public.sectors;    perform pg_temp.check(n = 0, 'Inativa: não vê nem os próprios setores');
  select count(*) into n from public.employees;  perform pg_temp.check(n = 0, 'Inativa: não vê nem os próprios colaboradores');
  select count(*) into n from public.profiles where id = 'dddddddd-0000-0000-0000-000000000000';
  perform pg_temp.check(n = 1, 'Inativa: lê o próprio profile (para o /login exibir "acesso desativado")');
  select count(*) into n from public.profiles where id <> 'dddddddd-0000-0000-0000-000000000000';
  perform pg_temp.check(n = 0, 'Inativa: não lê nenhum outro profile');
  perform pg_temp.check(pg_temp.affected($c$update public.profiles set full_name = 'x' where id = 'dddddddd-0000-0000-0000-000000000000'$c$) = 0,
    'Inativa: não edita o próprio profile');
  perform pg_temp.must_deny($c$insert into public.sectors (company_id, name) values ('d0000000-0000-0000-0000-00000000000d', 'x')$c$,
    'Inativa: não cria setor');
end $$;

-- =============================================================================
-- 4. Master OTTIMIZZARE: vê e gerencia todas as empresas
-- =============================================================================
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000000', true);
do $$
declare n bigint;
begin
  select count(*) into n from public.companies where name like 'TESTE %';
  perform pg_temp.check(n = 4, 'Master: vê todas as empresas');
  select count(distinct company_id) into n from public.sectors where name in ('Medicina do Trabalho','Administrativo','Atendimento');
  perform pg_temp.check(n >= 3, 'Master: vê setores de todas as empresas');
  perform pg_temp.check(pg_temp.affected($c$insert into public.companies (name, client_type) values ('TESTE Nova', 'b2b')$c$) = 1,
    'Master: cadastra empresa');
  perform pg_temp.check(pg_temp.affected($c$update public.companies set active = true where id = 'd0000000-0000-0000-0000-00000000000d'$c$) = 1,
    'Master: reativa empresa');
  perform pg_temp.check(pg_temp.affected($c$update public.conveniadas set notes = 'revisado' where company_id = 'c0000000-0000-0000-0000-00000000000c'$c$) = 1,
    'Master: edita dados de uma empresa-cliente');
  perform pg_temp.check(pg_temp.affected($c$update public.profiles set role = 'company_manager' where id = 'cccccccc-0000-0000-0000-000000000000'$c$) = 1,
    'Master: edita profile de outro usuário');
  perform pg_temp.must_deny($c$insert into public.ai_analyses (company_id, summary) values ('b0000000-0000-0000-0000-00000000000b', 'fake')$c$,
    'Master: também não insere ai_analyses direto (só service role)');
end $$;

-- =============================================================================
-- 5. Visitante sem login (anon)
-- =============================================================================
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare n bigint;
begin
  select count(*) into n from public.companies; perform pg_temp.check(n = 0, 'anon: não vê empresas');
  select count(*) into n from public.profiles;  perform pg_temp.check(n = 0, 'anon: não vê profiles');
  perform pg_temp.must_deny($c$insert into public.sectors (company_id, name) values ('b0000000-0000-0000-0000-00000000000b', 'x')$c$,
    'anon: não cria setor');
end $$;

-- =============================================================================
-- 6. service_role (Edge Functions / RPCs)
-- =============================================================================
reset role;
set local role service_role;
do $$
begin
  perform pg_temp.check(pg_temp.affected($c$insert into public.sector_indicators (company_id, sector_id, status) values ('b0000000-0000-0000-0000-00000000000b', '5b000000-0000-0000-0000-00000000000b', 'idle')$c$) = 1,
    'service_role: insere snapshot de indicadores');
  perform pg_temp.check(pg_temp.affected($c$insert into public.ai_analyses (company_id, summary) values ('b0000000-0000-0000-0000-00000000000b', 'Diagnóstico')$c$) = 1,
    'service_role: insere análise da IA');
  perform pg_temp.must_deny($c$update public.sector_indicators set status = 'overload'$c$,
    'service_role: nem ele altera snapshot (imutável)');
end $$;

reset role;
select 'TODOS OS TESTES DE RLS PASSARAM' as resultado;

rollback;
