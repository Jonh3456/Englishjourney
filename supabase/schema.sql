-- =====================================================================
-- Study Journey — esquema do banco (Supabase / Postgres)
-- Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
-- Pode rodar de novo sem problema (é idempotente).
-- =====================================================================

-- ---------- TABELAS ----------
create table if not exists public.teams (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  code       text not null unique,
  owner      uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  name           text not null default '',
  avatar         text not null default '🙂',
  team_id        uuid references public.teams(id) on delete set null,
  settings       jsonb not null default '{}'::jsonb,   -- tipos, materiais, período, tempo livre, fixos, tema, atalhos
  onboarded      boolean not null default false,
  duo_user       text,
  duo_enabled    boolean not null default false,
  duo_xp_base    integer,
  duo_streak_base integer,
  duo_base_user  text,
  duo_last_sync  timestamptz,
  created_at     timestamptz not null default now()
);

create table if not exists public.sessions (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  date        date not null,
  start_time  text not null,                 -- 'HH:MM'
  minutes     integer not null check (minutes > 0),
  name        text not null,
  type        text not null default 'outro',
  fixed       boolean not null default false,
  custom      boolean not null default false,
  done        boolean not null default false,
  done_at     timestamptz
);
create index if not exists sessions_user_date_idx on public.sessions (user_id, date);

create table if not exists public.group_tasks (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references public.teams(id) on delete cascade,
  title       text not null,
  date        date not null,
  start_time  text not null default '10:00',
  minutes     integer not null check (minutes > 0),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists group_tasks_team_idx on public.group_tasks (team_id);

create table if not exists public.group_done (
  task_id  uuid not null references public.group_tasks(id) on delete cascade,
  user_id  uuid not null references auth.users(id) on delete cascade,
  primary key (task_id, user_id)
);

-- ---------- FUNÇÃO AUXILIAR ----------
create or replace function public.my_team()
returns uuid language sql stable security definer set search_path = public as $$
  select team_id from public.profiles where id = auth.uid()
$$;

-- ---------- PERFIL AUTOMÁTICO AO CRIAR CONTA ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- SEGURANÇA (RLS) ----------
alter table public.teams       enable row level security;
alter table public.profiles    enable row level security;
alter table public.sessions    enable row level security;
alter table public.group_tasks enable row level security;
alter table public.group_done  enable row level security;

revoke all on public.teams, public.profiles, public.sessions, public.group_tasks, public.group_done from anon;

-- profiles: vejo a mim e aos colegas de equipe; só edito campos "seguros" (team_id só via funções)
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or (team_id is not null and team_id = public.my_team()));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated;
grant update (name, avatar, settings, onboarded, duo_user, duo_enabled) on public.profiles to authenticated;

-- teams: só leio a minha equipe (criar/entrar/sair é por função)
drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams for select to authenticated using (id = public.my_team());

-- sessions: cada um só mexe nas próprias
drop policy if exists sessions_all on public.sessions;
create policy sessions_all on public.sessions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- tarefas em grupo: só a equipe vê e cria; só quem criou exclui
drop policy if exists group_tasks_select on public.group_tasks;
create policy group_tasks_select on public.group_tasks for select to authenticated using (team_id = public.my_team());
drop policy if exists group_tasks_insert on public.group_tasks;
create policy group_tasks_insert on public.group_tasks for insert to authenticated
  with check (team_id = public.my_team() and created_by = auth.uid());
drop policy if exists group_tasks_delete on public.group_tasks;
create policy group_tasks_delete on public.group_tasks for delete to authenticated using (created_by = auth.uid());

drop policy if exists group_done_select on public.group_done;
create policy group_done_select on public.group_done for select to authenticated
  using (exists (select 1 from public.group_tasks t where t.id = task_id and t.team_id = public.my_team()));
drop policy if exists group_done_insert on public.group_done;
create policy group_done_insert on public.group_done for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.group_tasks t where t.id = task_id and t.team_id = public.my_team()));
drop policy if exists group_done_update on public.group_done;
create policy group_done_update on public.group_done for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists group_done_delete on public.group_done;
create policy group_done_delete on public.group_done for delete to authenticated using (user_id = auth.uid());

-- ---------- EQUIPES (funções) ----------
create or replace function public.create_team(p_name text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_code text; v_team public.teams; v_old uuid;
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'INVALID_NAME'; end if;
  loop
    v_code := '';
    for i in 1..5 loop
      v_code := v_code || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.teams where code = v_code);
  end loop;
  select team_id into v_old from public.profiles where id = auth.uid();
  insert into public.teams (name, code, owner) values (trim(p_name), v_code, auth.uid()) returning * into v_team;
  update public.profiles set team_id = v_team.id where id = auth.uid();
  if v_old is not null and not exists (select 1 from public.profiles where team_id = v_old) then
    delete from public.teams where id = v_old;
  end if;
  return json_build_object('id', v_team.id, 'name', v_team.name, 'code', v_team.code);
end $$;

create or replace function public.join_team(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare v_team public.teams; v_old uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into v_team from public.teams where code = upper(trim(coalesce(p_code, '')));
  if not found then raise exception 'TEAM_NOT_FOUND'; end if;
  select team_id into v_old from public.profiles where id = auth.uid();
  update public.profiles set team_id = v_team.id where id = auth.uid();
  if v_old is not null and v_old <> v_team.id and not exists (select 1 from public.profiles where team_id = v_old) then
    delete from public.teams where id = v_old;
  end if;
  return json_build_object('id', v_team.id, 'name', v_team.name, 'code', v_team.code);
end $$;

create or replace function public.leave_team()
returns void language plpgsql security definer set search_path = public as $$
declare v_old uuid;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select team_id into v_old from public.profiles where id = auth.uid();
  update public.profiles set team_id = null where id = auth.uid();
  if v_old is not null and not exists (select 1 from public.profiles where team_id = v_old) then
    delete from public.teams where id = v_old;
  end if;
end $$;

-- ---------- RANKINGS ----------
-- XP = minutos/5 de cada sessão concluída + (minutos/5 + 20) por tarefa em grupo concluída.
-- Atenção: os rankings mostram nome, avatar e XP de todos os usuários (é o que permite competir).
create or replace function public.ranking_individual(p_scope text default 'all')
returns table (uid uuid, uname text, uavatar text, tname text, uxp integer, me boolean)
language sql stable security definer set search_path = public as $$
  with s as (
    select user_id, sum(round(minutes / 5.0))::int as xp from public.sessions where done group by user_id
  ), g as (
    select d.user_id, sum(round(t.minutes / 5.0) + 20)::int as xp
    from public.group_done d join public.group_tasks t on t.id = d.task_id group by d.user_id
  )
  select p.id, p.name, p.avatar, tm.name, (coalesce(s.xp, 0) + coalesce(g.xp, 0))::int, (p.id = auth.uid())
  from public.profiles p
  left join s on s.user_id = p.id
  left join g on g.user_id = p.id
  left join public.teams tm on tm.id = p.team_id
  where p.onboarded
    and (p_scope = 'all' or (p_scope = 'team' and p.team_id is not null and p.team_id = public.my_team()))
  order by 5 desc, p.name
  limit 50
$$;

create or replace function public.ranking_teams()
returns table (tid uuid, tname text, members integer, txp integer, mine boolean)
language sql stable security definer set search_path = public as $$
  with s as (
    select user_id, sum(round(minutes / 5.0))::int as xp from public.sessions where done group by user_id
  ), g as (
    select d.user_id, sum(round(t.minutes / 5.0) + 20)::int as xp
    from public.group_done d join public.group_tasks t on t.id = d.task_id group by d.user_id
  ), x as (
    select p.team_id, (coalesce(s.xp, 0) + coalesce(g.xp, 0))::int as xp
    from public.profiles p
    left join s on s.user_id = p.id
    left join g on g.user_id = p.id
    where p.team_id is not null
  )
  select t.id, t.name, count(*)::int, coalesce(sum(x.xp), 0)::int, (t.id = public.my_team())
  from x join public.teams t on t.id = x.team_id
  group by t.id, t.name
  order by 4 desc, t.name
  limit 50
$$;

-- ---------- PERMISSÕES DAS FUNÇÕES ----------
revoke all on function public.my_team()               from public, anon;
revoke all on function public.create_team(text)       from public, anon;
revoke all on function public.join_team(text)         from public, anon;
revoke all on function public.leave_team()            from public, anon;
revoke all on function public.ranking_individual(text) from public, anon;
revoke all on function public.ranking_teams()         from public, anon;
grant execute on function public.my_team()               to authenticated;
grant execute on function public.create_team(text)       to authenticated;
grant execute on function public.join_team(text)         to authenticated;
grant execute on function public.leave_team()            to authenticated;
grant execute on function public.ranking_individual(text) to authenticated;
grant execute on function public.ranking_teams()         to authenticated;
