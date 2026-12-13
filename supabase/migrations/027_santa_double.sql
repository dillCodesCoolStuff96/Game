-- Santa's 2X: now and then, after going back to the board, Santa marks 4-5
-- open squares as double points. Whichever square is picked next (2X or not)
-- clears the marks; a 2X square pays double for right answers only.
--
--   rooms.santa               = { id, squares: [question ids] } while marks are up
--   rooms.santa_used          = how many times Santa has come this game
--   rooms.question_multiplier = 1, or 2 while a 2X square is being played
--
-- The host's TV sets these directly (RLS: host only).

alter table public.rooms add column santa jsonb;
alter table public.rooms add column santa_used int not null default 0;
alter table public.rooms add column question_multiplier int not null default 1
  check (question_multiplier between 1 and 5);
grant update (santa, santa_used, question_multiplier) on public.rooms to authenticated;

-- Points won on the current question (buzz-in, all-play, drawing) are
-- multiplied while a 2X square is up. Penalties (negative points) aren't.
create function public.multiply_question_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_multiplier int;
begin
  if new.points > 0 and new.question_id is not null then
    select r.question_multiplier into v_multiplier
    from public.rooms r
    where r.id = new.room_id and r.current_question_id = new.question_id;
    if coalesce(v_multiplier, 1) > 1 then
      new.points := new.points * v_multiplier;
    end if;
  end if;
  return new;
end;
$$;

create trigger score_events_multiply
  before insert on public.score_events
  for each row execute function public.multiply_question_points();
