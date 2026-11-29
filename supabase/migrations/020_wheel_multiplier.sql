-- Wheel multiplier: when a team spins, there's a small chance (boards.wheel
-- ->> 'boost_chance', set in the wheel editor) of a multiplier reel. The server
-- picks 1X–5X at spin time using the odds in boards.wheel -> 'boost_odds'
-- (relative weights for 1X..5X, default 25/40/20/10/5) and stores it as wheel.boost; resolve_wheel then
-- multiplies the point slices (+points, Steal, Shots). Lose slices are left alone.

create or replace function public.spin_wheel(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_slices jsonb;
  v_chance numeric;
  v_odds jsonb;
  v_total numeric;
  v_roll numeric;
  v_boost int;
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

  select coalesce((b.wheel ->> 'boost_chance')::numeric, 0),
         coalesce(b.wheel -> 'boost_odds', '[25, 40, 20, 10, 5]'::jsonb)
  into v_chance, v_odds
  from public.boards b where b.id = v_room.board_id;

  if random() < v_chance then
    -- Weighted pick: 1X is the fake-out, 5X should be rare.
    select sum(greatest(w::numeric, 0)) into v_total from jsonb_array_elements_text(v_odds) w;
    if coalesce(v_total, 0) > 0 then
      v_roll := random() * v_total;
      select e.ord into v_boost
      from (
        select ord, sum(greatest(w::numeric, 0)) over (order by ord) as running
        from jsonb_array_elements_text(v_odds) with ordinality as t(w, ord)
      ) e
      where e.running > v_roll
      order by e.ord
      limit 1;
      v_boost := least(coalesce(v_boost, 1), 5);
    end if;
  end if;

  update public.rooms
  set wheel = wheel || jsonb_build_object(
    'status', 'spinning',
    'slice', floor(random() * jsonb_array_length(v_slices))::int,
    'boost', v_boost
  )
  where id = p_room_id;
end;
$$;

-- Same as in 019, plus the multiplier.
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
