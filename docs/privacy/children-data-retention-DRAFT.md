# Children's data: what we keep, why, for how long, and how it is deleted

**DRAFT for the owner and a lawyer to review (AF9, 2026-11-29).** Not legal advice. Items marked **OWNER DECISION**
need a choice before this becomes the official policy. Once approved, a short version belongs in the Privacy Policy.

Why this exists: the updated U.S. children's privacy rule (COPPA, as amended in 2025) asks a service directed to children
to have a **written data retention policy** (what children's personal information it collects, why, and when it is
deleted, and not to keep it indefinitely) and a **written information security program** (see the companion file
`information-security-program-DRAFT.md`). Please have a lawyer confirm the exact requirements and dates that apply.

## 1. What we collect about children

Children never sign up or have their own accounts. A grown-up's free family account (one email address) may add up to
3 children. For each child we keep:

| Data | Where (table) | Why we keep it |
|---|---|---|
| First name or nickname, grade, avatar picture choice | `children` | To show the family's progress report and "Who's creating" |
| Which activities, books, episodes and games were done, and when | `child_progress`, `child_days` | The weekly progress report |
| Answers given in games and quizzes (the question, the answer, right or not, hints used) | `child_game_answers`, `child_quizzes`, `child_nuggets` | The report's "what they practiced" and spaced review questions |
| Pictures made in Art Space, songs made in Sound Space | `art_projects`, `sound_projects` (saved to the family, tagged with the child) | So the family can keep working on them on any device |

We do **not** collect a child's last name, email, photo, voice recording, location, or contact details. Camera games
process hand movements in the browser and send no images anywhere.

## 2. How long we keep it

| Data | Proposed rule | OWNER DECISION |
|---|---|---|
| A child's profile and everything kept for them | Until the grown-up removes the child, or the family account is closed | Confirm |
| Detailed game and quiz answers | Delete answers older than **13 months** automatically (the report shows the current week and recent trends) | Choose: 13 months / 24 months / other |
| Art Space pictures and Sound Space songs | Until the family deletes them, the child is removed, or the account is closed | Confirm |
| A family account nobody has signed in to | After **24 months** with no sign-in, email the grown-up once; delete everything 30 days later if they don't sign in | Choose the period, and whether to email first |
| Backups | Backups are kept for a limited time (see the security program) and then deleted; a deletion reaches the backups when they expire | Confirm the backup period |

Nothing about a child is ever sold, shared for advertising, or used to build a profile beyond the family's own report.

## 3. How a grown-up deletes a child's data (checked 2026-11-29)

- **Remove a child** (Family Portal > Add or change children > Remove): deletes the child's profile, progress, days,
  quiz history, game answers, saved review questions, **and that child's Art Space pictures and Sound Space songs**.
  (Checked 2026-11-29: the pictures and songs were NOT being deleted before, because they are saved to the family. The
  `kid-progress` function now deletes them first; `test/kidProgressFunction.test.js` pins it, including that another
  family's saves are never touched.)
- **Close the family account**: deleting the subscriber row removes the children and every table above (they all
  cascade from it). **OWNER DECISION:** today a grown-up asks by email or the help form. Do you want a "Delete my family
  account" button in the Family Portal? (Recommended.)
- A request by email or the help form is answered within **30 days** (OWNER DECISION: confirm the number of days).

## 4. Who can see it

Only the signed-in grown-up of that family (checked in AF7: one family can never read or change another family's
children, art or songs), and site admins for support, using two-step sign-in.

## 5. Review

Review this policy once a year, and whenever we start collecting something new about children.
