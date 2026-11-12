-- =============================================================================
-- OTTIMIZZARE Workforce Planning — db/schemas.sql
-- Fonte dos nomes: docs/ESTRUTURA.md §1 (modelo de dados) e §2 (RLS).
--
-- Como rodar: Supabase > SQL Editor > colar este arquivo inteiro > Run.
-- O script é idempotente (pode ser rodado de novo sem erro) e transacional
-- (se algo falhar, nada é aplicado).
--
-- Conteúdo:
--   1. 8 tabelas, com CHECKs e FKs
--   2. índices de docs/ESTRUTURA.md
--   3. helpers SECURITY DEFINER current_company_id() e is_master()
--   4. RLS habilitado em todas as tabelas
--   5. policies por operação (tabela de docs/ESTRUTURA.md §2), triggers que
--      protegem colunas sensíveis e o trigger de imutabilidade de
--      sector_indicators. Teste: db/tests/rls_test.sql
--
--   6. bucket privado "pops" no Storage com policies por pasta
--      company_id/sector_id/. Teste: db/tests/storage_test.sql
--
--   7. RPCs calculate_sector_indicators / calculate_company_indicators
--      (fórmulas e parâmetros em docs/OTZ_CALCULO.md). Teste: db/tests/indicators_test.sql
--
-- Ainda NÃO contém: trigger set_profile_on_signup.
-- =============================================================================

begin;

-- gen_random_uuid() é nativo no Postgres 13+ (Supabase usa 15+).

-- -----------------------------------------------------------------------------
-- 1. Tabelas
-- -----------------------------------------------------------------------------

-- companies: cada empresa-cliente (ex: Promed) e a própria OTTIMIZZARE (is_master)
create table if not exists public.companies (
  id          uuid        primary key default gen_random_uuid(),
  name        text        not null,
  client_type text        not null constraint companies_client_type_check
                            check (client_type in ('b2b', 'b2c')),
  is_master   boolean     not null default false,
  active      boolean     not null default true,
  created_by  uuid        references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- profiles: liga auth.users à empresa e ao papel
create table if not exists public.profiles (
  id          uuid        primary key references auth.users (id) on delete cascade,
  company_id  uuid        not null references public.companies (id) on delete cascade,
  role        text        not null constraint profiles_role_check
                            check (role in ('master', 'company_manager')),
  full_name   text,
  email       text        not null,
  created_at  timestamptz not null default now()
);

-- sectors: setores de uma empresa-cliente
create table if not exists public.sectors (
  id                     uuid        primary key default gen_random_uuid(),
  company_id             uuid        not null references public.companies (id) on delete cascade,
  name                   text        not null,
  daily_productive_hours numeric     not null default 0
                           constraint sectors_daily_productive_hours_check
                           check (daily_productive_hours >= 0),          -- RS-06
  created_at             timestamptz not null default now(),
  -- alvo das FKs compostas abaixo: garante que employees/pops/sector_indicators
  -- apontem para um setor da MESMA empresa (RS-07, isolamento multi-tenant)
  constraint sectors_id_company_id_key unique (id, company_id)
);

-- employees: colaboradores por setor (carga operacional)
create table if not exists public.employees (
  id                 uuid        primary key default gen_random_uuid(),
  company_id         uuid        not null references public.companies (id) on delete cascade,
  sector_id          uuid        not null,
  full_name          text        not null,
  tasks_per_employee integer     not null default 0
                       constraint employees_tasks_per_employee_check
                       check (tasks_per_employee >= 0),
  created_at         timestamptz not null default now(),
  -- restrict: excluir um setor com colaboradores exige realocá-los antes
  constraint employees_sector_same_company_fkey
    foreign key (sector_id, company_id) references public.sectors (id, company_id) on delete restrict
);

-- conveniadas: contratos ativos/permanentes (ex: os 555 da Promed)
create table if not exists public.conveniadas (
  id          uuid        primary key default gen_random_uuid(),
  company_id  uuid        not null references public.companies (id) on delete cascade,
  name        text        not null,
  active      boolean     not null default true,
  notes       text,
  created_at  timestamptz not null default now()
);

-- pops: Procedimentos Operacionais Padrão por setor (complexidade documental)
create table if not exists public.pops (
  id           uuid        primary key default gen_random_uuid(),
  company_id   uuid        not null references public.companies (id) on delete cascade,
  sector_id    uuid        not null,
  title        text        not null,
  storage_path text,
  created_at   timestamptz not null default now(),
  constraint pops_sector_same_company_fkey
    foreign key (sector_id, company_id) references public.sectors (id, company_id) on delete restrict
);

-- sector_indicators: snapshot dos 5 indicadores OTZ de um setor (histórico)
create table if not exists public.sector_indicators (
  id                         uuid        primary key default gen_random_uuid(),
  company_id                 uuid        not null references public.companies (id) on delete cascade,
  sector_id                  uuid        not null,
  clients_per_employee       numeric,
  operational_load           numeric,
  documental_complexity      integer,
  available_productive_hours numeric,
  occupancy_index            numeric,
  status                     text        constraint sector_indicators_status_check
                                           check (status in ('overload', 'balanced', 'idle')),  -- RS-13
  calculated_at              timestamptz not null default now(),
  -- cascade: o histórico de um setor excluído não tem mais a quem se referir
  constraint sector_indicators_sector_same_company_fkey
    foreign key (sector_id, company_id) references public.sectors (id, company_id) on delete cascade
);

-- ai_analyses: diagnóstico da IA + sugestões de redistribuição
create table if not exists public.ai_analyses (
  id                        uuid        primary key default gen_random_uuid(),
  company_id                uuid        not null references public.companies (id) on delete cascade,
  summary                   text        not null,
  redistribution_suggestions jsonb,
  model_used                text,
  requested_by              uuid        references auth.users (id) on delete set null,
  created_at                timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. Índices (nomes literais de docs/ESTRUTURA.md)
-- -----------------------------------------------------------------------------

create index if not exists idx_companies_active                  on public.companies (active);
create index if not exists idx_companies_created_by              on public.companies (created_by);
create index if not exists idx_profiles_company_id               on public.profiles (company_id);
create index if not exists idx_profiles_role                     on public.profiles (role);
create index if not exists idx_sectors_company_id                on public.sectors (company_id);
create index if not exists idx_employees_company_id              on public.employees (company_id);
create index if not exists idx_employees_sector_id               on public.employees (sector_id);
create index if not exists idx_conveniadas_company_id            on public.conveniadas (company_id);
create index if not exists idx_conveniadas_active                on public.conveniadas (active);
create index if not exists idx_pops_company_id                   on public.pops (company_id);
create index if not exists idx_pops_sector_id                    on public.pops (sector_id);
create index if not exists idx_sector_indicators_company_id      on public.sector_indicators (company_id);
create index if not exists idx_sector_indicators_sector_id       on public.sector_indicators (sector_id);
create index if not exists idx_sector_indicators_calculated_at   on public.sector_indicators (calculated_at);
create index if not exists idx_ai_analyses_company_id            on public.ai_analyses (company_id);
create index if not exists idx_ai_analyses_created_at            on public.ai_analyses (created_at);

-- -----------------------------------------------------------------------------
-- 3. Helpers de RLS (SECURITY DEFINER: leem profiles ignorando o RLS dela,
--    o que evita recursão quando as policies de profiles usarem estas funções)
-- -----------------------------------------------------------------------------

-- company_id do usuário logado. Retorna null (→ RLS nega tudo) se não houver
-- profile ou se a empresa estiver desativada (companies.active = false, RS-18).
create or replace function public.current_company_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.company_id
  from public.profiles p
  join public.companies c on c.id = p.company_id
  where p.id = auth.uid() and c.active
$$;

-- true se o usuário logado tem role = 'master' (e sua empresa está ativa)
create or replace function public.is_master()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role = 'master'
     from public.profiles p
     join public.companies c on c.id = p.company_id
     where p.id = auth.uid() and c.active),
    false
  )
$$;

comment on function public.current_company_id() is 'Helper de RLS: company_id do usuário autenticado (docs/FUNCTIONS.md).';
comment on function public.is_master()          is 'Helper de RLS: true se o usuário autenticado é Master OTTIMIZZARE (docs/FUNCTIONS.md).';

-- Só usuários logados (e o backend) executam os helpers.
revoke execute on function public.current_company_id() from public, anon;
revoke execute on function public.is_master()          from public, anon;
grant  execute on function public.current_company_id() to authenticated, service_role;
grant  execute on function public.is_master()          to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. RLS habilitado em todas as tabelas (SKILL.md: "toda tabela nasce com RLS").
--    Sem policies, anon/authenticated não leem nem gravam nada até a tarefa 3.
-- -----------------------------------------------------------------------------

alter table public.companies         enable row level security;
alter table public.profiles          enable row level security;
alter table public.sectors           enable row level security;
alter table public.employees         enable row level security;
alter table public.conveniadas       enable row level security;
alter table public.pops              enable row level security;
alter table public.sector_indicators enable row level security;
alter table public.ai_analyses       enable row level security;

-- -----------------------------------------------------------------------------
-- 5. Policies RLS — tabela de docs/ESTRUTURA.md §2
--    Regra do tenant: company_id = current_company_id() OU is_master().
--    Policies valem só para "authenticated"; anon não tem nenhuma (nega tudo).
--    service_role ignora o RLS (é como as Edge Functions/RPCs gravam).
--    Os helpers vão entre (select ...) para o Postgres avaliá-los 1x por query.
-- -----------------------------------------------------------------------------

-- companies ------------------------------------------------------------------
-- SELECT: Master vê todas; manager só a própria
drop policy if exists companies_select on public.companies;
create policy companies_select on public.companies for select to authenticated
  using ((select public.is_master()) or id = (select public.current_company_id()));

-- INSERT: só Master
drop policy if exists companies_insert on public.companies;
create policy companies_insert on public.companies for insert to authenticated
  with check ((select public.is_master()));

-- UPDATE: Master qualquer; manager só a própria (colunas protegidas pelo trigger abaixo)
drop policy if exists companies_update on public.companies;
create policy companies_update on public.companies for update to authenticated
  using ((select public.is_master()) or id = (select public.current_company_id()))
  with check ((select public.is_master()) or id = (select public.current_company_id()));

-- DELETE: só Master (o caminho normal é soft-delete via active)
drop policy if exists companies_delete on public.companies;
create policy companies_delete on public.companies for delete to authenticated
  using ((select public.is_master()));

-- Manager não altera is_master (ESTRUTURA §2) nem active/created_by
-- (desativar é exclusivo do Master via deactivate-company, RS-18).
create or replace function public.protect_company_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not public.is_master() then
    if new.is_master  is distinct from old.is_master  then raise exception 'Somente o Master pode alterar is_master' using errcode = '42501'; end if;
    if new.active     is distinct from old.active     then raise exception 'Somente o Master pode ativar/desativar empresas' using errcode = '42501'; end if;
    if new.created_by is distinct from old.created_by then raise exception 'created_by não pode ser alterado' using errcode = '42501'; end if;
  end if;
  return new;
end
$$;
drop trigger if exists protect_company_columns on public.companies;
create trigger protect_company_columns before update on public.companies
  for each row execute function public.protect_company_columns();

-- profiles -------------------------------------------------------------------
-- SELECT: Master vê todos; manager vê os da própria empresa.
-- Todo usuário também lê o PRÓPRIO profile, mesmo com a empresa desativada:
-- é assim que o /login distingue "acesso desativado" de "usuário sem perfil"
-- (o profile aparece, mas a empresa não — docs/PAGINAS.md /login).
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using ((select public.is_master())
         or company_id = (select public.current_company_id())
         or id = (select auth.uid()));

-- INSERT: só Master (cria o gestor ao cadastrar a empresa)
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check ((select public.is_master()));

-- UPDATE: Master qualquer; o próprio usuário edita o próprio registro
-- (o trigger abaixo restringe o usuário comum a full_name)
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using ((select public.is_master()) or (id = (select auth.uid()) and company_id = (select public.current_company_id())))
  with check ((select public.is_master()) or (id = (select auth.uid()) and company_id = (select public.current_company_id())));

-- DELETE: só Master
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete to authenticated
  using ((select public.is_master()));

-- "o próprio usuário edita o próprio nome": não-Master só muda full_name
-- (impede um gestor de se promover a master ou trocar de empresa)
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not public.is_master() then
    if new.id         is distinct from old.id
    or new.company_id is distinct from old.company_id
    or new.role       is distinct from old.role
    or new.email      is distinct from old.email
    or new.created_at is distinct from old.created_at then
      raise exception 'Você só pode alterar o próprio nome (full_name)' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
drop trigger if exists protect_profile_columns on public.profiles;
create trigger protect_profile_columns before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- sectors, employees, conveniadas, pops --------------------------------------
-- SELECT/INSERT/UPDATE/DELETE: manager da própria empresa ou Master.
-- O WITH CHECK do UPDATE impede mover um registro para outra empresa.
do $$
declare t text;
begin
  foreach t in array array['sectors', 'employees', 'conveniadas', 'pops'] loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('create policy %1$s_select on public.%1$s for select to authenticated
      using ((select public.is_master()) or company_id = (select public.current_company_id()))', t);

    execute format('drop policy if exists %1$s_insert on public.%1$s', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated
      with check ((select public.is_master()) or company_id = (select public.current_company_id()))', t);

    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated
      using ((select public.is_master()) or company_id = (select public.current_company_id()))
      with check ((select public.is_master()) or company_id = (select public.current_company_id()))', t);

    execute format('drop policy if exists %1$s_delete on public.%1$s', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated
      using ((select public.is_master()) or company_id = (select public.current_company_id()))', t);
  end loop;
end
$$;

-- sector_indicators e ai_analyses ---------------------------------------------
-- SELECT e DELETE: Master ou manager da mesma empresa.
-- INSERT: sem policy → só service_role (RPC/Edge Function), RS-19.
-- UPDATE: sem policy → ninguém pelo app.
do $$
declare t text;
begin
  foreach t in array array['sector_indicators', 'ai_analyses'] loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('create policy %1$s_select on public.%1$s for select to authenticated
      using ((select public.is_master()) or company_id = (select public.current_company_id()))', t);

    execute format('drop policy if exists %1$s_delete on public.%1$s', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated
      using ((select public.is_master()) or company_id = (select public.current_company_id()))', t);
  end loop;
end
$$;

-- Snapshot imutável: bloqueia UPDATE em sector_indicators inclusive para
-- service_role (trigger [EXTENSÃO] de docs/FUNCTIONS.md).
create or replace function public.handle_new_sector_indicator()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'sector_indicators é um snapshot imutável: calcule um novo em vez de alterar'
    using errcode = '42501';
end
$$;
drop trigger if exists handle_new_sector_indicator on public.sector_indicators;
create trigger handle_new_sector_indicator before update on public.sector_indicators
  for each row execute function public.handle_new_sector_indicator();

-- Defesa extra para RS-19: o app (anon/authenticated) não tem nem o privilégio
-- de INSERT/UPDATE nessas tabelas, independentemente de policies futuras.
revoke insert, update on public.sector_indicators from anon, authenticated;
revoke insert, update on public.ai_analyses       from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. Storage: bucket privado "pops" (ESTRUTURA §2 e §3, PRS RS-09)
--    Caminho obrigatório: <company_id>/<sector_id>/<arquivo>
--    Leitura/escrita: membros da empresa da 1ª pasta (current_company_id())
--    ou Master (is_master()). A Edge Function upload-pop usa service role.
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('pops', 'pops', false, 52428800)  -- 50 MB por arquivo (PRS: "definir um limite")
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit;

-- SELECT (baixar/listar) e DELETE: arquivo dentro da pasta da própria empresa
drop policy if exists pops_storage_select on storage.objects;
create policy pops_storage_select on storage.objects for select to authenticated
  using (
    bucket_id = 'pops'
    and ((select public.is_master())
         or (storage.foldername(name))[1] = (select public.current_company_id())::text)
  );

drop policy if exists pops_storage_delete on storage.objects;
create policy pops_storage_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'pops'
    and ((select public.is_master())
         or (storage.foldername(name))[1] = (select public.current_company_id())::text)
  );

-- INSERT (upload) e UPDATE (substituir): além da empresa, exige o formato
-- exato company_id/sector_id/arquivo e que o setor pertença àquela empresa.
drop policy if exists pops_storage_insert on storage.objects;
create policy pops_storage_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'pops'
    and array_length(storage.foldername(name), 1) = 2
    and ((select public.is_master())
         or (storage.foldername(name))[1] = (select public.current_company_id())::text)
    and exists (
      select 1 from public.sectors s
      -- "objects.name" qualificado: sem isso, "name" seria lido como sectors.name
      where s.company_id::text = (storage.foldername(objects.name))[1]
        and s.id::text         = (storage.foldername(objects.name))[2]
    )
  );

drop policy if exists pops_storage_update on storage.objects;
create policy pops_storage_update on storage.objects for update to authenticated
  using (
    bucket_id = 'pops'
    and ((select public.is_master())
         or (storage.foldername(name))[1] = (select public.current_company_id())::text)
  )
  with check (
    bucket_id = 'pops'
    and array_length(storage.foldername(name), 1) = 2
    and ((select public.is_master())
         or (storage.foldername(name))[1] = (select public.current_company_id())::text)
    and exists (
      select 1 from public.sectors s
      -- "objects.name" qualificado: sem isso, "name" seria lido como sectors.name
      where s.company_id::text = (storage.foldername(objects.name))[1]
        and s.id::text         = (storage.foldername(objects.name))[2]
    )
  );

-- -----------------------------------------------------------------------------
-- 7. Indicadores OTZ (docs/FUNCTIONS.md, PRS RS-10 a RS-13)
--
-- SECURITY DEFINER porque gravam em sector_indicators, onde o app não tem
-- INSERT (RS-19). A autorização é feita explicitamente no início de cada uma:
-- empresa do chamador (current_company_id()) ou Master (is_master()).
--
-- PARÂMETROS DA METODOLOGIA (suposições — calibrar com a OTTIMIZZARE, ver
-- docs/OTZ_CALCULO.md): horas por tarefa e faixas do índice de ocupação.
-- -----------------------------------------------------------------------------

create or replace function public.calculate_sector_indicators(p_sector_id uuid)
returns public.sector_indicators
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- ===== parâmetros OTZ (ajustar aqui) =====
  c_hours_per_task   constant numeric := 0.5;   -- horas de trabalho por tarefa mapeada, por dia
  c_overload_above   constant numeric := 1.00;  -- ocupação > 100% → sobrecarga
  c_idle_below       constant numeric := 0.70;  -- ocupação < 70%  → ociosidade
  -- =========================================
  v_sector     public.sectors;
  v_employees  integer;
  v_tasks      integer;
  v_pops       integer;
  v_clients    integer;
  v_demand     numeric;
  v_occupancy  numeric;
  v_missing    text[] := '{}';
  v_row        public.sector_indicators;
begin
  select * into v_sector from public.sectors where id = p_sector_id;
  if not found then
    raise exception 'Setor não encontrado' using errcode = 'P0002';
  end if;

  -- Autorização: setor da empresa do chamador, ou Master
  -- coalesce: current_company_id() é NULL para quem não tem empresa ativa, e
  -- "x = NULL" é NULL — sem o coalesce o IF não bloquearia (falha encontrada no teste)
  if not (public.is_master() or coalesce(v_sector.company_id = public.current_company_id(), false)) then
    raise exception 'Sem permissão para calcular indicadores deste setor' using errcode = '42501';
  end if;

  select count(*), coalesce(sum(e.tasks_per_employee), 0)
    into v_employees, v_tasks
    from public.employees e where e.sector_id = p_sector_id;
  select count(*) into v_pops from public.pops p where p.sector_id = p_sector_id;
  -- conveniadas ATIVAS da empresa (RS-08): contratos permanentes, não pessoas/mês
  select count(*) into v_clients from public.conveniadas c where c.company_id = v_sector.company_id and c.active;

  -- Pré-condição (PROCESSO): dados-base do setor preenchidos
  if v_clients = 0 then v_missing := v_missing || 'conveniadas ativas'::text; end if;
  if v_employees = 0 then v_missing := v_missing || 'colaboradores'::text; end if;
  if v_employees > 0 and v_tasks = 0 then v_missing := v_missing || 'tarefas dos colaboradores'::text; end if;
  if v_pops = 0 then v_missing := v_missing || 'POPs'::text; end if;
  if v_sector.daily_productive_hours <= 0 then v_missing := v_missing || 'horas produtivas'::text; end if;
  if cardinality(v_missing) > 0 then
    raise exception 'Complete os cadastros do setor antes de calcular: %', array_to_string(v_missing, ', ')
      using errcode = 'OTZ01', detail = array_to_string(v_missing, ',');
  end if;

  -- Os 5 indicadores
  v_demand    := v_tasks * c_hours_per_task;                       -- demanda operacional (h/dia)
  v_occupancy := v_demand / v_sector.daily_productive_hours;        -- demanda ÷ capacidade instalada

  insert into public.sector_indicators (
    company_id, sector_id, clients_per_employee, operational_load, documental_complexity,
    available_productive_hours, occupancy_index, status
  ) values (
    v_sector.company_id,
    v_sector.id,
    round(v_clients::numeric / nullif(v_employees, 0), 2),           -- RS-11: nunca divide por zero
    v_tasks,
    v_pops,
    v_sector.daily_productive_hours,                                  -- RS-10
    round(v_occupancy, 4),
    case
      when v_occupancy > c_overload_above then 'overload'
      when v_occupancy < c_idle_below then 'idle'
      else 'balanced'
    end
  )
  returning * into v_row;
  return v_row;
end
$$;

-- Recalcula todos os setores da empresa. Setores sem dados-base são pulados e
-- listados no retorno (RS-12): { calculated, skipped: [{ sector_id, name, missing }] }
create or replace function public.calculate_company_indicators(p_company_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sector     record;
  v_calculated integer := 0;
  v_skipped    jsonb := '[]'::jsonb;
  v_detail     text;
begin
  if not (public.is_master() or coalesce(p_company_id = public.current_company_id(), false)) then
    raise exception 'Sem permissão para calcular indicadores desta empresa' using errcode = '42501';
  end if;

  for v_sector in select id, name from public.sectors where company_id = p_company_id order by name loop
    begin
      perform public.calculate_sector_indicators(v_sector.id);
      v_calculated := v_calculated + 1;
    exception when sqlstate 'OTZ01' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v_skipped := v_skipped || jsonb_build_object(
        'sector_id', v_sector.id, 'name', v_sector.name, 'missing', string_to_array(v_detail, ','));
    end;
  end loop;

  return jsonb_build_object('calculated', v_calculated, 'skipped', v_skipped);
end
$$;

comment on function public.calculate_sector_indicators(uuid) is 'Calcula os 5 indicadores OTZ do setor e grava um snapshot (docs/FUNCTIONS.md, docs/OTZ_CALCULO.md).';
comment on function public.calculate_company_indicators(uuid) is 'Recalcula os indicadores OTZ de todos os setores da empresa (docs/FUNCTIONS.md).';

revoke execute on function public.calculate_sector_indicators(uuid)  from public, anon;
revoke execute on function public.calculate_company_indicators(uuid) from public, anon;
grant  execute on function public.calculate_sector_indicators(uuid)  to authenticated, service_role;
grant  execute on function public.calculate_company_indicators(uuid) to authenticated, service_role;

commit;
