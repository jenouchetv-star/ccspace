-- Room codes are now 8 letters and numbers (security review SEC-14, AF8): Doodle Dash, Pathbuilder and Maze Quest.
-- Run once in the Supabase SQL Editor (safe to run again). Nothing here sends an email.
-- It only rewords the Play page rows (and Pathbuilder's portal entry) that still say "6-character" or "six-character".

update games
set data = replace(replace(replace(replace(data::text,
      'a six-character code', 'an eight-character code'),
      'six-character code', 'eight-character code'),
      'a 6-character code', 'an 8-character code'),
      '6-character code', '8-character code')::jsonb,
    updated_at = now()
where id in ('game-doodle-dash', 'game-pathbuilder', 'game-maze')
  and (data::text like '%six-character code%' or data::text like '%6-character code%');

update portal_entries
set data = replace(replace(data::text,
      'a 6-character code', 'an 8-character code'),
      '6-character code', '8-character code')::jsonb,
    updated_at = now()
where id = 'portal-pathbuilder'
  and data::text like '%6-character code%';
