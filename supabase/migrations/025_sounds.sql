-- Sounds: recorded clips for game moments and a soundboard.
--   boards.sounds = { moments: { <moment>: <url> }, board: [{ label, url }] }
--   rooms.sound_cue = { url, id } — the host's admin phone sets it to play a
--   soundboard clip on the TV (the TV plays it when the id changes).
-- Recordings are uploaded to the question-images bucket, which now also
-- accepts audio.

alter table public.boards add column sounds jsonb not null default '{}'::jsonb;

alter table public.rooms add column sound_cue jsonb;
grant update (sound_cue) on public.rooms to authenticated; -- RLS: host only

update storage.buckets
set allowed_mime_types = array[
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/mp3',
  'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/x-m4a', 'audio/m4a'
]
where id = 'question-images';
