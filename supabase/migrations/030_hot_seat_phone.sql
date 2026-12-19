-- Hot seat phone a friend: after the first miss the phone rings on every
-- player's phone, and the first player (any team, not the one in the hot seat)
-- to tap Answer picks up. They get the question; a right answer pays THEIR team.
-- Players can't write rooms directly, so picking up goes through this function,
-- which also makes sure only the first tap counts.

create function public.hot_seat_pickup(p_room_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_player public.players;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if v_room.hotseat is null or v_room.hotseat ->> 'status' <> 'phone' then
    return false; -- someone else got there first (or it's over)
  end if;
  select * into v_player from public.players p where p.room_id = p_room_id and p.user_id = auth.uid();
  if v_player.user_id is null or v_player.team_id is null then
    raise exception 'Join a team first';
  end if;
  if v_room.hotseat ->> 'user_id' = auth.uid()::text then
    raise exception 'You can''t phone yourself!';
  end if;

  update public.rooms
  set hotseat = hotseat || jsonb_build_object(
    'status', 'picked',
    'friend', jsonb_build_object('user_id', v_player.user_id, 'name', v_player.name, 'team_id', v_player.team_id)
  )
  where id = p_room_id;
  return true;
end;
$$;

revoke execute on function public.hot_seat_pickup from public, anon;
grant execute on function public.hot_seat_pickup to authenticated;
