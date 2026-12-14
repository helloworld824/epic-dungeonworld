begin;

create schema if not exists dw_private;
revoke all on schema dw_private from public, anon, authenticated;

create table public.dw_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z]{4}$'),
  name text not null check (char_length(name) between 1 and 60),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create table public.dw_members (
  room_id uuid not null references public.dw_rooms on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 30),
  role text not null check (role in ('gm', 'player')),
  character jsonb check (character is null or octet_length(character::text) <= 56000),
  primary key (room_id, user_id)
);

create unique index dw_one_gm on public.dw_members (room_id) where role = 'gm';

create table public.dw_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.dw_rooms on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  nonce uuid not null,
  nickname text not null,
  visibility text not null check (visibility in ('party', 'gm')),
  kind text not null check (kind in ('text', 'roll', 'action', 'gm_action')),
  content text not null check (char_length(content) <= 2200),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp(),
  unique (room_id, user_id, nonce)
);

create index dw_message_history on public.dw_messages (room_id, id desc);

create table public.dw_notes (
  room_id uuid not null references public.dw_rooms on delete cascade,
  audience text not null check (audience in ('gm', 'player')),
  body text not null check (char_length(body) <= 18000),
  revision integer not null check (revision >= 1),
  primary key (room_id, audience)
);

create table dw_private.attempts (
  user_id uuid not null references auth.users on delete cascade,
  action text not null,
  window_start timestamptz not null,
  count integer not null,
  primary key (user_id, action)
);

create table dw_private.gm_actions (
  name text primary key,
  description text not null
);

insert into dw_private.gm_actions values
  ('괴물·위협·장소 액션 사용', '몬스터의 고유 행동이나 장소의 위협을 서사에 적용합니다. 위험을 예고하고 PC가 대응할 수 있는지 확인하세요.'),
  ('다가오는 위험 예고', '보이거나 들리는 전조를 묘사하고 캐릭터가 어떻게 대응하는지 묻습니다.'),
  ('불편한 진실 공개', '관찰하거나 발견한 사실이 상황을 더 어렵게 만드는 이유를 보여줍니다.'),
  ('피해 주기', '서사상 공격이 실제로 들어갔을 때 피해와 방어도를 적용합니다.'),
  ('자원 소모', '장면에서 위협받은 식량, 탄약, 장비 또는 시간 같은 자원을 줄입니다.'),
  ('액션을 역이용', '플레이어의 액션이 만든 기회나 위험을 GM 액션으로 이어갑니다.'),
  ('파티 분리', '장소나 위협의 변화로 파티를 갈라 놓고 각 인물의 대응을 묻습니다.'),
  ('직업에 맞는 기회 제공', '캐릭터의 능력이나 직업이 유용한 장면을 마련합니다.'),
  ('약점 드러냄', '행동으로 이어질 수 있는 적, 장소 또는 상황의 약점을 드러냅니다.'),
  ('비용을 알리고 선택 요구', '가능한 행동과 그 대가를 알려주고 선택을 맡깁니다.'),
  ('곤경에 놓기', '즉석에서 대응해야 할 구체적 곤경을 제시합니다.'),
  ('요구 사항 또는 결과를 알려주고 묻기', '행동에 필요한 조건이나 예상 결과를 설명하고 계속 진행할지 묻습니다.');

alter table public.dw_rooms enable row level security;
alter table public.dw_members enable row level security;
alter table public.dw_messages enable row level security;
alter table public.dw_notes enable row level security;

revoke all on public.dw_rooms, public.dw_members, public.dw_messages, public.dw_notes from anon, authenticated, public;
grant select on public.dw_rooms, public.dw_members, public.dw_messages, public.dw_notes to authenticated;

create function public.dw_role(p_room uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select m.role from public.dw_members m
  join public.dw_rooms r on r.id = m.room_id
  where m.room_id = p_room and m.user_id = (select auth.uid()) and r.expires_at > now()
$$;

create policy dw_read_rooms on public.dw_rooms for select to authenticated
  using (public.dw_role(id) is not null);
create policy dw_read_members on public.dw_members for select to authenticated
  using (public.dw_role(room_id) is not null);
create policy dw_read_messages on public.dw_messages for select to authenticated
  using (case visibility when 'gm' then public.dw_role(room_id) = 'gm'
    else public.dw_role(room_id) is not null end);
create policy dw_read_notes on public.dw_notes for select to authenticated
  using (public.dw_role(room_id) = audience);

create function dw_private.allow_attempt(p_user uuid, p_action text, p_limit integer, p_window interval)
returns boolean language sql volatile set search_path = ''
as $$
  insert into dw_private.attempts as attempts values (p_user, p_action, now(), 1)
  on conflict (user_id, action) do update set
    window_start = case when attempts.window_start + p_window <= now() then now() else attempts.window_start end,
    count = case when attempts.window_start + p_window <= now() then 1 else least(p_limit + 1, attempts.count + 1) end
  returning count <= p_limit
$$;

create function dw_private.issue_code() returns text language plpgsql volatile set search_path = ''
as $$
declare
  v_code text := '';
  v_byte integer;
begin
  while length(v_code) < 4 loop
    v_byte := get_byte(uuid_send(gen_random_uuid()), 0);
    if v_byte < 234 then v_code := v_code || chr(65 + v_byte % 26); end if;
  end loop;
  return v_code;
end
$$;

create function public.dw_create_room(p_name text, p_nickname text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_room public.dw_rooms;
  v_name text := btrim(coalesce(p_name, ''));
  v_nickname text := btrim(coalesce(p_nickname, ''));
begin
  if v_user is null then return jsonb_build_object('error', 'auth'); end if;
  if char_length(v_name) not between 1 and 60 or char_length(v_nickname) not between 1 and 30
    then return jsonb_build_object('error', 'input'); end if;
  if not dw_private.allow_attempt(v_user, 'create', 8, interval '1 hour')
    then return jsonb_build_object('error', 'limit'); end if;
  delete from public.dw_rooms where expires_at <= now();
  for v_attempt in 1..24 loop
    insert into public.dw_rooms (code, name) values (dw_private.issue_code(), v_name)
    on conflict (code) do nothing returning * into v_room;
    exit when v_room.id is not null;
  end loop;
  if v_room.id is null then return jsonb_build_object('error', 'busy'); end if;
  insert into public.dw_members (room_id, user_id, nickname, role) values (v_room.id, v_user, v_nickname, 'gm');
  return to_jsonb(v_room);
end
$$;

create function public.dw_join_room(p_code text, p_nickname text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_room public.dw_rooms;
  v_code text := upper(ltrim(btrim(coalesce(p_code, '')), '#'));
  v_nickname text := btrim(coalesce(p_nickname, ''));
begin
  if v_user is null then return jsonb_build_object('error', 'auth'); end if;
  if v_code !~ '^[A-Z]{4}$' or char_length(v_nickname) not between 1 and 30
    then return jsonb_build_object('error', 'input'); end if;
  if not dw_private.allow_attempt(v_user, 'join', 10, interval '5 minutes')
    then return jsonb_build_object('error', 'limit'); end if;
  select * into v_room from public.dw_rooms where code = v_code and expires_at > now() for update;
  if v_room.id is null then return jsonb_build_object('error', 'room'); end if;
  if not exists (select 1 from public.dw_members where room_id = v_room.id and user_id = v_user) then
    if (select count(*) from public.dw_members where room_id = v_room.id) >= 16
      then return jsonb_build_object('error', 'full'); end if;
    insert into public.dw_members (room_id, user_id, nickname, role) values (v_room.id, v_user, v_nickname, 'player');
  end if;
  return to_jsonb(v_room);
end
$$;

create function public.dw_share_character(p_room uuid, p_sheet jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if public.dw_role(p_room) is null then return jsonb_build_object('error', 'forbidden'); end if;
  if not dw_private.allow_attempt(v_user, 'sheet', 12, interval '1 minute')
    then return jsonb_build_object('error', 'limit'); end if;
  if p_sheet is not null then
    if octet_length(p_sheet::text) > 56000 or jsonb_typeof(p_sheet) <> 'object'
      or coalesce(char_length(p_sheet->>'name'), 0) not between 1 and 40
      or jsonb_typeof(p_sheet->'actions') is distinct from 'array' then
      return jsonb_build_object('error', 'input');
    end if;
    if jsonb_array_length(p_sheet->'actions') > 55
      or coalesce(char_length(p_sheet->>'avatar'), 0) > 24000 then
      return jsonb_build_object('error', 'input');
    end if;
    if exists (
      select 1 from jsonb_array_elements(p_sheet->'actions') as action
      where jsonb_typeof(action) is distinct from 'object'
        or coalesce(char_length(action->>'name'), 0) not between 1 and 80
        or coalesce(action->>'ability', '') not in ('', 'STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA')
        or coalesce(char_length(action->>'description'), 0) > 1200
    ) then return jsonb_build_object('error', 'input'); end if;
  end if;
  update public.dw_members set character = p_sheet where room_id = p_room and user_id = v_user;
  return jsonb_build_object('ok', true);
end
$$;

create function public.dw_assign_gm(p_room uuid, p_member uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.dw_rooms where id = p_room and expires_at > now() for update;
  if public.dw_role(p_room) is distinct from 'gm' then return jsonb_build_object('error', 'forbidden'); end if;
  if p_member = auth.uid() then return jsonb_build_object('ok', true); end if;
  if not exists (select 1 from public.dw_members where room_id = p_room and user_id = p_member)
    then return jsonb_build_object('error', 'member'); end if;
  update public.dw_members set role = 'player' where room_id = p_room and user_id = auth.uid();
  update public.dw_members set role = 'gm' where room_id = p_room and user_id = p_member;
  return jsonb_build_object('ok', true);
end
$$;

create function public.dw_save_note(p_room uuid, p_audience text, p_body text, p_revision integer) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_note public.dw_notes;
begin
  perform 1 from public.dw_rooms where id = p_room and expires_at > now() for update;
  if p_audience is null or public.dw_role(p_room) is distinct from p_audience
    then return jsonb_build_object('error', 'forbidden'); end if;
  if p_body is null or char_length(p_body) > 18000 or p_revision is null or p_revision < 0
    then return jsonb_build_object('error', 'input'); end if;
  select * into v_note from public.dw_notes where room_id = p_room and audience = p_audience;
  if p_revision <> coalesce(v_note.revision, 0) then return jsonb_build_object('error', 'conflict'); end if;
  insert into public.dw_notes as notes values (p_room, p_audience, p_body, 1)
  on conflict (room_id, audience) do update set body = excluded.body, revision = notes.revision + 1
  returning * into v_note;
  return to_jsonb(v_note);
end
$$;

create function public.dw_gm_actions(p_room uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.dw_role(p_room) = 'gm' then
    (select coalesce(jsonb_agg(to_jsonb(a) order by a.name), '[]'::jsonb) from dw_private.gm_actions a)
    else '[]'::jsonb end
$$;

create function dw_private.roll_dice(p_count integer, p_faces integer, p_bonus integer) returns jsonb
language sql volatile set search_path = ''
as $$
  select jsonb_build_object('dice', jsonb_agg(die), 'sum', sum(die) + p_bonus,
    'faces', p_faces, 'bonus', p_bonus, 'count', p_count)
  from (select 1 + floor(random() * p_faces)::integer as die from generate_series(1, p_count)) rolled
$$;

create function public.dw_send(
  p_room uuid, p_nonce uuid, p_kind text, p_text text,
  p_count integer default null, p_faces integer default null, p_bonus integer default 0
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_member public.dw_members;
  v_message public.dw_messages;
  v_body text := btrim(coalesce(p_text, ''));
  v_visibility text := 'party';
  v_detail jsonb := '{}'::jsonb;
  v_move jsonb;
  v_ability text;
  v_score integer;
  v_modifier integer;
begin
  perform 1 from public.dw_rooms where id = p_room and expires_at > now() for share;
  if public.dw_role(p_room) is null then return jsonb_build_object('error', 'forbidden'); end if;
  select * into v_message from public.dw_messages where room_id = p_room and user_id = v_user and nonce = p_nonce;
  if v_message.id is not null then
    if v_message.visibility = 'gm' and public.dw_role(p_room) <> 'gm'
      then return jsonb_build_object('error', 'forbidden'); end if;
    return to_jsonb(v_message);
  end if;
  if not dw_private.allow_attempt(v_user, 'message', 24, interval '30 seconds')
    then return jsonb_build_object('error', 'limit'); end if;
  if p_nonce is null or p_kind is null then return jsonb_build_object('error', 'input'); end if;
  select * into v_member from public.dw_members where room_id = p_room and user_id = v_user;
  case p_kind
    when 'text' then
      if char_length(v_body) not between 1 and 1600 then return jsonb_build_object('error', 'input'); end if;
    when 'roll' then
      if p_count is null or p_faces is null or p_bonus is null or p_count not between 1 and 20
        or p_faces not between 2 and 1000 or p_bonus not between -100 and 100
        then return jsonb_build_object('error', 'dice'); end if;
      v_body := p_count::text || 'd' || p_faces::text ||
        case when p_bonus = 0 then '' when p_bonus > 0 then '+' || p_bonus::text else p_bonus::text end;
      v_detail := dw_private.roll_dice(p_count, p_faces, p_bonus);
    when 'action' then
      select move into v_move from jsonb_array_elements(coalesce(v_member.character->'actions', '[]'::jsonb)) move
      where lower(move->>'name') = lower(v_body) limit 1;
      if v_move is null then return jsonb_build_object('error', 'action'); end if;
      v_body := left(v_move->>'name', 80);
      v_ability := v_move->>'ability';
      v_detail := jsonb_build_object('description', left(v_move->>'description', 1200));
      if v_ability in ('STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA') and
         coalesce(v_member.character->'scores'->>v_ability, '') ~ '^([1-9]|1[0-8])$' then
        v_score := (v_member.character->'scores'->>v_ability)::integer;
        v_modifier := case when v_score < 4 then -3 when v_score < 6 then -2 when v_score < 9 then -1
          when v_score < 13 then 0 when v_score < 16 then 1 when v_score < 18 then 2 else 3 end;
        v_detail := v_detail || jsonb_build_object('ability', v_ability, 'roll', dw_private.roll_dice(2, 6, v_modifier));
      end if;
    when 'gm_action' then
      if v_member.role <> 'gm' then return jsonb_build_object('error', 'forbidden'); end if;
      select to_jsonb(a) into v_move from dw_private.gm_actions a where a.name = v_body;
      if v_move is null then return jsonb_build_object('error', 'action'); end if;
      v_visibility := 'gm';
      v_detail := jsonb_build_object('description', v_move->>'description');
    else return jsonb_build_object('error', 'input');
  end case;
  insert into public.dw_messages (room_id, user_id, nonce, nickname, visibility, kind, content, detail)
  values (p_room, v_user, p_nonce, v_member.nickname, v_visibility, p_kind, v_body, v_detail)
  on conflict (room_id, user_id, nonce) do nothing returning * into v_message;
  if v_message.id is null then
    select * into v_message from public.dw_messages where room_id = p_room and user_id = v_user and nonce = p_nonce;
    if v_message.visibility = 'gm' and v_member.role <> 'gm' then return jsonb_build_object('error', 'forbidden'); end if;
  end if;
  return to_jsonb(v_message);
end
$$;

revoke all on function public.dw_role(uuid), public.dw_create_room(text, text), public.dw_join_room(text, text),
  public.dw_share_character(uuid, jsonb), public.dw_assign_gm(uuid, uuid),
  public.dw_save_note(uuid, text, text, integer), public.dw_gm_actions(uuid),
  public.dw_send(uuid, uuid, text, text, integer, integer, integer) from public, anon;
grant execute on function public.dw_role(uuid), public.dw_create_room(text, text), public.dw_join_room(text, text),
  public.dw_share_character(uuid, jsonb), public.dw_assign_gm(uuid, uuid),
  public.dw_save_note(uuid, text, text, integer), public.dw_gm_actions(uuid),
  public.dw_send(uuid, uuid, text, text, integer, integer, integer) to authenticated;

alter publication supabase_realtime add table public.dw_messages, public.dw_members;
commit;
