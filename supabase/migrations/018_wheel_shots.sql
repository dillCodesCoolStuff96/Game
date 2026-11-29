-- Wheel: new "Shots" slice. The spinning team gets `amount` points for every
-- shot / shotgun they take. Landing on it sets status 'shots'; the host counts
-- the drinks on the TV and wheel_shots awards them.

create or replace function public.wheel_slice_label(p_slice jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_slice ->> 'type'
    when 'points' then '+' || (p_slice ->> 'amount')
    when 'lose' then '-' || (p_slice ->> 'amount')
    when 'double' then 'Double it!'
    when 'lose_question' then 'Lose it!'
    when 'lose_half' then 'Lose half'
    when 'steal' then 'Steal ' || (p_slice ->> 'amount')
    when 'bonus' then 'Bonus game'
    when 'bonus_room' then 'Bonus room'
    when 'shots' then (p_slice ->> 'amount') || ' a shot'
    else '?'
  end;
$$;

-- Same as in 014, plus the shots slice.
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

  select b.wheel -> 'slices' -> ((v_room.wheel ->> 'slice')::int) into v_slice
  from public.boards b where b.id = v_room.board_id;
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

-- Host: the team drank p_count shots / shotguns. Award them and finish.
create function public.wheel_shots(p_room_id uuid, p_count int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_points int;
begin
  if not public.is_room_host(p_room_id) then
    raise exception 'Only the host can do that';
  end if;
  select * into v_room from public.rooms where id = p_room_id for update;
  if v_room.wheel is null or v_room.wheel ->> 'status' <> 'shots' then
    return;
  end if;
  if p_count < 0 or p_count > 50 then
    raise exception 'That''s too many shots';
  end if;

  v_points := p_count * coalesce((v_room.wheel ->> 'amount')::int, 0);
  if v_points <> 0 then
    insert into public.score_events (room_id, team_id, points)
    values (p_room_id, (v_room.wheel ->> 'team_id')::uuid, v_points);
  end if;

  update public.rooms
  set wheel = wheel || jsonb_build_object(
    'status', 'done',
    'result', case
      when p_count = 0 then 'No shots? Boo! 👎'
      else format('%s %s! +%s points 🍻', p_count, case when p_count = 1 then 'drink' else 'drinks' end, v_points)
    end
  )
  where id = p_room_id;
end;
$$;

revoke execute on function public.wheel_shots from public, anon;
grant execute on function public.wheel_shots to authenticated;
