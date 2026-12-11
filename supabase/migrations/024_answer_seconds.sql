-- Per-question answer time: how long a team gets to answer after buzzing in.
-- Empty means the TV's usual answer time.

alter table public.questions
  add column answer_seconds int check (answer_seconds between 1 and 60);
