# New picture books, 2026-11-30 (drafts, not published)

Ten new stories for the Books page. Text and picture prompts only; pictures and narration still to be made. Nothing has been added to the database.

| # | Title | Lead | Subject | Premise |
|---|-------|------|---------|---------|
| 1 | Kiyah and the Missing Green | Kiyah | Art | Her green paint is gone, so she mixes green, orange and purple from red, yellow and blue to finish a frog painting for Zech. |
| 2 | Mateo's Touch-and-Guess Zoo | Mateo | Art | His smooth clay animals all feel like potatoes, so he adds texture with a fork, bottle cap, toothbrush and pinecone. |
| 3 | Averi's Half-Turn Mix-Up | Averi | Math | Everyone spins a different amount on "turn," until a chalk circle in four slices teaches quarter, half and whole turns. |
| 4 | Corey's Toy Box Graph | Corey | Math | Friends shout over what to play on a rainy day; stacking one block per vote makes a graph everyone can read. |
| 5 | Stacey and the Just-Right Beat | Stacey | Music | Her lemonade-stand song comes out too fast, then too slow, until walking speed gives her the just-right tempo. |
| 6 | Chike's Cookie Delivery Robot | Chike | Technology | His rolling robot Beep follows the steps exactly, bugs and all, until Chike debugs the algorithm and delivers Dad a cookie. |
| 7 | Zech's Paper Bridge | Zech | Engineering | A flat paper bridge holds 2 pennies, but a zigzag fold holds 40, enough for Corey's toy trucks to cross the towel river. |
| 8 | Chike and the Ice Pop Rescue | Chike | Science | Chike tests ice cubes in a cup, in foil and in a wool sock, then builds an insulated box to save Zech's ice pop. |
| 9 | Yuna's Story Wakes Up | Yuna | Reading | Her cat story makes everyone yawn until strong verbs (acted out by Averi, drawn by Kiyah) wake it up. |
| 10 | Corey's Soft-Landing Parachute | Corey | Science | A toy explorer drops like a rock, then swings, until a bigger parachute, a hole on top and equal strings bring her down softly. |

Leads: every kid leads once; Chike and Corey lead twice. Values: patience, creativity, teamwork, kindness, patience, perseverance, perseverance, curiosity, creativity, teamwork.

## Page layout in each file

11 pages, index 0 to 10: cover (tall), 6 story pages (one wide picture each, a different moment every time), payoff text, payoff picture (tall), ending, The End.
Wide pictures should alternate top half and bottom half, starting on top (see book-illustration-rules).

`learnedIndex` is 10, the index of the "The End" page. books/reader.html already swaps a last page that reads "The End" for the green "What you learned" page, then adds the quiz page after it. That gives 11 pages with "What you learned" at index 10 (even).
If "What you learned" were added as its own page right before a separate last "The End" page, the total would always be even when it sits on an even index (index L plus one more page makes L + 2 pages). So these files follow the reader's swap instead of adding a 12th page.

Each file also has a `card` picture (3:2) for the Books page, a moment that isn't on any page.
