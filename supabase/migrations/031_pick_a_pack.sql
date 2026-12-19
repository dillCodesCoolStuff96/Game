-- New wheel slice: "Pick a Pack!" The host runs it in person, so the wheel
-- just lands on it and announces it (no points change).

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
    when 'pick_pack' then 'Pick a Pack!'
    else '?'
  end;
$$;

-- Same as in 020, plus the pick_pack slice.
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
  v_boost int;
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
  v_boost := coalesce((v_room.wheel ->> 'boost')::int, 1);
  if v_slice ->> 'type' in ('points', 'steal', 'shots') and v_boost > 1 then
    v_amount := v_amount * v_boost;
    v_slice := v_slice || jsonb_build_object('amount', v_amount);
  end if;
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
    when 'pick_pack' then
      v_result := 'Pick a Pack! 🎁';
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
