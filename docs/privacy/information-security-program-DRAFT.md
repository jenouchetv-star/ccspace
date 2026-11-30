# Information security program (written)

**DRAFT for the owner and a lawyer to review (AF9, 2026-11-29).** Not legal advice. Items marked **OWNER DECISION**
need a choice. This is the written security program the updated COPPA rule asks for; it describes what we actually do.

## 1. Who is responsible

- Program owner: **OWNER DECISION** (name the person responsible; today that is the site owner).
- Reviewed once a year and after any security incident.

## 2. What we protect

Grown-ups' email addresses and family accounts; children's first names, grades, avatar choices, progress, answers,
Art Space pictures and Sound Space songs (see `children-data-retention-DRAFT.md`).

## 3. Safeguards in place (as of 2026-11-29)

- **Database access rules** on every table: visitors can read only public content; family data is reached only through
  our server functions after the grown-up's sign-in (AF1). Admin-only actions check that the caller is an active admin.
- **No passwords to steal**: grown-ups sign in with a one-time 6-digit code sent to their email; admins also use
  two-step sign-in (MFA).
- **One family, one family's data**: every request for a child's data checks that the child belongs to the signed-in
  family (AF7, with tests).
- **Sign-up protection**: a bot check and daily limits on the Join box (AF2); the same answer whether or not an email
  already has an account, so nobody can test who has one (AF3); email links that only act after a button press, expire
  in 24 hours, and stop working when a newer code is sent (AF4).
- **Private content stays private**: account-only games are never stored by the browser, and private keys are removed
  from the address bar after use (AF5).
- **Browser protections**: other sites can't frame ours, plugin content is blocked, unused browser features are
  switched off, and a full content security policy is being watched before it is enforced (AF6).
- **Game rooms**: hard-to-guess room codes, rooms that expire, and limits on what a phone can send (AF8).
- **Error reports** never include what someone typed or the address's private parts.
- **Backups**: see section 5.

## 4. Vendors that handle data

Supabase (database, server functions, file storage), Cloudflare (website hosting, bot check), our email sending
service, and YouTube (videos play only after a tap). **OWNER DECISION:** keep a list of each vendor's security and
privacy terms, and check it once a year.

## 5. Backups and recovery

- Daily automatic database backups, kept for a limited period and then deleted (AF10; see `docs/privacy/backups.md`
  for what is set up and the one step the owner must take).
- Test restoring a backup once every 6 months. **OWNER DECISION:** confirm.

## 6. If something goes wrong

1. Contain it (turn off the affected function or key).
2. Work out what data was involved and whose.
3. Tell affected families and any authority the law requires, within the time the law requires (**lawyer to confirm**).
4. Write down what happened and what changed.

## 7. Training

Anyone given admin access reads this program and the retention policy first.
