-- Bonus game room: after the wheel's Bonus game slice the team picks from every
-- bonus game; ones already played this game are greyed out, and once they've
-- all been played the Bonus game slice drops off the wheel.

-- Deck ids picked from the wheel in this room.
alter table public.rooms add column bonus_played jsonb not null default '[]'::jsonb;

-- The wheel as this room should see it: the board's slices, minus Bonus game
-- when there's no unplayed bonus game left.
create function public.room_wheel_slices(p_room_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    case
      when exists (
        select 1 from public.bonus_decks d
        where d.board_id = r.board_id and jsonb_array_length(d.items) > 0
          and not r.bonus_played ? d.id::text
      ) then b.wheel -> 'slices'
      else (
        select coalesce(jsonb_agg(s order by o), '[]'::jsonb)
        from jsonb_array_elements(b.wheel -> 'slices') with ordinality as e(s, o)
        where s ->> 'type' <> 'bonus'
      )
    end,
    '[]'::jsonb
  )
  from public.rooms r join public.boards b on b.id = r.board_id
  where r.id = p_room_id;
$$;

-- Same as in 009, plus a snapshot of the room's slices so the TV, the spin and
-- the result all use the same wheel.
create or replace function public.start_wheel(p_room_id uuid, p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_value int;
begin
  if not public.is_room_host(p_room_id) then
    raise exception 'Only the host can do that';
  end if;
  if not exists (select 1 from public.teams t where t.id = p_team_id and t.room_id = p_room_id) then
    raise exception 'Team not found';
  end if;

  select e.points into v_value
  from public.score_events e
  where e.room_id = p_room_id and e.team_id = p_team_id
    and e.question_id is not null and e.points > 0
  order by e.id desc
  limit 1;

  update public.rooms
  set wheel = jsonb_build_object(
    'team_id', p_team_id,
    'status', 'ready',
    'value', coalesce(v_value, 0),
    'slices', public.room_wheel_slices(p_room_id)
  )
  where id = p_room_id;
end;
$$;

create or replace function public.spin_wheel(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_slices jsonb;
begin
  select * into v_room from public.rooms where id = p_room_id;
  if v_room.wheel is null or v_room.wheel ->> 'status' <> 'ready' then
    return;
  end if;
  if not public.is_room_host(p_room_id)
     and public.my_team(p_room_id) is distinct from (v_room.wheel ->> 'team_id')::uuid then
    raise exception 'It''s not your team''s spin';
  end if;

  v_slices := coalesce(v_room.wheel -> 'slices', public.room_wheel_slices(p_room_id));
  if coalesce(jsonb_array_length(v_slices), 0) = 0 then
    raise exception 'This wheel has no slices';
  end if;

  update public.rooms
  set wheel = wheel || jsonb_build_object(
    'status', 'spinning',
    'slice', floor(random() * jsonb_array_length(v_slices))::int
  )
  where id = p_room_id;
end;
$$;

-- Same as in 018, but reads the slice from the room's snapshot.
create or replace function public.resolve_wheel(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_slice jsonb;
  v_team_id uuid;
  v_value int;
  v_amount int;
  v_points int;
  v_score int;
  v_status text := 'done';
  v_result text;
begin
  if not public.is_room_host(p_room_id) then
    raise exception 'Only the host can do that';
  end if;
  select * into v_room from public.rooms where id = p_room_id;
  if v_room.wheel is null or v_room.wheel ->> 'status' <> 'spinning' then
    return;
  end if;

  if v_room.wheel ? 'slices' then
    v_slice := v_room.wheel -> 'slices' -> ((v_room.wheel ->> 'slice')::int);
  else
    select b.wheel -> 'slices' -> ((v_room.wheel ->> 'slice')::int) into v_slice
    from public.boards b where b.id = v_room.board_id;
  end if;
  v_team_id := (v_room.wheel ->> 'team_id')::uuid;
  v_value := coalesce((v_room.wheel ->> 'value')::int, 0);
  v_amount := coalesce((v_slice ->> 'amount')::int, 0);
  select t.score into v_score from public.teams t where t.id = v_team_id;

  case v_slice ->> 'type'
    when 'points' then
      v_points := v_amount;
      v_result := format('+%s points!', v_amount);
    when 'lose' then
      v_points := -v_amount;
      v_result := format('Lose %s points', v_amount);
    when 'double' then
      v_points := v_value;
      v_result := format('Doubled! +%s', v_value);
    when 'lose_question' then
      v_points := -v_value;
      v_result := format('Lose it! -%s', v_value);
    when 'lose_half' then
      v_points := -(greatest(coalesce(v_score, 0), 0) / 2);
      v_result := format('Lose half! -%s', -v_points);
    when 'steal' then
      v_status := 'choose';
      v_result := format('Steal %s — pick a team!', v_amount);
    when 'bonus' then
      v_status := 'bonus';
      v_result := 'Bonus game!';
    when 'bonus_room' then
      v_status := 'bonus_room';
      v_result := 'Bonus room!';
    when 'shots' then
      v_status := 'shots';
      v_result := format('Shots! +%s for every shot or shotgun 🍻', v_amount);
    else
      v_result := 'Nothing happens';
  end case;

  if coalesce(v_points, 0) <> 0 then
    insert into public.score_events (room_id, team_id, points) values (p_room_id, v_team_id, v_points);
  end if;

  update public.rooms
  set wheel = wheel || jsonb_build_object(
    'status', v_status,
    'result', v_result,
    'label', public.wheel_slice_label(v_slice),
    'amount', v_amount
  )
  where id = p_room_id;
end;
$$;

-- Same as in 015, but played games can't be picked, and the pick is recorded.
create or replace function public.choose_bonus(p_room_id uuid, p_option int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_option jsonb;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if v_room.wheel is null or v_room.wheel ->> 'status' <> 'pick' then
    return;
  end if;
  if not public.is_room_host(p_room_id)
     and public.my_team(p_room_id) is distinct from (v_room.wheel ->> 'team_id')::uuid then
    raise exception 'It''s not your team''s choice';
  end if;
  if p_option < 0 or p_option >= jsonb_array_length(v_room.wheel -> 'options') then
    raise exception 'No such bonus game';
  end if;
  v_option := v_room.wheel -> 'options' -> p_option;
  if v_room.bonus_played ? (v_option ->> 'id') then
    raise exception 'That one''s already been played';
  end if;

  update public.rooms
  set wheel = wheel || jsonb_build_object('status', 'chosen', 'choice', p_option),
      bonus_played = bonus_played || jsonb_build_array(v_option ->> 'id')
  where id = p_room_id;
end;
$$;

revoke execute on function public.room_wheel_slices from public, anon;
grant execute on function public.room_wheel_slices to authenticated;
