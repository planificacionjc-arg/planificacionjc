-- =====================================================================
-- Mi entrenamiento · Canotaje  —  Esquema para Supabase (PostgreSQL)
-- Cómo usarlo: Supabase → SQL Editor → New query → pegar TODO → Run.
-- Se puede volver a ejecutar sin problemas.
-- =====================================================================

-- ---------- 1) PERFILES: uno por cuenta de acceso ----------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  username   text not null unique check (username ~ '^[a-z0-9._-]{3,20}$'),
  name       text not null default '',
  email      text not null,
  role       text not null default 'alumno'   check (role in ('alumno','entrenador')),
  plan       text not null default 'estandar' check (plan in ('estandar','premium')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- Funciones auxiliares (se ejecutan con permisos de sistema para evitar recursión en las reglas)
create or replace function public.today_ar() returns date
  language sql stable as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$;
create or replace function public.week_start() returns date
  language sql stable as $$ select date_trunc('week', public.today_ar()::timestamp)::date $$;   -- lunes
create or replace function public.is_coach() returns boolean
  language sql stable security definer set search_path = public as
  $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'entrenador' and active) $$;
create or replace function public.is_active_user() returns boolean
  language sql stable security definer set search_path = public as
  $$ select exists (select 1 from public.profiles where id = auth.uid() and active) $$;
create or replace function public.is_student() returns boolean
  language sql stable security definer set search_path = public as
  $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'alumno' and active) $$;
create or replace function public.my_plan() returns text
  language sql stable security definer set search_path = public as
  $$ select plan from public.profiles where id = auth.uid() and active $$;

-- Ajustes privados (p. ej. el código de invitación). Solo el entrenador los ve; el trigger los lee con permisos de sistema.
create table if not exists public.app_settings (
  key   text primary key,
  value text not null
);

-- Al registrarse alguien, se crea su perfil. SIEMPRE como alumno de Plan Estándar:
-- el rol y el plan nunca se toman de lo que mande el navegador.
create or replace function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = public as $$
declare u text; code text; n bigint;
begin
  -- La primera cuenta (la del entrenador) entra sin código; todas las demás necesitan el código de invitación.
  select count(*) into n from public.profiles;
  if n > 0 then
    select value into code from public.app_settings where key = 'invite_code';
    if code is null or length(code) < 8 or coalesce(new.raw_user_meta_data->>'invite', '') <> code then
      raise exception 'Registro cerrado o código de invitación incorrecto';
    end if;
  end if;
  u := lower(coalesce(nullif(trim(new.raw_user_meta_data->>'username'), ''), split_part(new.email, '@', 1)));
  insert into public.profiles (id, username, name, email)
  values (new.id, u, coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), u), lower(new.email));
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- 2) ENTRENAMIENTOS ----------
create table if not exists public.sessions (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  date       date not null,
  type       text not null check (type in ('agua','gimnasio','carrera')),
  title      text not null check (char_length(title) <= 120),
  detail     text not null default '' check (char_length(detail) <= 600),
  minutes    integer not null default 0 check (minutes between 0 and 1000),
  km         numeric not null default 0 check (km between 0 and 500),
  created_at timestamptz not null default now()
);
create index if not exists sessions_student_date on public.sessions (student_id, date);

-- ---------- 3) TAREAS ----------
create table if not exists public.tasks (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 120),
  due        date,
  status     text not null default 'pendiente' check (status in ('pendiente','proceso','completado')),
  own        boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists tasks_student on public.tasks (student_id);

-- El alumno solo puede cambiar el ESTADO de una tarea, no su texto ni su fecha
create or replace function public.tasks_guard() returns trigger language plpgsql as $$
begin
  if not public.is_coach() and (new.title <> old.title or new.due is distinct from old.due
      or new.own <> old.own or new.student_id <> old.student_id) then
    raise exception 'Solo se puede cambiar el estado de la tarea';
  end if;
  return new;
end $$;
drop trigger if exists tasks_guard_trg on public.tasks;
create trigger tasks_guard_trg before update on public.tasks for each row execute function public.tasks_guard();

-- ---------- 4) FASES DE LA PLANIFICACIÓN ----------
create table if not exists public.phases (
  student_id uuid not null references public.profiles(id) on delete cascade,
  week_start date not null,
  phase      text not null check (phase in ('acumulacion','transicion','realizacion','competencia')),
  primary key (student_id, week_start)
);

-- ---------- 5) RITMOS (pulso, paladas y velocidad) — uno solo para todos ----------
create table if not exists public.ritmos (
  id   integer primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb
);
insert into public.ritmos (id, data) values (1, '{
  "R1":  {"kv":"60-70","kd":"60-70","c":"35-38","vkv":"12","vkd":"11","p":"135-150"},
  "R2":  {"kv":"75-88","kd":"75-88","c":"42-45","vkv":"13,5-14","vkd":"12,5-13","p":"145-165"},
  "R3":  {"kv":"85-95","kd":"85-95","c":"48-52","vkv":"15","vkd":"13-13,4","p":"165-180"},
  "R3F": {"vkv":"13,5-14","vkd":"13,5-14","p":"170-180"},
  "R3+": {"vkv":"16,5-17","vkd":"16,5-17"},
  "R4":  {"vkv":"Ritmo medio de regata","vkd":"Ritmo medio de regata","vc":"Ritmo medio de regata"},
  "R7-500":  {"vkv":"Cancha","vkd":"Cancha","vc":"Cancha"},
  "R7-1000": {"vkv":"Cancha","vkd":"Cancha","vc":"Cancha"}
}'::jsonb) on conflict (id) do nothing;

-- ---------- 6) COMIDAS (Plan Premium) ----------
create table if not exists public.meals (
  student_id uuid not null references public.profiles(id) on delete cascade,
  date       date not null,
  data       jsonb not null default '{}'::jsonb,        -- {des, pre, mer, cen}
  primary key (student_id, date)
);
create table if not exists public.meal_done (
  student_id uuid not null references public.profiles(id) on delete cascade,
  date       date not null,
  slot       text not null check (slot in ('des','pre','mer','cen')),
  primary key (student_id, date, slot)
);

-- Semanas ya realizadas: el alumno deja de verlas cuando el entrenador carga una semana actual o futura
create or replace function public.has_current_sessions(sid uuid) returns boolean
  language sql stable security definer set search_path = public as
  $$ select exists (select 1 from public.sessions where student_id = sid and date >= public.week_start()) $$;
create or replace function public.has_current_meals(sid uuid) returns boolean
  language sql stable security definer set search_path = public as
  $$ select exists (select 1 from public.meals where student_id = sid and date >= public.week_start()) $$;

-- ---------- 7) ACTIVIDADES DE GARMIN, RESEÑAS Y BIBLIOTECA PROPIA ----------
create table if not exists public.activities (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  start_at   timestamptz not null,
  seconds    integer not null,
  summary    jsonb not null,
  created_at timestamptz not null default now(),
  unique (student_id, start_at, seconds)
);
alter table public.activities drop constraint if exists activities_limits;
alter table public.activities add constraint activities_limits
  check (seconds between 1 and 259200 and pg_column_size(summary) <= 40000);
create table if not exists public.reviews (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  rating     integer not null check (rating between 1 and 5),
  text       text not null default '' check (char_length(text) <= 500),
  created_at timestamptz not null default now()
);
create table if not exists public.lib_custom (
  id   uuid primary key default gen_random_uuid(),
  data jsonb not null
);

-- =====================================================================
-- SEGURIDAD: cada tabla tiene reglas (RLS). Sin regla, nadie accede.
-- =====================================================================
alter table public.profiles   enable row level security;
alter table public.sessions   enable row level security;
alter table public.tasks      enable row level security;
alter table public.phases     enable row level security;
alter table public.ritmos     enable row level security;
alter table public.meals      enable row level security;
alter table public.meal_done  enable row level security;
alter table public.activities enable row level security;
alter table public.reviews    enable row level security;
alter table public.lib_custom enable row level security;
alter table public.app_settings enable row level security;
drop policy if exists app_settings_all on public.app_settings;
create policy app_settings_all on public.app_settings for all to authenticated using (public.is_coach()) with check (public.is_coach());

-- Perfiles: cada uno ve el suyo; el entrenador ve y administra todos
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid() or public.is_coach());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated using (public.is_coach()) with check (public.is_coach());

-- Entrenamientos: los carga el entrenador; el alumno ve solo los suyos (sin semanas ya archivadas)
drop policy if exists sessions_select on public.sessions;
create policy sessions_select on public.sessions for select to authenticated using (
  public.is_coach() or (student_id = auth.uid() and public.is_active_user()
    and not (date < public.week_start() and public.has_current_sessions(student_id))));
drop policy if exists sessions_write on public.sessions;
create policy sessions_write on public.sessions for all to authenticated using (public.is_coach()) with check (public.is_coach());

-- Tareas: el entrenador asigna; el alumno ve las suyas, cambia su estado y crea/borra las propias
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated using (public.is_coach() or (student_id = auth.uid() and public.is_active_user()));
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated with check (public.is_coach() or (student_id = auth.uid() and own and public.is_active_user()));
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated using (public.is_coach() or (student_id = auth.uid() and public.is_active_user())) with check (public.is_coach() or student_id = auth.uid());
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated using (public.is_coach() or (student_id = auth.uid() and own));

-- Fases y biblioteca propia: solo el entrenador
drop policy if exists phases_all on public.phases;
create policy phases_all on public.phases for all to authenticated using (public.is_coach()) with check (public.is_coach());
drop policy if exists lib_custom_all on public.lib_custom;
create policy lib_custom_all on public.lib_custom for all to authenticated using (public.is_coach()) with check (public.is_coach());

-- Ritmos: todos los usuarios activos leen; solo el entrenador escribe
drop policy if exists ritmos_select on public.ritmos;
create policy ritmos_select on public.ritmos for select to authenticated using (public.is_active_user());
drop policy if exists ritmos_write on public.ritmos;
create policy ritmos_write on public.ritmos for all to authenticated using (public.is_coach()) with check (public.is_coach());

-- Comidas: las carga el entrenador; las ve solo el alumno con Plan Premium; el alumno marca las hechas
drop policy if exists meals_select on public.meals;
create policy meals_select on public.meals for select to authenticated using (
  public.is_coach() or (student_id = auth.uid() and public.my_plan() = 'premium'
    and not (date < public.week_start() and public.has_current_meals(student_id))));
drop policy if exists meals_write on public.meals;
create policy meals_write on public.meals for all to authenticated using (public.is_coach()) with check (public.is_coach());
drop policy if exists meal_done_select on public.meal_done;
create policy meal_done_select on public.meal_done for select to authenticated using (
  public.is_coach() or (student_id = auth.uid() and public.my_plan() = 'premium'
    and not (date < public.week_start() and public.has_current_meals(student_id))));
drop policy if exists meal_done_insert on public.meal_done;
create policy meal_done_insert on public.meal_done for insert to authenticated with check (student_id = auth.uid() and public.my_plan() = 'premium');
drop policy if exists meal_done_delete on public.meal_done;
create policy meal_done_delete on public.meal_done for delete to authenticated using (student_id = auth.uid() and public.my_plan() = 'premium');

-- Actividades de Garmin: el alumno sube y ve las suyas; el entrenador ve todas
drop policy if exists activities_select on public.activities;
create policy activities_select on public.activities for select to authenticated using (public.is_coach() or student_id = auth.uid());
drop policy if exists activities_insert on public.activities;
create policy activities_insert on public.activities for insert to authenticated with check (student_id = auth.uid() and public.is_active_user());
drop policy if exists activities_delete on public.activities;
create policy activities_delete on public.activities for delete to authenticated using (student_id = auth.uid());

-- Reseñas: las escribe el alumno; solo el entrenador las lee todas
drop policy if exists reviews_select on public.reviews;
create policy reviews_select on public.reviews for select to authenticated using (public.is_coach() or student_id = auth.uid());
drop policy if exists reviews_insert on public.reviews;
create policy reviews_insert on public.reviews for insert to authenticated with check (student_id = auth.uid() and public.is_student());
drop policy if exists reviews_update on public.reviews;
create policy reviews_update on public.reviews for update to authenticated using (student_id = auth.uid() and public.is_student()) with check (student_id = auth.uid() and public.is_student());

-- (Se eliminó username_taken: permitía averiguar qué usuarios existen sin iniciar sesión.)
drop function if exists public.username_taken(text);

-- Permisos de acceso a la API (las reglas de arriba siguen mandando). Sin sesión iniciada no se accede a nada.
revoke all on all tables    in schema public from anon;
revoke all on all functions in schema public from anon, public;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- ---------- 8) ACTUALIZACIÓN EN VIVO (Realtime) ----------
do $$
declare t text;
begin
  foreach t in array array['profiles','sessions','tasks','phases','ritmos','meals','meal_done','activities','reviews','lib_custom'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- =====================================================================
-- PASO FINAL (después de registrar tu cuenta de entrenador en la app):
--   update public.profiles set role = 'entrenador' where username = 'entrenador';
-- (cambiá 'entrenador' por el usuario que hayas elegido)
--
-- CÓDIGO DE INVITACIÓN (obligatorio para que se registren alumnos; mínimo 8 caracteres, mejor 12 o más):
--   insert into public.app_settings (key, value) values ('invite_code', 'PONÉ-ACÁ-TU-CÓDIGO')
--   on conflict (key) do update set value = excluded.value;
-- Para cerrar el registro: delete from public.app_settings where key = 'invite_code';
-- =====================================================================
