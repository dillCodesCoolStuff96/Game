-- Christmas mode: a per-game switch for the festive look (snow, lights, gift
-- squares...). On by default; the host flips it from the TV and the phones follow.

alter table public.rooms add column christmas boolean not null default true;

create function public.set_christmas(p_room_id uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_room_host(p_room_id) then
    raise exception 'Only the host can do that';
  end if;
  update public.rooms set christmas = p_on where id = p_room_id;
end;
$$;

revoke execute on function public.set_christmas from public, anon;
grant execute on function public.set_christmas to authenticated;
