-- Undo a wrong bonus game pick: before the round starts (offer or ready), the
-- host can send the team back to the bonus game list. The picked game is no
-- longer counted as played, and if they'd already traded in their points
-- ("They play"), those points come back.

create function public.bonus_repick(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_team_id uuid;
  v_value int;
begin
  if not public.is_room_host(p_room_id) then
    raise exception 'Only the host can do that';
  end if;
  select * into v_room from public.rooms where id = p_room_id for update;
  if v_room.bonus is null or v_room.bonus ->> 'status' not in ('offer', 'ready') then
    return; -- already playing or finished
  end if;
  v_team_id := (v_room.bonus ->> 'team_id')::uuid;
  v_value := coalesce((v_room.bonus ->> 'value')::int, 0);

  -- Give back the traded points (no question id, so Santa's 2X can't touch it).
  if v_room.bonus ->> 'status' = 'ready' and v_value > 0 then
    insert into public.score_events (room_id, team_id, points) values (p_room_id, v_team_id, v_value);
  end if;

  -- Back to the bonus game list (the TV fills in the games again).
  update public.rooms
  set bonus = null,
      bonus_played = bonus_played - (v_room.bonus ->> 'deck_id'),
      wheel = jsonb_build_object(
        'team_id', v_team_id,
        'status', 'bonus',
        'value', v_value,
        'slices', public.room_wheel_slices(p_room_id)
      )
  where id = p_room_id;
end;
$$;

revoke execute on function public.bonus_repick from public, anon;
grant execute on function public.bonus_repick to authenticated;
