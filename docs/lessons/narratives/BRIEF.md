# Brief: a story lesson for every lesson

Owner, 2026-12-18:
- "Jumping right into questions without a lesson isn't fair to a child. There needs to be a lesson along with visuals for additional context."
- "Generate a narrative lesson for each of the lessons. The narrative should relate to a creative learning discovery or process."

Read `context/lessons.md` first. It is the binding rule.

## What you write

For each lesson you are given, one JSON file at `docs/lessons/narratives/<lesson-id>.json`. Every lesson file in `assets/learning/lessons/<id>.json` has `grades` "0" (kindergarten) to "5". Each grade has a `skill` and `rounds` (question rounds), and you must read every question item in every round. Each grade gets its own story lesson that teaches exactly what that grade's rounds ask. A child must be able to answer every question using only what the story showed. Do not change the lesson files themselves.

## The story

- The lesson's friend (`friend` in the lesson file) is in the middle of making something with their own creative outlet. They discover the idea while they make it, the way a real maker does: an idea, a try, noticing something, fixing or improving it, then sharing the finished piece. The concept is the thing that makes their creation work.
- Creative outlets (never give a kid another kid's thing):
  - Chike builds and invents (gadgets, robots).
  - Zech makes things from paper (folding, cut paper, paper maps).
  - Kiyah is an illustrator and painter (sketchbook, paints, easel).
  - Yuna writes stories and reads books.
  - Corey plays with and organizes toys.
  - Stacey makes music.
  - Mateo sculpts with clay and found materials.
  - Averi dances and acts (shows, costumes, stage).
- Each grade is its own moment: a different project or a different stage of the same project. No two grades retell the same scene. No two lessons share a premise.
- The friend speaks every line, in the first person, to the child ("Look what I'm making!"). The tone is warm, curious and upbeat, in plain American English. Nothing scary, sad or mean.

## The format

```json
{
  "id": "<lesson id>",
  "friend": "<friend id>",
  "grades": {
    "0": {
      "title": "Corey's Toy Parade",
      "premise": "One sentence: what the friend is making and what they discover.",
      "teaches": ["Each idea the questions need, in a few words"],
      "scenes": [
        { "say": "What the friend says.", "show": { "...": "one visual, see below" } },
        { "watch": true, "say": "Watch me first ...", "show": { } },
        { "say": "Your turn! ...", "show": { } }
      ],
      "reteach": { "0": 2, "1": 3, "2": 3 }
    }
  }
}
```

- `scenes`: 5 to 8 per grade, about 45 to 90 seconds spoken in total.
  - Kindergarten to grade 1: each `say` is at most 2 short sentences, under 14 words each.
  - Grades 2 to 5: each `say` is at most 30 words.
- At least one scene has `"watch": true`: a worked example done out loud, step by step. Grades 4 and 5 get two. A worked example uses numbers, words or items that are NOT in that grade's questions.
- The last scene hands over to the child ("Your turn!"), and names what they will do.
- Every scene has a `show`. Words alone are not a lesson.
- `reteach`: for every round index in that grade (0, 1, 2, ...), the scene index to replay when the child misses a question in that round. Hunt rounds (off-screen activities) also get one.

## Visuals: `show` takes exactly one of these

| Visual | Use it for |
| --- | --- |
| `{ "pic": <picture> }` | Toys to count, groups, shading, base-ten blocks. Same format as the lesson's own `pic` items. Shapes: block, ball, car, duck, star, fish, bear, apple, robot. Colors: red, blue, green, orange, yellow, purple, brown. Forms: `{ "shape": "car", "n": 8 }`; `{ "shape": "ball", "n": 12, "groups": 3 }`; `{ "shape": "apple", "n": 10, "shade": 3 }`; `{ "hundreds": 1, "tens": 2, "ones": 4 }`; a list of up to 4 labeled sets `[{ "shape": "car", "n": 5, "color": "red", "label": "Red" }, ...]`; a pattern row of single items `[{ "shape": "star", "n": 1, "color": "red" }, ...]`. |
| `{ "eq": "8 + 5 = 13" }` | A number sentence, built step by step. |
| `{ "mix": ["red", "yellow", "orange"] }` | Color + color = color (2 or 3 color words; the last is the result). |
| `{ "word": "boat", "mark": "oa" }` | A word in big letters with one part highlighted (a sound, a vowel team, a capital letter). |
| `{ "steps": ["Seed", "Sprout", "Plant", "Flower"] }` | A sequence or cycle, 2 to 6 labeled steps shown in order. |
| `{ "sentence": ["The", "dog", "naps", "."], "mark": [0, 3] }` | A sentence as word tiles, with the indexes of tiles to highlight. |
| `{ "compare": [["Loud", "drum"], ["Soft", "whisper"]] }` | Two to four labeled side-by-side cards with a short caption each. |
| `{ "image": "assets/learning/images/<lesson-id>/<slug>.webp", "alt": "...", "art": "..." }` | A picture only an illustration can show, such as a map, a senses scene or a frog life cycle. `art` is the brief for the illustrator: the friend doing their creative thing, what must be visible, and any labels. The art is 2D cartoon, the friend never looks at the camera, there are no mean faces and no text in the picture. Keep each lesson to 6 unique images in total; grades of the same lesson may share one. |

Prefer the drawn visuals (`pic`, `eq`, `mix`, `word`, `steps`, `sentence`, `compare`). Use `image` only when nothing else can show the idea.

## Rules

- No emojis. No all-caps words. Sentence case.
- Say "STEAMM", never "STEM".
- Never use the words subscriber, mailing list, donate or donation.
- Spell the names exactly: Chike, Kiyah, Zech, Yuna, Corey, Stacey, Mateo, Averi.
- Math is exact: check every number you write.
- When you finish a file, check that it parses as JSON. For example, run `python -I -c "import json,sys; json.load(open(sys.argv[1],encoding='utf-8'))" <file>`.

## Report

Reply in under 120 words:
- which files you wrote,
- each grade's story title,
- the number of images you asked for,
- any question you found that the lesson cannot fairly teach (with the round and item).
