-- =============================================================================
-- Primeiro acesso em produção: cria a empresa OTTIMIZZARE (is_master) e liga a
-- ela o usuário Master. Rode UMA vez no SQL Editor do Supabase.
--
-- Antes: Supabase → Authentication → Users → "Add user" com o e-mail e a senha
-- do Master (marque "Auto Confirm User"). Depois troque o e-mail abaixo e rode.
-- =============================================================================
do $$
declare
  v_email   text := 'TROQUE-PELO-EMAIL-DO-MASTER@ottimizzare.com.br';
  v_user    uuid;
  v_company uuid;
begin
  select id into v_user from auth.users where email = lower(v_email);
  if v_user is null then
    raise exception 'Usuário % não existe em Authentication → Users. Crie-o primeiro.', v_email;
  end if;
  if exists (select 1 from public.profiles where id = v_user) then
    raise notice 'O usuário % já tem perfil — nada a fazer.', v_email;
    return;
  end if;

  select id into v_company from public.companies where is_master limit 1;
  if v_company is null then
    insert into public.companies (name, client_type, is_master, active, created_by)
    values ('OTTIMIZZARE', 'b2b', true, true, v_user)
    returning id into v_company;
  end if;

  insert into public.profiles (id, company_id, role, full_name, email)
  values (v_user, v_company, 'master', 'Administrador OTTIMIZZARE', lower(v_email));
  raise notice 'Master % ligado à OTTIMIZZARE (%).', v_email, v_company;
end $$;
