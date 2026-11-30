-- Sleigh crew: pictures (cartoon versions of the guests) that pull Santa's
-- sleigh across the TV in Christmas mode, in place of the reindeer.
-- A list of image URLs per board; the board's owner edits it like the rest.

alter table public.boards add column sleigh jsonb not null default '[]'::jsonb;
