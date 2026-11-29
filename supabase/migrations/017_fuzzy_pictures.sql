-- Fuzzy picture questions: the picture starts blurred and sharpens over this many
-- seconds while buzzers are open (null = a normal, clear picture).
alter table public.questions
  add column fuzzy_seconds int check (fuzzy_seconds between 3 and 120);
