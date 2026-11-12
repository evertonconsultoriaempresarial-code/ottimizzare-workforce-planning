-- Verificação do db/schemas.sql — rode no SQL Editor do Supabase após o schema.
-- Toda linha deve vir com ok = true.
with expected_tables(name) as (
  values ('companies'), ('profiles'), ('sectors'), ('employees'),
         ('conveniadas'), ('pops'), ('sector_indicators'), ('ai_analyses')
),
expected_indexes(name) as (
  values ('idx_companies_active'), ('idx_companies_created_by'), ('idx_profiles_company_id'),
         ('idx_profiles_role'), ('idx_sectors_company_id'), ('idx_employees_company_id'),
         ('idx_employees_sector_id'), ('idx_conveniadas_company_id'), ('idx_conveniadas_active'),
         ('idx_pops_company_id'), ('idx_pops_sector_id'), ('idx_sector_indicators_company_id'),
         ('idx_sector_indicators_sector_id'), ('idx_sector_indicators_calculated_at'),
         ('idx_ai_analyses_company_id'), ('idx_ai_analyses_created_at')
),
expected_checks(name, must_contain) as (
  values ('companies_client_type_check',     array['b2b', 'b2c']),
         ('profiles_role_check',             array['master', 'company_manager']),
         ('sector_indicators_status_check',  array['overload', 'balanced', 'idle'])
),
expected_functions(name) as (values ('current_company_id'), ('is_master'), ('calculate_sector_indicators'), ('calculate_company_indicators')),
-- policies esperadas por tabela (docs/ESTRUTURA.md §2)
expected_policies(tbl, cmds) as (
  values ('companies', 'DELETE,INSERT,SELECT,UPDATE'), ('profiles', 'DELETE,INSERT,SELECT,UPDATE'),
         ('sectors', 'DELETE,INSERT,SELECT,UPDATE'), ('employees', 'DELETE,INSERT,SELECT,UPDATE'),
         ('conveniadas', 'DELETE,INSERT,SELECT,UPDATE'), ('pops', 'DELETE,INSERT,SELECT,UPDATE'),
         ('sector_indicators', 'DELETE,SELECT'), ('ai_analyses', 'DELETE,SELECT')
),
expected_triggers(tbl, name) as (
  values ('companies', 'protect_company_columns'), ('profiles', 'protect_profile_columns'),
         ('sector_indicators', 'handle_new_sector_indicator')
)
select 'tabela' as tipo, t.name as objeto,
       (c.oid is not null) as ok,
       case when c.oid is null then 'não existe'
            when not c.relrowsecurity then 'existe, mas RLS desabilitado'
            else 'existe, RLS habilitado' end as detalhe
from expected_tables t
left join pg_class c on c.relname = t.name and c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
union all
select 'índice', i.name, (c.oid is not null), case when c.oid is null then 'não existe' else 'existe' end
from expected_indexes i
left join pg_class c on c.relname = i.name and c.relnamespace = 'public'::regnamespace and c.relkind = 'i'
union all
select 'check', e.name,
       coalesce(bool_and(pg_get_constraintdef(k.oid) like '%''' || v || '''%'), false),
       coalesce(min(pg_get_constraintdef(k.oid)), 'não existe')
from expected_checks e
cross join lateral unnest(e.must_contain) v
left join pg_constraint k on k.conname = e.name and k.connamespace = 'public'::regnamespace
group by e.name
union all
select 'function', f.name || '()',
       coalesce(p.prosecdef, false),
       case when p.oid is null then 'não existe'
            when p.prosecdef then 'existe, SECURITY DEFINER, retorna ' || format_type(p.prorettype, null)
            else 'existe, mas NÃO é SECURITY DEFINER' end
from expected_functions f
left join pg_proc p on p.proname = f.name and p.pronamespace = 'public'::regnamespace
union all
select 'policies', e.tbl,
       coalesce(string_agg(p.cmd, ',' order by p.cmd), '') = e.cmds,
       'esperado ' || e.cmds || ' · encontrado ' || coalesce(string_agg(p.cmd, ',' order by p.cmd), 'nenhuma')
from expected_policies e
left join pg_policies p on p.schemaname = 'public' and p.tablename = e.tbl
group by e.tbl, e.cmds
union all
select 'trigger', t.tbl || '.' || t.name, (g.oid is not null),
       case when g.oid is null then 'não existe' else 'existe' end
from expected_triggers t
left join pg_trigger g on g.tgname = t.name and g.tgrelid = ('public.' || t.tbl)::regclass
union all
select 'storage', 'bucket pops',
       coalesce(bool_and(not b.public), false),
       coalesce(min(case when b.public then 'existe, mas é PÚBLICO' else 'existe, privado, limite ' || coalesce((b.file_size_limit / 1048576)::text || ' MB', 'nenhum') end), 'não existe')
from (select 1) x left join storage.buckets b on b.id = 'pops'
union all
select 'storage', 'policies pops em storage.objects',
       coalesce(string_agg(p.cmd, ',' order by p.cmd), '') = 'DELETE,INSERT,SELECT,UPDATE',
       'esperado DELETE,INSERT,SELECT,UPDATE · encontrado ' || coalesce(string_agg(p.cmd, ',' order by p.cmd), 'nenhuma')
from pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects' and p.policyname like 'pops_storage_%'
order by 1, 2;
