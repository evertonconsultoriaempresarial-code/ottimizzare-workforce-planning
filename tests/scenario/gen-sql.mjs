// Gera db/tests/e2e_promed_test.sql a partir do cenário (tests/scenario/promed.mjs).
// Uso: node tests/scenario/gen-sql.mjs
import { writeFileSync } from 'node:fs'
import { PROMED, VIDA, expected } from './promed.mjs'

const IDS = {
  master: 'aaaaaaaa-1111-0000-0000-000000000000',
  [PROMED.name]: { user: 'bbbbbbbb-1111-0000-0000-000000000000', company: 'b1111111-0000-0000-0000-000000000000' },
  [VIDA.name]: { user: 'cccccccc-1111-0000-0000-000000000000', company: 'c1111111-0000-0000-0000-000000000000' },
}
const OTT = 'a1111111-0000-0000-0000-000000000000'
const q = (s) => `'${String(s).replace(/'/g, "''")}'`

function seedAs(c) {
  const id = IDS[c.name]
  const lines = [`-- ${c.name}: cadastrado pelo próprio gestor, sob o RLS`, `select set_config('request.jwt.claim.sub', ${q(id.user)}, true);`]
  lines.push(
    `insert into public.sectors (company_id, name, daily_productive_hours) values\n` +
      c.sectors.map((s) => `  (public.current_company_id(), ${q(s.name)}, ${s.hours})`).join(',\n') + ';',
  )
  for (const s of c.sectors) {
    if (s.tasks.length)
      lines.push(
        `insert into public.employees (company_id, sector_id, full_name, tasks_per_employee)\n` +
          `select public.current_company_id(), s.id, v.n, v.t from public.sectors s,\n` +
          `  (values ${s.tasks.map((t, i) => `(${q(`${s.name} — colaborador ${i + 1}`)}, ${t})`).join(', ')}) v(n, t)\n` +
          `where s.name = ${q(s.name)};`,
      )
    if (s.pops)
      lines.push(
        `insert into public.pops (company_id, sector_id, title, storage_path)\n` +
          `select public.current_company_id(), s.id, 'POP ' || g, public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'\n` +
          `from public.sectors s, generate_series(1, ${s.pops}) g where s.name = ${q(s.name)};`,
        `insert into storage.objects (bucket_id, name)\n` +
          `select 'pops', public.current_company_id() || '/' || s.id || '/pop-' || g || '.pdf'\n` +
          `from public.sectors s, generate_series(1, ${s.pops}) g where s.name = ${q(s.name)};`,
      )
  }
  lines.push(
    `insert into public.conveniadas (company_id, name, active)\n` +
      `select public.current_company_id(), ${q(c.name)} || ' — conveniada ' || g, true from generate_series(1, ${c.activeConveniadas}) g;`,
  )
  if (c.inactiveConveniadas)
    lines.push(
      `insert into public.conveniadas (company_id, name, active)\n` +
        `select public.current_company_id(), ${q(c.name)} || ' — contrato encerrado ' || g, false from generate_series(1, ${c.inactiveConveniadas}) g;`,
    )
  return lines.join('\n')
}

function checkCompany(c) {
  const id = IDS[c.name]
  const exp = expected(c)
  const ok = exp.filter((e) => !e.missing.length)
  const skipped = exp.filter((e) => e.missing.length)
  const out = [
    `-- ${c.name}: o gestor calcula e confere os 5 indicadores de cada setor`,
    `select set_config('request.jwt.claim.sub', ${q(id.user)}, true);`,
    `do $$`,
    `declare j jsonb; r record;`,
    `begin`,
    `  j := public.calculate_company_indicators(public.current_company_id());`,
    `  perform pg_temp.check((j->>'calculated')::int = ${ok.length}, ${q(`${c.name}: ${ok.length} setores calculados`)} || ' ' || j::text);`,
  ]
  for (const s of skipped)
    out.push(
      `  perform pg_temp.check(exists (select 1 from jsonb_array_elements(j->'skipped') x where x->>'name' = ${q(s.name)} and x->'missing' = ${q(JSON.stringify(s.missing))}::jsonb),`,
      `    ${q(`${c.name}: "${s.name}" pulado por falta de ${s.missing.join(', ')}`)});`,
    )
  for (const e of ok)
    out.push(
      `  select i.* into r from public.sector_indicators i join public.sectors s on s.id = i.sector_id`,
      `    where s.name = ${q(e.name)} and i.company_id = public.current_company_id() order by i.calculated_at desc limit 1;`,
      `  perform pg_temp.check(r.clients_per_employee = ${e.clients_per_employee} and r.operational_load = ${e.operational_load}` +
        ` and r.documental_complexity = ${e.documental_complexity} and r.available_productive_hours = ${e.available_productive_hours}` +
        ` and r.occupancy_index = ${e.occupancy_index} and r.status = ${q(e.status)},`,
      `    ${q(`${c.name} / ${e.name}: clientes/colab ${e.clients_per_employee} · carga ${e.operational_load} · POPs ${e.documental_complexity} · ${e.available_productive_hours} h · ocupação ${Math.round(e.occupancy_index * 10000) / 100}% → ${e.status}`)}`,
      `    || ' (obtido: ' || row(r.clients_per_employee, r.operational_load, r.documental_complexity, r.available_productive_hours, r.occupancy_index, r.status)::text || ')');`,
    )
  out.push(`end $$;`)
  return out.join('\n')
}

function isolation(viewer, other) {
  const v = IDS[viewer.name], o = IDS[other.name]
  return `-- ${viewer.name} nunca enxerga nem altera dados de ${other.name}
select set_config('request.jwt.claim.sub', ${q(v.user)}, true);
do $$
declare t text; n bigint; e record;
begin
  foreach t in array array['sectors','employees','conveniadas','pops','sector_indicators','ai_analyses','profiles'] loop
    execute format('select count(*) from public.%I where company_id = $1', t) into n using ${q(o.company)}::uuid;
    perform pg_temp.check(n = 0, format('${viewer.name}: 0 linhas de ${other.name} em %s', t));
  end loop;
  select count(*) into n from public.companies where id = ${q(o.company)};
  perform pg_temp.check(n = 0, '${viewer.name}: não vê a empresa ${other.name}');
  select count(*) into n from storage.objects where name like ${q(o.company + '/%')};
  perform pg_temp.check(n = 0, '${viewer.name}: não vê os arquivos de POP de ${other.name}');
  select count(*) into n from public.conveniadas;
  perform pg_temp.check(n = ${viewer.activeConveniadas + viewer.inactiveConveniadas}, '${viewer.name}: vê exatamente as próprias conveniadas (${viewer.activeConveniadas + viewer.inactiveConveniadas})');
  e := pg_temp.err($c$insert into public.sectors (company_id, name) values (${q(o.company)}, 'invasão')$c$);
  perform pg_temp.check(e.code = '42501', '${viewer.name}: não cria setor em ${other.name}');
  e := pg_temp.err($c$select public.calculate_company_indicators(${q(o.company)})$c$);
  perform pg_temp.check(e.code = '42501', '${viewer.name}: não calcula indicadores de ${other.name}');
  execute $c$update public.conveniadas set active = false where company_id = ${q(o.company)}$c$;
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, '${viewer.name}: não altera conveniadas de ${other.name}');
end $$;`
}

const promedExp = expected(PROMED).filter((e) => !e.missing.length)
const sql = `-- =============================================================================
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
  (${q(IDS.master)}, 'e2e-master@test.local'),
  (${q(IDS[PROMED.name].user)}, ${q(PROMED.manager.email)}),
  (${q(IDS[VIDA.name].user)}, ${q(VIDA.manager.email)});
insert into public.companies (id, name, client_type, is_master, created_by) values
  (${q(OTT)}, 'OTTIMIZZARE (teste)', 'b2b', true, null),
  (${q(IDS[PROMED.name].company)}, ${q(PROMED.name)}, ${q(PROMED.client_type)}, false, ${q(IDS.master)}),
  (${q(IDS[VIDA.name].company)}, ${q(VIDA.name)}, ${q(VIDA.client_type)}, false, ${q(IDS.master)});
insert into public.profiles (id, company_id, role, full_name, email) values
  (${q(IDS.master)}, ${q(OTT)}, 'master', 'Master', 'e2e-master@test.local'),
  (${q(IDS[PROMED.name].user)}, ${q(IDS[PROMED.name].company)}, 'company_manager', ${q(PROMED.manager.full_name)}, ${q(PROMED.manager.email)}),
  (${q(IDS[VIDA.name].user)}, ${q(IDS[VIDA.name].company)}, 'company_manager', ${q(VIDA.manager.full_name)}, ${q(VIDA.manager.email)});

set local role authenticated;

${seedAs(PROMED)}

${seedAs(VIDA)}

${checkCompany(PROMED)}

${checkCompany(VIDA)}

-- Promed: distribuição de status
select set_config('request.jwt.claim.sub', ${q(IDS[PROMED.name].user)}, true);
do $$
begin
  perform pg_temp.check((select count(*) from (select distinct on (sector_id) status from public.sector_indicators order by sector_id, calculated_at desc) x where status = 'overload') = ${promedExp.filter((e) => e.status === 'overload').length},
    'Promed: ${promedExp.filter((e) => e.status === 'overload').length} setores em sobrecarga');
  perform pg_temp.check((select count(*) from (select distinct on (sector_id) status from public.sector_indicators order by sector_id, calculated_at desc) x where status = 'balanced') = ${promedExp.filter((e) => e.status === 'balanced').length},
    'Promed: ${promedExp.filter((e) => e.status === 'balanced').length} setor(es) em equilíbrio');
  perform pg_temp.check((select count(*) from (select distinct on (sector_id) status from public.sector_indicators order by sector_id, calculated_at desc) x where status = 'idle') = ${promedExp.filter((e) => e.status === 'idle').length},
    'Promed: ${promedExp.filter((e) => e.status === 'idle').length} setores em ociosidade');
end $$;

-- análises da IA gravadas pelo backend (service role), uma por empresa
reset role;
set local role service_role;
insert into public.ai_analyses (company_id, summary, model_used) values
  (${q(IDS[PROMED.name].company)}, 'Análise da Promed', 'claude-sonnet-5-5'),
  (${q(IDS[VIDA.name].company)}, 'Análise da Clínica Vida', 'claude-sonnet-5-5');
reset role;
set local role authenticated;

${isolation(PROMED, VIDA)}

${isolation(VIDA, PROMED)}

-- Master vê as duas empresas e tudo delas
select set_config('request.jwt.claim.sub', ${q(IDS.master)}, true);
do $$
declare n bigint; j jsonb;
begin
  select count(*) into n from public.companies where id in (${q(IDS[PROMED.name].company)}, ${q(IDS[VIDA.name].company)});
  perform pg_temp.check(n = 2, 'Master: vê as duas empresas-clientes');
  select count(*) into n from public.conveniadas where company_id in (${q(IDS[PROMED.name].company)}, ${q(IDS[VIDA.name].company)});
  perform pg_temp.check(n = ${PROMED.activeConveniadas + PROMED.inactiveConveniadas + VIDA.activeConveniadas}, 'Master: vê as conveniadas das duas (${PROMED.activeConveniadas + PROMED.inactiveConveniadas + VIDA.activeConveniadas})');
  select count(*) into n from public.sectors where company_id in (${q(IDS[PROMED.name].company)}, ${q(IDS[VIDA.name].company)});
  perform pg_temp.check(n = ${PROMED.sectors.length + VIDA.sectors.length}, 'Master: vê os setores das duas (${PROMED.sectors.length + VIDA.sectors.length})');
  select count(*) into n from public.ai_analyses where company_id in (${q(IDS[PROMED.name].company)}, ${q(IDS[VIDA.name].company)});
  perform pg_temp.check(n = 2, 'Master: vê as análises da IA das duas');
  select count(*) into n from storage.objects where name like ${q(IDS[PROMED.name].company + '/%')} or name like ${q(IDS[VIDA.name].company + '/%')};
  perform pg_temp.check(n = ${[...PROMED.sectors, ...VIDA.sectors].reduce((a, s) => a + s.pops, 0)}, 'Master: vê os arquivos de POP das duas');
  j := public.calculate_company_indicators(${q(IDS[VIDA.name].company)});
  perform pg_temp.check((j->>'calculated')::int = ${expected(VIDA).filter((e) => !e.missing.length).length}, 'Master: recalcula a Clínica Vida');
end $$;

reset role;
select 'TESTE PONTA A PONTA PROMED PASSOU' as resultado;
rollback;
`
writeFileSync(new URL('../../db/tests/e2e_promed_test.sql', import.meta.url), sql)
console.log('db/tests/e2e_promed_test.sql gerado')
