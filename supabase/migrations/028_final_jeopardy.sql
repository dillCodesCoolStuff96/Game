-- Final Jeopardy: 3 categories on the board, one picked at random. Teams
-- secretly wager on their phones, see the question, type an answer within 60 s,
-- then the host reveals each team (lowest score first) and marks it right or
-- wrong, which adds or takes away the wager.
--
--   boards.final   = { categories: [{ name, prompt, answer }] } (host's setup)
--   rooms.final    = live state the TV drives (no answers in it)
--   final_entries  = each team's wager + answer (own team + host only)

alter table public.boards add column final jsonb not null default '{}'::jsonb;

alter table public.rooms add column final jsonb;
grant update (final) on public.rooms to authenticated; -- RLS: host only

create table public.final_entries (
  room_id uuid not null references public.rooms (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  wager int check (wager >= 0),
  answer text not null default '' check (char_length(answer) <= 120),
  correct boolean,
  updated_at timestamptz not null default now(),
  primary key (room_id, team_id)
);

alter table public.final_entries enable row level security;
revoke all on public.final_entries from anon, authenticated;
grant select on public.final_entries to authenticated;

-- Nobody sees another team's wager or answer (the host sees all).
create policy "host and own team see final entries" on public.final_entries
  for select to authenticated
  using (public.is_room_host(room_id) or team_id = public.my_team(room_id));

-- Host: clear last time's entries before a new Final Jeopardy.
create function public.final_clear(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_room_host(p_room_id) then
    raise exception 'Only the host can do that';
  end if;
  delete from public.final_entries where room_id = p_room_id;
end;
$$;

-- A team locks in its wager (0 up to its score; nothing if it's at 0 or below).
create function public.final_wager(p_room_id uuid, p_wager int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team uuid := public.my_team(p_room_id);
  v_score int;
  v_status text;
begin
  if v_team is null then
    raise exception 'Join a team first';
  end if;
  select r.final ->> 'status' into v_status from public.rooms r where r.id = p_room_id;
  if v_status is distinct from 'wager' then
    raise exception 'Wagers are closed';
  end if;
  select t.score into v_score from public.teams t where t.id = v_team;
  if p_wager < 0 or p_wager > greatest(coalesce(v_score, 0), 0) then
    raise exception 'You can wager 0 to %', greatest(coalesce(v_score, 0), 0);
  end if;
  insert into public.final_entries (room_id, team_id, wager)
  values (p_room_id, v_team, p_wager)
  on conflict (room_id, team_id) do update set wager = excluded.wager, updated_at = now();
end;
$$;

-- A team saves its answer (any time until the clock runs out, plus a little grace).
create function public.final_answer(p_room_id uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team uuid := public.my_team(p_room_id);
  v_final jsonb;
begin
  if v_team is null then
    raise exception 'Join a team first';
  end if;
  select r.final into v_final from public.rooms r where r.id = p_room_id;
  if v_final ->> 'status' is distinct from 'question'
     or (extract(epoch from now()) * 1000) > (v_final ->> 'ends_at')::bigint + 3000 then
    raise exception 'Time is up';
  end if;
  insert into public.final_entries (room_id, team_id, answer)
  values (p_room_id, v_team, left(coalesce(p_answer, ''), 120))
  on conflict (room_id, team_id) do update set answer = excluded.answer, updated_at = now();
end;
$$;

-- Host: mark a team right (+wager) or wrong (-wager). Once per team.
create function public.final_judge(p_room_id uuid, p_team_id uuid, p_correct boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.final_entries;
begin
  if not public.is_room_host(p_room_id) then
    raise exception 'Only the host can do that';
  end if;
  insert into public.final_entries (room_id, team_id) values (p_room_id, p_team_id)
  on conflict (room_id, team_id) do nothing;
  select * into v_entry from public.final_entries
  where room_id = p_room_id and team_id = p_team_id for update;
  if v_entry.correct is not null then
    return; -- already judged
  end if;
  update public.final_entries set correct = p_correct
  where room_id = p_room_id and team_id = p_team_id;
  if coalesce(v_entry.wager, 0) > 0 then
    insert into public.score_events (room_id, team_id, points)
    values (p_room_id, p_team_id, case when p_correct then v_entry.wager else -v_entry.wager end);
  end if;
end;
$$;

revoke execute on function public.final_clear, public.final_wager, public.final_answer, public.final_judge from public, anon;
grant execute on function public.final_clear, public.final_wager, public.final_answer, public.final_judge to authenticated;

alter publication supabase_realtime add table public.final_entries;
