-- =============================================================================
-- Teste do bucket privado "pops" (Storage) — isolamento por pasta
-- company_id/sector_id/<arquivo>  (ESTRUTURA §2/§3, PRS RS-09)
--
-- Roda numa transação com ROLLBACK: não deixa arquivos nem dados.
-- Simula o que a Storage API faz com o JWT do usuário (insert/select/update/
-- delete em storage.objects sob o papel authenticated). Os arquivos aqui são
-- só registros de metadados — nenhum binário é gravado.
-- Sucesso: "TODOS OS TESTES DE STORAGE PASSARAM". Falha: "FALHOU: ...".
-- =============================================================================

begin;

-- O Supabase bloqueia DELETE direto em storage.objects por SQL; este ajuste
-- vale só dentro desta transação de teste (sem efeito fora do Supabase).
set local storage.allow_delete_query = 'true';

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'st-test-master@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'st-test-promed@test.local'),
  ('cccccccc-0000-0000-0000-000000000000', 'st-test-outra@test.local'),
  ('dddddddd-0000-0000-0000-000000000000', 'st-test-inativa@test.local');

insert into public.companies (id, name, client_type, is_master, active) values
  ('a0000000-0000-0000-0000-00000000000a', 'TESTE OTTIMIZZARE', 'b2b', true,  true),
  ('b0000000-0000-0000-0000-00000000000b', 'TESTE Promed',      'b2b', false, true),
  ('c0000000-0000-0000-0000-00000000000c', 'TESTE Outra',       'b2c', false, true),
  ('d0000000-0000-0000-0000-00000000000d', 'TESTE Inativa',     'b2b', false, false);

insert into public.profiles (id, company_id, role, email) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-00000000000a', 'master',          'st-test-master@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-00000000000b', 'company_manager', 'st-test-promed@test.local'),
  ('cccccccc-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-00000000000c', 'company_manager', 'st-test-outra@test.local'),
  ('dddddddd-0000-0000-0000-000000000000', 'd0000000-0000-0000-0000-00000000000d', 'company_manager', 'st-test-inativa@test.local');

insert into public.sectors (id, company_id, name) values
  ('5b000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-00000000000b', 'Medicina do Trabalho'),
  ('5c000000-0000-0000-0000-00000000000c', 'c0000000-0000-0000-0000-00000000000c', 'Administrativo'),
  ('5d000000-0000-0000-0000-00000000000d', 'd0000000-0000-0000-0000-00000000000d', 'Atendimento');

-- um arquivo já existente em cada empresa
insert into storage.objects (bucket_id, name) values
  ('pops', 'b0000000-0000-0000-0000-00000000000b/5b000000-0000-0000-0000-00000000000b/pop-aso.pdf'),
  ('pops', 'c0000000-0000-0000-0000-00000000000c/5c000000-0000-0000-0000-00000000000c/pop-outra.pdf'),
  ('pops', 'd0000000-0000-0000-0000-00000000000d/5d000000-0000-0000-0000-00000000000d/pop-inativa.pdf');

create function pg_temp.check(ok boolean, msg text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok  %', msg;
end $$;

create function pg_temp.must_deny(cmd text, msg text) returns void language plpgsql as $$
begin
  execute cmd;
  raise exception 'FALHOU (deveria ser recusado): %', msg;
exception when insufficient_privilege then
  raise notice 'ok  %', msg;
end $$;

create function pg_temp.affected(cmd text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute cmd;
  get diagnostics n = row_count;
  return n;
end $$;

-- 0. bucket
do $$
begin
  perform pg_temp.check(exists (select 1 from storage.buckets where id = 'pops' and public = false),
    'bucket pops existe e é privado');
end $$;

-- =============================================================================
-- 1. Gestor da Promed
-- =============================================================================
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000000', true);
do $$
declare own bigint; other bigint;
begin
  select count(*) filter (where name like 'b0000000-0000-0000-0000-00000000000b/%'),
         count(*) filter (where name not like 'b0000000-0000-0000-0000-00000000000b/%')
    into own, other from storage.objects where bucket_id = 'pops';
  perform pg_temp.check(own = 1 and other = 0, format('Promed: lista só arquivos da própria empresa (%s próprios, %s de outras)', own, other));

  perform pg_temp.check(pg_temp.affected($c$insert into storage.objects (bucket_id, name) values ('pops', 'b0000000-0000-0000-0000-00000000000b/5b000000-0000-0000-0000-00000000000b/novo-pop.pdf')$c$) = 1,
    'Promed: envia POP para company_id/sector_id/ próprio');
  perform pg_temp.must_deny($c$insert into storage.objects (bucket_id, name) values ('pops', 'c0000000-0000-0000-0000-00000000000c/5c000000-0000-0000-0000-00000000000c/invasao.pdf')$c$,
    'Promed: não envia para a pasta da Outra');
  perform pg_temp.must_deny($c$insert into storage.objects (bucket_id, name) values ('pops', 'b0000000-0000-0000-0000-00000000000b/5c000000-0000-0000-0000-00000000000c/x.pdf')$c$,
    'Promed: não usa setor de outra empresa dentro da própria pasta');
  perform pg_temp.must_deny($c$insert into storage.objects (bucket_id, name) values ('pops', 'b0000000-0000-0000-0000-00000000000b/x.pdf')$c$,
    'Promed: não envia sem a pasta do setor');
  perform pg_temp.must_deny($c$insert into storage.objects (bucket_id, name) values ('pops', 'b0000000-0000-0000-0000-00000000000b/5b000000-0000-0000-0000-00000000000b/sub/x.pdf')$c$,
    'Promed: não cria subpastas além de company_id/sector_id/');
  perform pg_temp.must_deny($c$insert into storage.objects (bucket_id, name) values ('pops', 'b0000000-0000-0000-0000-00000000000b/00000000-0000-0000-0000-000000000000/x.pdf')$c$,
    'Promed: não envia para setor inexistente');

  perform pg_temp.must_deny($c$update storage.objects set name = 'c0000000-0000-0000-0000-00000000000c/5c000000-0000-0000-0000-00000000000c/movido.pdf' where name like 'b0000000-0000-0000-0000-00000000000b/%pop-aso.pdf'$c$,
    'Promed: não move arquivo próprio para a pasta da Outra');
  perform pg_temp.check(pg_temp.affected($c$update storage.objects set name = 'c0000000-0000-0000-0000-00000000000c/5c000000-0000-0000-0000-00000000000c/x.pdf' where name like 'c0000000-0000-0000-0000-00000000000c/%'$c$) = 0,
    'Promed: não altera arquivo da Outra');
  perform pg_temp.check(pg_temp.affected($c$delete from storage.objects where name like 'c0000000-0000-0000-0000-00000000000c/%'$c$) = 0,
    'Promed: não exclui arquivo da Outra');
  perform pg_temp.check(pg_temp.affected($c$delete from storage.objects where name like 'b0000000-0000-0000-0000-00000000000b/%novo-pop.pdf'$c$) = 1,
    'Promed: exclui o próprio POP');
end $$;

-- =============================================================================
-- 2. Gestor da Outra
-- =============================================================================
select set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000000', true);
do $$
declare n bigint;
begin
  select count(*) into n from storage.objects where name like 'b0000000-0000-0000-0000-00000000000b/%';
  perform pg_temp.check(n = 0, 'Outra: não vê POPs da Promed');
  select count(*) into n from storage.objects where name like 'c0000000-0000-0000-0000-00000000000c/%';
  perform pg_temp.check(n = 1, 'Outra: vê os próprios POPs');
end $$;

-- =============================================================================
-- 3. Empresa desativada (RS-18)
-- =============================================================================
select set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000000', true);
do $$
declare n bigint;
begin
  select count(*) into n from storage.objects where bucket_id = 'pops';
  perform pg_temp.check(n = 0, 'Inativa: não vê nem os próprios POPs');
  perform pg_temp.must_deny($c$insert into storage.objects (bucket_id, name) values ('pops', 'd0000000-0000-0000-0000-00000000000d/5d000000-0000-0000-0000-00000000000d/x.pdf')$c$,
    'Inativa: não envia POP');
end $$;

-- =============================================================================
-- 4. Master
-- =============================================================================
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000000', true);
do $$
declare n bigint;
begin
  select count(*) into n from storage.objects where bucket_id = 'pops' and name like any (array['b0000000%', 'c0000000%', 'd0000000%']);
  perform pg_temp.check(n = 3, 'Master: vê POPs de todas as empresas');
  perform pg_temp.check(pg_temp.affected($c$insert into storage.objects (bucket_id, name) values ('pops', 'c0000000-0000-0000-0000-00000000000c/5c000000-0000-0000-0000-00000000000c/pop-master.pdf')$c$) = 1,
    'Master: envia POP para qualquer empresa');
  perform pg_temp.must_deny($c$insert into storage.objects (bucket_id, name) values ('pops', 'c0000000-0000-0000-0000-00000000000c/5b000000-0000-0000-0000-00000000000b/x.pdf')$c$,
    'Master: também respeita setor da mesma empresa no caminho');
end $$;

-- =============================================================================
-- 5. Visitante sem login
-- =============================================================================
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare n bigint;
begin
  select count(*) into n from storage.objects where bucket_id = 'pops';
  perform pg_temp.check(n = 0, 'anon: não vê nenhum POP');
  perform pg_temp.must_deny($c$insert into storage.objects (bucket_id, name) values ('pops', 'b0000000-0000-0000-0000-00000000000b/5b000000-0000-0000-0000-00000000000b/x.pdf')$c$,
    'anon: não envia POP');
end $$;

reset role;
select 'TODOS OS TESTES DE STORAGE PASSARAM' as resultado;

rollback;
