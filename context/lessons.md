# Lessons: teach first, then ask

Owner rule, 2026-12-18: "Jumping right into questions without a lesson isn't fair to a child. There needs to be a lesson along with visuals for additional context. Be sure that this is the standard for all of the lessons."

## The rule

Every lesson teaches before it asks. A child never sees a question about something the lesson has not shown them first.

1. **Teach.** Each part, and each new kind of question, opens with a short lesson: the host explains the idea in a few short sentences, shown with a picture, drawing or animation that makes it clear.
2. **Show an example.** The host works one example out loud ("Watch me first"), on a different item from the ones the child will be asked about.
3. **Then ask.** Questions come only after steps 1 and 2. They use the same words and the same kind of picture the lesson used.
4. **Teach again on a miss.** A wrong answer brings back a short piece of the lesson (the picture, highlighted), not only a hint sentence.

## The lesson is a story about making something

Owner, 2026-12-18: "The narrative should relate to a creative learning discovery or process."

The lesson's friend is making something with their own creative outlet. They discover the idea while they make it: an idea, a try, noticing something, improving it, then sharing the result. The concept is what makes the creation work.

- Every grade gets its own story moment.
- Story files are in `docs/lessons/narratives/<lesson-id>.json`. The format and the visual types are in `docs/lessons/narratives/BRIEF.md`.
- Review them at `/docs/lessons/narratives/review.html`.

## What a lesson needs

- A visual for every idea: a drawing, a diagram, a labeled picture or an animation. Words alone are not a lesson.
- The host's lines are spoken (recorded voice at 80%) and shown as text.
- Short: about 30 to 60 seconds of teaching before the first question of a part.
- A child can replay the lesson at any time ("Show me again"). They can move on with Next; there is no Skip that jumps straight to the questions on a first visit.
- Grade-aware: each grade band's lesson teaches what that band's questions will ask.

## Checklist before a lesson ships

- [ ] Every part starts with a lesson and a visual.
- [ ] Every question type is shown with a worked example before it is asked.
- [ ] Every question can be answered using only what the lesson showed.
- [ ] A wrong answer replays the relevant part of the lesson.

## Lessons that need this added

The 10 lessons in `assets/learning/lessons/*.json` are questions only. Each grade has `skill`, `rounds` and `worksheet`, and no teaching part. Each needs a lesson section for every grade before its rounds:

block-tower-tens, corey-toy-count, five-senses-safari, kiyahs-color-kitchen, life-cycle-garden, map-makers, pattern-parade, sentence-sandwich, vowel-team-train, yunas-letter-lanterns.

The Shapes lesson (draft, `docs/mockups/lessons/shapes-draft.html`) is being built to this rule.

## Lesson page layout (owner, 2026-12-19)

"design the lessons to have a proper landing, standard progress stepper. buttons and UI components/elements placed where they make sense" and "apply these layout rules to all of the lesson pages". Model: docs/mockups/lessons/color-kitchen-draft.html.

- **Landing first.** Every lesson opens on its own home: the painted banner, the title, a one-line promise, facts (parts, grades, time), and one blue Start lesson button above the fold at 1366x768 (Keep going / Practice again later). Below it, the parts as cards the child can open.
- **One standard progress stepper** in the top bar: a numbered dot per part on one line, a green check when done, the current part in sun yellow with its name in a pill, "Part 3 of 5" above it. Only steppers a child can press get the hard ink shadow; a stepper that only shows progress has none, so it never looks like a row of buttons.
- **Actions live under the work.** Every button for a part sits on the dark ledge under the stage; the next part is always the blue button on the far right. No buttons floating between cards.
- **Each component looks like what it is.** Kiyah (or the host) talks in a speech bubble; the lesson is an index card with a checklist; saved work (My paints) looks like the real thing (a palette). Not one card style for everything.
- **Brand:** CCS lesson tokens (ink lines, Lilita One titles, sun, cyan, leaf, cream), halftone background, no flat grey boxes.
