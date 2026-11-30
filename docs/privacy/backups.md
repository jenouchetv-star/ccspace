# Backups (AF10, 2026-11-29)

## What runs today, automatically

- The database runs on **Supabase's Pro plan** (organization "Chike's Creative Space", checked 2026-11-29). Pro takes
  a **daily automatic backup** of the whole database, every table including family accounts and children's data,
  keeps it **7 days**, and deletes older backups on its own. Nobody has to remember to do it, and nothing is kept
  forever. To see them: Supabase Dashboard > Database > Backups.
- Backups are stored by Supabase, encrypted, in the same region as the database (us-west-2).

## What `node supabase/backup.mjs` is (and isn't)

The old "monthly manual task" in MAINTENANCE.md runs `supabase/backup.mjs`. It uses the site's **public** key, so it
can only read public content (activities, pages, games...). It cannot read family accounts or children's data, which
is correct: those tables are closed to the public key (AF1). Keep it as a quick snapshot of site content before a bulk
edit, but it is **not** the backup of family data. The daily Supabase backups are.

## Deliberately not done

- No copy of the database is sent to GitHub, email, or a laptop. Children's data stays with Supabase, which is
  covered by the retention policy (deleting a child reaches the backups when the 7-day backups expire).

## Owner decisions

1. **Point-in-time recovery** (restore to any minute, not just once a day) is a paid Supabase add-on. Worth it only if
   losing up to a day of new sign-ups and progress would be a real problem. Recommendation: not yet.
2. **Restore drill**: once every 6 months, restore the latest daily backup into a new, temporary Supabase project, check
   that the site works against it, then delete that project. Recommended. (Restoring onto the live project would
   overwrite today's data; never do that as a drill.)
3. **Uploaded files** (pictures in the media library) live in Supabase Storage, which the database backups do not
   include. They are all public site pictures with originals kept elsewhere, so this is low risk; the Art Space and
   Sound Space saves are in the database and are covered.
