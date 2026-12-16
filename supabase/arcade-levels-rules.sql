-- The 10 arcade games' "How to play" after the start-page change (owner, 2026-12-16: "Turn these into levels instead
-- of a pick a world. Every time a level changes, the world changes. Make this page a landing page ... and then a start
-- game"). Run AFTER the site push that ships the new start pages, so the rules never describe a page that isn't live.
-- rules is a JSON array of strings: replace inside the array's text, then read it back as JSON.
update games
set data = jsonb_set(data, '{rules}', replace(replace((data->'rules')::text,
    'Pick a world and a speed on the title screen, then press Play.',
    'Pick a speed on the start page, then press Start game. Every level is a new world.'),
    'goes back to the title screen.', 'goes back to the start page.')::jsonb)
where id in ('game-sky-catch','game-dodge-storm','game-bounce-up','game-ribbon-road','game-block-smash',
             'game-marble-maze','game-golden-door-dash','game-sky-hoops','game-kart-rally','game-summit-climb')
  and (data->'rules')::text like '%Pick a world and a speed on the title screen%';
