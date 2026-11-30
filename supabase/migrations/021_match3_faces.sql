-- Bonus room faces: a symbol can have a photo (image_url) and a name as well as
-- its emoji. start_match3 now passes both through to the room, and a win with a
-- named symbol reads "Triple <name>!".

create or replace function public.start_match3(p_room_id uuid, p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_symbols jsonb;
  v_tiles jsonb;
begin
  if not public.is_room_host(p_room_id) then
    raise exception 'Only the host can do that';
  end if;
  if not exists (select 1 from public.teams t where t.id = p_team_id and t.room_id = p_room_id) then
    raise exception 'Team not found';
  end if;

  select b.match3 -> 'symbols' into v_symbols
  from public.boards b join public.rooms r on r.board_id = b.id
  where r.id = p_room_id;
  if coalesce(jsonb_array_length(v_symbols), 0) = 0 then
    raise exception 'Set up the bonus room in Set up questions first';
  end if;

  select coalesce(jsonb_agg(s.idx order by random()), '[]'::jsonb) into v_tiles
  from (
    select (e.ord - 1)::int as idx
    from jsonb_array_elements(v_symbols) with ordinality as e(sym, ord),
      generate_series(1, greatest((e.sym ->> 'count')::int, 0))
  ) s;

  insert into public.match3_layouts (room_id, tiles) values (p_room_id, v_tiles)
  on conflict (room_id) do update set tiles = excluded.tiles;

  update public.rooms
  set match3 = jsonb_build_object(
    'team_id', p_team_id,
    'status', 'playing',
    'tiles', jsonb_array_length(v_tiles),
    'symbols', (
      select jsonb_agg(
        jsonb_strip_nulls(jsonb_build_object(
          'emoji', e.sym ->> 'emoji',
          'points', (e.sym ->> 'points')::int,
          'name', nullif(e.sym ->> 'name', ''),
          'image_url', nullif(e.sym ->> 'image_url', '')
        ))
        order by e.ord
      )
      from jsonb_array_elements(v_symbols) with ordinality as e(sym, ord)
    ),
    'revealed', '[]'::jsonb
  )
  where id = p_room_id;
end;
$$;

-- Same as in 016, but a named symbol's win reads "Triple <name>!".
create or replace function public.match3_pick(p_room_id uuid, p_tile int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_team_id uuid;
  v_symbol int;
  v_found int;
  v_points int;
  v_emoji text;
  v_name text;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if v_room.match3 is null or v_room.match3 ->> 'status' <> 'playing' then
    return;
  end if;
  v_team_id := (v_room.match3 ->> 'team_id')::uuid;
  if not public.is_room_host(p_room_id) and public.my_team(p_room_id) is distinct from v_team_id then
    raise exception 'It''s not your team''s turn';
  end if;
  if p_tile < 0 or p_tile >= (v_room.match3 ->> 'tiles')::int then
    raise exception 'No such tile';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_room.match3 -> 'revealed') r
    where (r ->> 'tile')::int = p_tile
  ) then
    return;
  end if;

  select (l.tiles -> p_tile)::int into v_symbol from public.match3_layouts l where l.room_id = p_room_id;

  select count(*) + 1 into v_found
  from jsonb_array_elements(v_room.match3 -> 'revealed') r
  where (r ->> 'symbol')::int = v_symbol;

  update public.rooms
  set match3 = jsonb_set(
    match3, '{revealed}',
    (match3 -> 'revealed') || jsonb_build_array(jsonb_build_object('tile', p_tile, 'symbol', v_symbol))
  )
  where id = p_room_id;

  if v_found >= 3 then
    v_points := (v_room.match3 -> 'symbols' -> v_symbol ->> 'points')::int;
    v_emoji := v_room.match3 -> 'symbols' -> v_symbol ->> 'emoji';
    v_name := v_room.match3 -> 'symbols' -> v_symbol ->> 'name';
    if v_points <> 0 then
      insert into public.score_events (room_id, team_id, points) values (p_room_id, v_team_id, v_points);
    end if;
    update public.rooms
    set match3 = match3 || jsonb_build_object(
      'status', 'done',
      'winner', v_symbol,
      'layout', (select l.tiles from public.match3_layouts l where l.room_id = p_room_id),
      'result', case
        when v_name is not null then
          format('Triple %s! %s%s points', v_name, case when v_points >= 0 then '+' else '' end, v_points)
        else
          format('Three %s! %s%s points', v_emoji, case when v_points >= 0 then '+' else '' end, v_points)
      end
    )
    where id = p_room_id;
  end if;
end;
$$;
