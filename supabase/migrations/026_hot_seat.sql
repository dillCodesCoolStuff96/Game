-- Hot Seat: sometimes, going back to the board spins a wheel of every player's
-- name; whoever it lands on answers an easy solo question, and a right answer
-- spins the 1X-5X multiplier for (base x multiplier) points for their team.
--
--   boards.hotseat      = { base: 50, questions: [{ prompt, answer }] }
--   rooms.hotseat       = live state (no answers in it; the host's admin phone
--                         reads the answer from the board)
--   rooms.hotseat_used  = question indexes already used this game
--
-- The host's TV drives it, updating these columns directly (RLS: host only).

alter table public.boards add column hotseat jsonb not null default '{}'::jsonb;

alter table public.rooms add column hotseat jsonb;
alter table public.rooms add column hotseat_used jsonb not null default '[]'::jsonb;
grant update (hotseat, hotseat_used) on public.rooms to authenticated;
