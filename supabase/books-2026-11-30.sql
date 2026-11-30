-- Three new picture books for the Books page (owner: "publish the 3 new stories", 2026-11-30):
--   Kiyah and the Missing Green
--   Mateo's Touch-and-Guess Zoo
--   Averi's Half-Turn Mix-Up
-- Text, questions and takeaways from docs/books/2026-11-30/<slug>.json; pictures in assets/books/<slug>/.
-- Run AFTER the pictures are live (push first), or readers see broken images. Each book has 11 pages: cover,
-- 6 story pages (wide pictures alternate top and bottom, starting on top), the payoff words, the payoff picture,
-- the ending and "The End" (the reader swaps that last page for the green What you learned page, then the quiz).
-- New rows only: a book already in the table is left alone. One transaction: all three go in, or none do.
-- Generated; test/books20261130.test.js checks it.

begin;

-- Kiyah and the Missing Green
insert into stories (id, data) values ('story-kiyah-missing-green', $book${
 "id": "story-kiyah-missing-green",
 "slug": "kiyah-missing-green",
 "title": "Kiyah and the Missing Green",
 "blurb": "Kiyah promised Zech a painting of a frog by a pond, but her green paint is all gone. Can three little jars of color save the picture?",
 "opening": "Kiyah dipped her brush into the green jar and heard a sad little scrape.",
 "learning": "Red, yellow and blue are primary colors, and mixing two of them makes a brand new color.",
 "value": "patience",
 "character": "kylah",
 "ageMin": 4,
 "ageMax": 9,
 "readMinutes": 5,
 "status": "published",
 "featured": false,
 "order": 20,
 "createdAt": "2026-11-30T18:00:00.000Z",
 "updatedAt": "2026-11-30T18:00:00.000Z",
 "linkedActivity": "",
 "image": {
  "alt": "",
  "src": ""
 },
 "card": {
  "src": "/assets/books/kiyah-missing-green/card.jpg",
  "alt": "Kiyah and Zech laughing and comparing their paint-covered fingertips at the kitchen table"
 },
 "learn": {
  "word": "primary colors",
  "say": "PRY-mair-ee KUL-erz",
  "tryIt": "Put a spoonful of yellow paint on a paper plate. Add blue one tiny dot at a time and stir after each dot. Count how many dots it takes to make green, then mix red and yellow to make orange.",
  "takeaways": [
   {
    "title": "Word to know",
    "text": "Primary colors are red, yellow and blue. You can mix them to make lots of other colors."
   },
   {
    "title": "Two colors make a new one",
    "text": "Yellow and blue made green, red and yellow made orange, and red and blue made purple for the flowers by the pond."
   },
   {
    "title": "Start light, add dark slowly",
    "text": "A big scoop of blue made a murky green. Starting with yellow and adding blue one dot at a time gave Kiyah just the green she wanted, and a little white made it lighter."
   }
  ],
  "quiz": {
   "k1": [
    {
     "q": "What color paint was all gone?",
     "choices": [
      "Green",
      "Red"
     ],
     "why": "Kiyah's green jar was empty, so she had to make her own green.",
     "subject": "reading"
    },
    {
     "q": "Which two colors did Kiyah mix to make green?",
     "choices": [
      "Yellow and blue",
      "Red and white"
     ],
     "why": "Yellow and blue mix together to make green.",
     "subject": "art"
    },
    {
     "q": "Kiyah made a light green, a bright green and a deep green. How many greens is that?",
     "choices": [
      "3",
      "2"
     ],
     "why": "Light, bright and deep: 1, 2, 3 greens.",
     "subject": "math"
    }
   ],
   "g23": [
    {
     "q": "Why did Kiyah need to mix her own green?",
     "choices": [
      "Her green jar was empty",
      "Zech wanted a red frog",
      "Her brush was broken"
     ],
     "why": "The green jar was dry, so Kiyah mixed green from the colors she had left.",
     "subject": "reading"
    },
    {
     "q": "Which are the three primary colors?",
     "choices": [
      "Red, yellow and blue",
      "Green, orange and purple",
      "Black, white and pink"
     ],
     "why": "Red, yellow and blue are the primary colors. Mixing them makes green, orange and purple.",
     "subject": "art"
    },
    {
     "q": "What did Kiyah do when her first green came out dark and murky?",
     "choices": [
      "She started with yellow and added blue slowly",
      "She gave up on the frog",
      "She painted the frog red"
     ],
     "why": "Kiyah tried again with a clean plate, starting with yellow and adding blue one dot at a time.",
     "subject": "art"
    }
   ],
   "g45": [
    {
     "q": "Red and blue mixed together make which color?",
     "choices": [
      "Purple",
      "Orange",
      "Green"
     ],
     "why": "Red and blue make purple, the color Kiyah used for the flowers.",
     "subject": "art"
    },
    {
     "q": "Why did adding blue one dot at a time work better than a big scoop?",
     "choices": [
      "Blue is a strong color, so a little changes the mix a lot",
      "Yellow paint dries faster",
      "Blue disappears when you stir it"
     ],
     "why": "A strong color like blue takes over quickly. Small dots let Kiyah stop when the green was just right.",
     "subject": "art"
    },
    {
     "q": "Kiyah used 6 dots of blue for 1 spoonful of yellow. How many dots does she need for 2 spoonfuls of yellow to make the same green?",
     "choices": [
      "12",
      "8",
      "6"
     ],
     "why": "Twice the yellow needs twice the blue: 6 plus 6 is 12 dots.",
     "subject": "math"
    }
   ]
  }
 },
 "pages": [
  {
   "id": "pg-kiyah-green-0",
   "background": {
    "type": "color",
    "value": "#FFF6E2"
   },
   "layers": [
    {
     "id": "ly-kiyah-green-1",
     "type": "image",
     "src": "/assets/books/kiyah-missing-green/cover.jpg",
     "alt": "Kiyah standing by her easel holding a brush and a palette of red, yellow and blue paint with green mixed in the middle",
     "placement": "full-bg",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 100,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-kiyah-green-2",
     "type": "text",
     "content": "Kiyah and the Missing Green",
     "x": 6,
     "y": 3,
     "w": 88,
     "h": 16,
     "style": "heading",
     "align": "center",
     "color": "#7A1F19",
     "locked": false,
     "fontSize": 32
    }
   ]
  },
  {
   "id": "pg-kiyah-green-1",
   "background": {
    "type": "color",
    "value": "#F4E9DE"
   },
   "layers": [
    {
     "id": "ly-kiyah-green-3",
     "type": "image",
     "src": "/assets/books/kiyah-missing-green/p1.jpg",
     "alt": "Kiyah frowning into an empty green paint jar beside a pencil sketch of a frog",
     "placement": "top-half",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-kiyah-green-4",
     "type": "text",
     "content": "Kiyah dipped her brush into the green jar and heard a sad little scrape. Scritch, scratch. The jar was empty, dry as a cracker.<br><br>“Oh no,” she groaned. “I promised Zech a picture of a frog by a pond, and frogs need green!”",
     "x": 10,
     "y": 55,
     "w": 80,
     "h": 39,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-kiyah-green-2",
   "background": {
    "type": "color",
    "value": "#F4E6DE"
   },
   "layers": [
    {
     "id": "ly-kiyah-green-5",
     "type": "image",
     "src": "/assets/books/kiyah-missing-green/p2.jpg",
     "alt": "Zech hopping like a frog across the kitchen while Kiyah laughs at the table",
     "placement": "bottom-half",
     "x": 0,
     "y": 50,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-kiyah-green-6",
     "type": "text",
     "content": "All she had left were four jars: red, yellow, blue and white. Zech peeked over her shoulder. “Could the frog be red?” he asked.<br><br>Kiyah giggled. “A red frog would look like a strawberry with legs!” Zech hopped around the kitchen going ribbit, ribbit, until they were both laughing.",
     "x": 10,
     "y": 8,
     "w": 80,
     "h": 40,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-kiyah-green-3",
   "background": {
    "type": "color",
    "value": "#F4E7DE"
   },
   "layers": [
    {
     "id": "ly-kiyah-green-7",
     "type": "image",
     "src": "/assets/books/kiyah-missing-green/p3.jpg",
     "alt": "Kiyah mixing red and yellow paint into orange while Zech watches in amazement",
     "placement": "top-half",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-kiyah-green-8",
     "type": "text",
     "content": "Then Kiyah remembered what her art teacher said. “Red, yellow and blue are primary colors. Mix two of them, and you get a brand new color.”<br><br>She swirled red and yellow together on a paper plate. Swish, swish. “Orange!” Zech cheered. “That can be the sun!”",
     "x": 10,
     "y": 55,
     "w": 80,
     "h": 39,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-kiyah-green-4",
   "background": {
    "type": "color",
    "value": "#F4E8DE"
   },
   "layers": [
    {
     "id": "ly-kiyah-green-9",
     "type": "image",
     "src": "/assets/books/kiyah-missing-green/p4.jpg",
     "alt": "Kiyah frowning at a dark, murky green blob of paint while Zech makes a funny face",
     "placement": "bottom-half",
     "x": 0,
     "y": 50,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-kiyah-green-10",
     "type": "text",
     "content": "Next she needed green. Kiyah plopped a giant scoop of blue onto a plate and added a little yellow. Glop. The color turned dark and murky.<br><br>“That frog looks like he went swimming at midnight,” Zech said. Kiyah sighed. Then she grabbed a clean plate. “Let's try again, a different way.”",
     "x": 10,
     "y": 8,
     "w": 80,
     "h": 40,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-kiyah-green-5",
   "background": {
    "type": "color",
    "value": "#F4E8DE"
   },
   "layers": [
    {
     "id": "ly-kiyah-green-11",
     "type": "image",
     "src": "/assets/books/kiyah-missing-green/p5.jpg",
     "alt": "Kiyah carefully adding a tiny dot of blue to yellow paint, with three shades of green on her plate",
     "placement": "top-half",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-kiyah-green-12",
     "type": "text",
     "content": "This time she started with a big spoonful of yellow. She added blue one tiny dot at a time. Dot. Stir. Dot. Stir.<br><br>After six tiny dots, the yellow turned a bright, leafy green. “That's it!” Kiyah whispered. A little white made a light green, and one more dot of blue made a deep green.",
     "x": 10,
     "y": 55,
     "w": 80,
     "h": 39,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-kiyah-green-6",
   "background": {
    "type": "color",
    "value": "#F4EADE"
   },
   "layers": [
    {
     "id": "ly-kiyah-green-13",
     "type": "image",
     "src": "/assets/books/kiyah-missing-green/p6.jpg",
     "alt": "Kiyah painting purple flowers on her frog picture while Zech folds a paper frame on the floor",
     "placement": "bottom-half",
     "x": 0,
     "y": 50,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-kiyah-green-14",
     "type": "text",
     "content": "Kiyah painted the grass light green, the tree deep green and the frog bright green. Then she mixed red and blue for purple flowers by the pond.<br><br>While she painted, Zech folded a big sheet of paper into a fancy frame with pointy corners. Fold, crease, fold.",
     "x": 10,
     "y": 8,
     "w": 80,
     "h": 40,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-kiyah-green-7",
   "background": {
    "type": "color",
    "value": "#F4E9DE"
   },
   "layers": [
    {
     "id": "ly-kiyah-green-15",
     "type": "text",
     "content": "When the paint was dry, Kiyah slid her picture into Zech's paper frame. There was an orange sun, purple flowers and three kinds of green.<br><br>“Where did you get all these colors?” Zech gasped. Kiyah grinned. “I made them. From just three!”",
     "x": 10,
     "y": 28,
     "w": 80,
     "h": 44,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-kiyah-green-8",
   "background": {
    "type": "color",
    "value": "#F4E9DE"
   },
   "layers": [
    {
     "id": "ly-kiyah-green-16",
     "type": "image",
     "src": "/assets/books/kiyah-missing-green/payoff.jpg",
     "alt": "Zech holding Kiyah's framed frog painting above his bed while Kiyah beams beside him",
     "placement": "full-bg",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 100,
     "fit": "cover",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-kiyah-green-9",
   "background": {
    "type": "color",
    "value": "#F4E7DE"
   },
   "layers": [
    {
     "id": "ly-kiyah-green-17",
     "type": "text",
     "content": "Zech hung the frog above his bed and named him Mr. Ribbits. And Kiyah never worried about an empty jar again, because three little colors can make a whole rainbow.",
     "x": 10,
     "y": 32,
     "w": 80,
     "h": 36,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-kiyah-green-10",
   "background": {
    "type": "color",
    "value": "#F4E7DE"
   },
   "layers": [
    {
     "id": "ly-kiyah-green-18",
     "type": "text",
     "content": "The End",
     "x": 10,
     "y": 38,
     "w": 80,
     "h": 12,
     "style": "heading",
     "align": "center",
     "color": "",
     "locked": false
    }
   ]
  }
 ]
}$book$::jsonb)
on conflict (id) do nothing;

-- Mateo's Touch-and-Guess Zoo
insert into stories (id, data) values ('story-mateo-touch-and-guess-zoo', $book${
 "id": "story-mateo-touch-and-guess-zoo",
 "slug": "mateo-touch-and-guess-zoo",
 "title": "Mateo's Touch-and-Guess Zoo",
 "blurb": "Mateo makes a zoo of clay animals for a guessing game, but with their eyes closed, his friends think every animal is a potato. Time to add some texture!",
 "opening": "Mateo lined up his clay animals on the picnic table and grinned.",
 "learning": "Texture is how something feels, and artists use everyday tools to add it.",
 "value": "creativity",
 "character": "mateo",
 "ageMin": 4,
 "ageMax": 9,
 "readMinutes": 5,
 "status": "published",
 "featured": false,
 "order": 21,
 "createdAt": "2026-11-30T18:00:00.000Z",
 "updatedAt": "2026-11-30T18:00:00.000Z",
 "linkedActivity": "",
 "image": {
  "alt": "",
  "src": ""
 },
 "card": {
  "src": "/assets/books/mateo-touch-and-guess-zoo/card.jpg",
  "alt": "Mateo holding a fluffy-textured clay sheep to his cheek with his eyes closed"
 },
 "learn": {
  "word": "texture",
  "say": "TEKS-cher",
  "tryIt": "Roll a ball of clay or play dough and press it flat. Press a fork, a bottle cap and a comb into it to make three different textures. Close your eyes and feel which is which.",
  "takeaways": [
   {
    "title": "Word to know",
    "text": "Texture is how something feels, like prickly, bumpy, fluffy or smooth. Artists add texture so we can see it and feel it."
   },
   {
    "title": "Everyday things make great tools",
    "text": "A fork made prickles, a bottle cap made circles, an old toothbrush made fluff and a pinecone made bumps."
   },
   {
    "title": "Gentle tries work best",
    "text": "Mateo's first big poke squished his hedgehog flat. Little, gentle pokes made just the right spikes."
   }
  ],
  "quiz": {
   "k1": [
    {
     "q": "What did Mateo use to make the hedgehog prickly?",
     "choices": [
      "A fork",
      "A spoon"
     ],
     "why": "Mateo poked the clay gently with a fork to make tiny spikes.",
     "subject": "art"
    },
    {
     "q": "How did Averi and Corey guess the animals?",
     "choices": [
      "By touching them",
      "By smelling them"
     ],
     "why": "They closed their eyes and felt each animal with their hands.",
     "subject": "reading"
    },
    {
     "q": "Mateo made a hedgehog, a turtle, a sheep and an alligator. How many animals is that?",
     "choices": [
      "4",
      "3"
     ],
     "why": "Hedgehog, turtle, sheep, alligator: 1, 2, 3, 4 animals.",
     "subject": "math"
    }
   ],
   "g23": [
    {
     "q": "Why couldn't Averi and Corey guess the animals at first?",
     "choices": [
      "They all felt smooth and the same",
      "They were too small",
      "They were hidden in a box"
     ],
     "why": "Every animal was smooth and round, so they all felt alike.",
     "subject": "reading"
    },
    {
     "q": "What is texture?",
     "choices": [
      "How something feels, or looks like it would feel",
      "How heavy something is",
      "How loud something is"
     ],
     "why": "Texture is about the surface: prickly, bumpy, fluffy or smooth.",
     "subject": "art"
    },
    {
     "q": "What happened when Mateo poked his hedgehog too hard?",
     "choices": [
      "It squished flat like a pancake",
      "The fork broke",
      "The clay turned purple"
     ],
     "why": "A big poke squished the soft clay, so Mateo tried gentle little pokes instead.",
     "subject": "reading"
    }
   ],
   "g45": [
    {
     "q": "Which tool made circles on the turtle's shell?",
     "choices": [
      "A bottle cap",
      "A pinecone",
      "A toothbrush"
     ],
     "why": "Pressing the round bottle cap into the clay left circle patterns like a shell.",
     "subject": "art"
    },
    {
     "q": "Why do artists add texture to sculptures?",
     "choices": [
      "To show what a surface is like so we can see and feel it",
      "To make sculptures lighter",
      "To help the clay dry faster"
     ],
     "why": "Texture tells our eyes and hands what the thing is like: prickly, fluffy or bumpy.",
     "subject": "art"
    },
    {
     "q": "On the second try, Averi and Corey guessed all 4 animals right. What fraction did they get right?",
     "choices": [
      "4 out of 4",
      "2 out of 4",
      "1 out of 4"
     ],
     "why": "They guessed every animal, so they got 4 out of 4, which is all of them.",
     "subject": "math"
    }
   ]
  }
 },
 "pages": [
  {
   "id": "pg-mateo-zoo-0",
   "background": {
    "type": "color",
    "value": "#FFF6E2"
   },
   "layers": [
    {
     "id": "ly-mateo-zoo-1",
     "type": "image",
     "src": "/assets/books/mateo-touch-and-guess-zoo/cover.jpg",
     "alt": "Mateo holding a spiky clay hedgehog with a box of fork, bottle cap, pinecone and toothbrush at his feet",
     "placement": "full-bg",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 100,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-mateo-zoo-2",
     "type": "text",
     "content": "Mateo's Touch-and-Guess Zoo",
     "x": 6,
     "y": 3,
     "w": 88,
     "h": 16,
     "style": "heading",
     "align": "center",
     "color": "#7A1F19",
     "locked": false,
     "fontSize": 32
    }
   ]
  },
  {
   "id": "pg-mateo-zoo-1",
   "background": {
    "type": "color",
    "value": "#F4EDDE"
   },
   "layers": [
    {
     "id": "ly-mateo-zoo-3",
     "type": "image",
     "src": "/assets/books/mateo-touch-and-guess-zoo/p1.jpg",
     "alt": "Mateo presenting four smooth clay animals while Averi and Corey close their eyes",
     "placement": "top-half",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-mateo-zoo-4",
     "type": "text",
     "content": "Mateo lined up his clay animals on the picnic table and grinned. “Welcome to the Touch-and-Guess Zoo!” he announced. “Close your eyes, feel an animal and guess what it is.”<br><br>Averi and Corey squeezed their eyes shut tight. Averi even covered hers with both hands, just to be sure.",
     "x": 10,
     "y": 55,
     "w": 80,
     "h": 39,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-mateo-zoo-2",
   "background": {
    "type": "color",
    "value": "#F4EBDE"
   },
   "layers": [
    {
     "id": "ly-mateo-zoo-5",
     "type": "image",
     "src": "/assets/books/mateo-touch-and-guess-zoo/p2.jpg",
     "alt": "Averi and Corey feeling smooth clay lumps with puzzled faces while Mateo grimaces",
     "placement": "bottom-half",
     "x": 0,
     "y": 50,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-mateo-zoo-6",
     "type": "text",
     "content": "Averi patted the first animal. “Um... a potato?” Corey felt the next one. “A bigger potato?”<br><br>They were a hedgehog and a turtle. Mateo looked at his zoo. Every animal was round and smooth, as smooth as a bar of soap. No wonder they all felt the same.",
     "x": 10,
     "y": 8,
     "w": 80,
     "h": 40,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-mateo-zoo-3",
   "background": {
    "type": "color",
    "value": "#F4EBDE"
   },
   "layers": [
    {
     "id": "ly-mateo-zoo-7",
     "type": "image",
     "src": "/assets/books/mateo-touch-and-guess-zoo/p3.jpg",
     "alt": "Mateo studying his smooth clay hedgehog and imagining a real prickly hedgehog and a bumpy turtle",
     "placement": "top-half",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-mateo-zoo-8",
     "type": "text",
     "content": "“Your animals look great,” Averi said kindly. “But they all feel alike.”<br><br>Mateo picked up his hedgehog and thought hard. “Real hedgehogs are prickly. Real turtles are bumpy. I need texture!” Texture is how something feels, or how it looks like it would feel.",
     "x": 10,
     "y": 55,
     "w": 80,
     "h": 39,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-mateo-zoo-4",
   "background": {
    "type": "color",
    "value": "#F4EDDE"
   },
   "layers": [
    {
     "id": "ly-mateo-zoo-9",
     "type": "image",
     "src": "/assets/books/mateo-touch-and-guess-zoo/p4.jpg",
     "alt": "Mateo picking up a pinecone for his box of tools while Corey laughs at a scruffy old toothbrush",
     "placement": "bottom-half",
     "x": 0,
     "y": 50,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-mateo-zoo-10",
     "type": "text",
     "content": "Mateo went on a texture hunt. From the kitchen drawer he borrowed a fork. From the recycling bin he found a bottle cap. He found a pinecone under the tree and an old toothbrush that Corey said looked “extremely retired.”<br><br>“These are my texture tools,” Mateo said, and he lined them up like a surgeon.",
     "x": 10,
     "y": 8,
     "w": 80,
     "h": 40,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-mateo-zoo-5",
   "background": {
    "type": "color",
    "value": "#F4ECDE"
   },
   "layers": [
    {
     "id": "ly-mateo-zoo-11",
     "type": "image",
     "src": "/assets/books/mateo-touch-and-guess-zoo/p5.jpg",
     "alt": "Mateo gently pressing tiny spikes into a clay hedgehog beside a flattened first try",
     "placement": "top-half",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-mateo-zoo-12",
     "type": "text",
     "content": "First, the hedgehog. Mateo jabbed it with the fork. SQUISH! The hedgehog went flat. “Oh no,” Corey said. “A hedgehog pancake.”<br><br>Mateo rolled the clay back into a ball and tried again. This time he made little, gentle pokes and lifted the fork up each time. Poke, lift. Poke, lift. Tiny spikes popped up all over its back.",
     "x": 10,
     "y": 55,
     "w": 80,
     "h": 39,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-mateo-zoo-6",
   "background": {
    "type": "color",
    "value": "#F4EDDE"
   },
   "layers": [
    {
     "id": "ly-mateo-zoo-13",
     "type": "image",
     "src": "/assets/books/mateo-touch-and-guess-zoo/p6.jpg",
     "alt": "Mateo rolling a pinecone over a clay alligator next to a circle-shelled turtle and a fluffy sheep",
     "placement": "bottom-half",
     "x": 0,
     "y": 50,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-mateo-zoo-14",
     "type": "text",
     "content": "Next, Mateo pressed the bottle cap into the turtle's shell, round and round, until it was covered in circles. He scrubbed the toothbrush over a lumpy sheep until it looked fluffy. Then he rolled the pinecone along an alligator's back. Bumpity, bump, bump.",
     "x": 10,
     "y": 8,
     "w": 80,
     "h": 40,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-mateo-zoo-7",
   "background": {
    "type": "color",
    "value": "#F6EEDD"
   },
   "layers": [
    {
     "id": "ly-mateo-zoo-15",
     "type": "text",
     "content": "“Eyes closed!” Mateo called. Averi touched the first animal. “Prickly! A hedgehog!” Corey felt the next. “Bumpy circles... a turtle!”<br><br>“Soft and fluffy, a sheep!” “Bumpity bumps, an alligator!” Four out of four! Mateo took a big, sweeping bow.",
     "x": 10,
     "y": 28,
     "w": 80,
     "h": 44,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-mateo-zoo-8",
   "background": {
    "type": "color",
    "value": "#F6EEDD"
   },
   "layers": [
    {
     "id": "ly-mateo-zoo-16",
     "type": "image",
     "src": "/assets/books/mateo-touch-and-guess-zoo/payoff.jpg",
     "alt": "Averi and Corey happily touching four textured clay animals with eyes closed while Mateo bows",
     "placement": "full-bg",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 100,
     "fit": "cover",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-mateo-zoo-9",
   "background": {
    "type": "color",
    "value": "#F4EFDE"
   },
   "layers": [
    {
     "id": "ly-mateo-zoo-17",
     "type": "text",
     "content": "From that day on, the Touch-and-Guess Zoo had just one rule: Please touch! And every animal Mateo made had a texture all its own.",
     "x": 10,
     "y": 32,
     "w": 80,
     "h": 36,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-mateo-zoo-10",
   "background": {
    "type": "color",
    "value": "#F4EFDE"
   },
   "layers": [
    {
     "id": "ly-mateo-zoo-18",
     "type": "text",
     "content": "The End",
     "x": 10,
     "y": 38,
     "w": 80,
     "h": 12,
     "style": "heading",
     "align": "center",
     "color": "",
     "locked": false
    }
   ]
  }
 ]
}$book$::jsonb)
on conflict (id) do nothing;

-- Averi's Half-Turn Mix-Up
insert into stories (id, data) values ('story-averi-half-turn-mix-up', $book${
 "id": "story-averi-half-turn-mix-up",
 "slug": "averi-half-turn-mix-up",
 "title": "Averi's Half-Turn Mix-Up",
 "blurb": "Averi's new driveway dance has one tricky word: TURN. When everyone spins a different amount, a chalk circle cut like a pizza shows them exactly how far to go.",
 "opening": "Averi was making up a dance for the Saturday driveway show.",
 "learning": "A whole turn can be split into equal parts: two halves or four quarters.",
 "value": "teamwork",
 "character": "averi",
 "ageMin": 4,
 "ageMax": 9,
 "readMinutes": 5,
 "status": "published",
 "featured": false,
 "order": 22,
 "createdAt": "2026-11-30T18:00:00.000Z",
 "updatedAt": "2026-11-30T18:00:00.000Z",
 "linkedActivity": "",
 "image": {
  "alt": "",
  "src": ""
 },
 "card": {
  "src": "/assets/books/averi-half-turn-mix-up/card.jpg",
  "alt": "Averi kneeling on the driveway drawing a chalk circle split into four equal slices"
 },
 "learn": {
  "word": "quarter",
  "say": "KWOR-ter",
  "tryIt": "Stand in the middle of a room facing a door. Make a quarter turn, then another, then another. How many quarter turns bring you back to facing the door?",
  "takeaways": [
   {
    "title": "Word to know",
    "text": "A quarter is one of four equal parts. A quarter turn faces you to the side."
   },
   {
    "title": "Two halves, four quarters",
    "text": "A half turn is two quarter turns, and it faces you backward. Four quarter turns make one whole turn, right back where you started."
   },
   {
    "title": "Clear words help a team",
    "text": "Just saying “turn” made everyone spin a different amount. Saying exactly how far helped the friends move together."
   }
  ],
  "quiz": {
   "k1": [
    {
     "q": "What did Averi draw on the driveway?",
     "choices": [
      "A circle cut into four parts",
      "A big star"
     ],
     "why": "Averi drew a chalk circle and split it into four equal parts, like a pizza.",
     "subject": "reading"
    },
    {
     "q": "If you make a half turn, which way do you face?",
     "choices": [
      "Backward",
      "Forward"
     ],
     "why": "A half turn goes halfway around, so you end up facing the back.",
     "subject": "math"
    },
    {
     "q": "Who played guitar for the dance?",
     "choices": [
      "Stacey",
      "Corey"
     ],
     "why": "Stacey strummed her guitar while Averi, Yuna and Corey danced.",
     "subject": "music"
    }
   ],
   "g23": [
    {
     "q": "Why did the friends bump into each other at first?",
     "choices": [
      "Each one turned a different amount",
      "The music was too loud",
      "They forgot the steps"
     ],
     "why": "Averi only said “turn,” so Yuna, Corey and Averi each turned a different amount.",
     "subject": "reading"
    },
    {
     "q": "How many quarter turns make one whole turn?",
     "choices": [
      "4",
      "2",
      "3"
     ],
     "why": "Four quarters make one whole, so four quarter turns bring you all the way around.",
     "subject": "math"
    },
    {
     "q": "How many quarter turns make a half turn?",
     "choices": [
      "2",
      "1",
      "4"
     ],
     "why": "Two quarters make one half, so two quarter turns make a half turn.",
     "subject": "math"
    }
   ],
   "g45": [
    {
     "q": "Averi makes a quarter turn, then another quarter turn. What fraction of a whole turn has she made?",
     "choices": [
      "One half",
      "One quarter",
      "Three quarters"
     ],
     "why": "One quarter plus one quarter is two quarters, which is the same as one half.",
     "subject": "math"
    },
    {
     "q": "Averi faces the street and makes three quarter turns. How much more must she turn to face the street again?",
     "choices": [
      "One quarter turn",
      "One half turn",
      "None, she already faces it"
     ],
     "why": "Three quarters plus one more quarter makes four quarters, one whole turn.",
     "subject": "math"
    },
    {
     "q": "How did the chalk circle help the dancers?",
     "choices": [
      "It showed equal parts of a turn they could count",
      "It kept the beat for the music",
      "It kept them in the shade"
     ],
     "why": "Each slice of the circle was one quarter turn, so the dancers could count slices and turn the same amount.",
     "subject": "math"
    }
   ]
  }
 },
 "pages": [
  {
   "id": "pg-averi-turn-0",
   "background": {
    "type": "color",
    "value": "#FFF6E2"
   },
   "layers": [
    {
     "id": "ly-averi-turn-1",
     "type": "image",
     "src": "/assets/books/averi-half-turn-mix-up/cover.jpg",
     "alt": "Averi spinning gracefully in the middle of a chalk circle cut into four slices",
     "placement": "full-bg",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 100,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-averi-turn-2",
     "type": "text",
     "content": "Averi's Half-Turn Mix-Up",
     "x": 6,
     "y": 3,
     "w": 88,
     "h": 16,
     "style": "heading",
     "align": "center",
     "color": "#7A1F19",
     "locked": false,
     "fontSize": 32
    }
   ]
  },
  {
   "id": "pg-averi-turn-1",
   "background": {
    "type": "color",
    "value": "#F4EADE"
   },
   "layers": [
    {
     "id": "ly-averi-turn-3",
     "type": "image",
     "src": "/assets/books/averi-half-turn-mix-up/p1.jpg",
     "alt": "Yuna, Corey and Averi turning different ways and bumping on the driveway while Stacey plays guitar",
     "placement": "top-half",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-averi-turn-4",
     "type": "text",
     "content": "Averi was making up a dance for the Saturday driveway show. Stacey strummed her guitar, and Yuna and Corey waited for the steps.<br><br>“Step, step, clap, and TURN!” Averi called. Yuna spun all the way around. Corey stopped halfway and faced the garage. Averi did a little turn and bonked right into Corey. Bonk!",
     "x": 10,
     "y": 55,
     "w": 80,
     "h": 39,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-averi-turn-2",
   "background": {
    "type": "color",
    "value": "#F4E8DE"
   },
   "layers": [
    {
     "id": "ly-averi-turn-5",
     "type": "image",
     "src": "/assets/books/averi-half-turn-mix-up/p2.jpg",
     "alt": "Averi sitting on the curb thinking while Yuna and Stacey wait behind her",
     "placement": "bottom-half",
     "x": 0,
     "y": 50,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-averi-turn-6",
     "type": "text",
     "content": "“Everyone turned a different amount,” Yuna said, rubbing her elbow and laughing. Stacey's guitar went plunk.<br><br>Averi frowned. “Turn” wasn't clear enough. “How do real dancers know exactly how far to turn?” she wondered.",
     "x": 10,
     "y": 8,
     "w": 80,
     "h": 40,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-averi-turn-3",
   "background": {
    "type": "color",
    "value": "#F4EADE"
   },
   "layers": [
    {
     "id": "ly-averi-turn-7",
     "type": "image",
     "src": "/assets/books/averi-half-turn-mix-up/p3.jpg",
     "alt": "Averi drawing lines across a big chalk circle to split it into four slices while Corey and Yuna watch",
     "placement": "top-half",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-averi-turn-8",
     "type": "text",
     "content": "Averi grabbed a fat piece of sidewalk chalk. She drew a big circle, then a line across it and another line the other way, like cutting a pizza into four slices.<br><br>“A whole turn goes all the way around,” she said. “If we split it into four equal parts, each part is a quarter.”",
     "x": 10,
     "y": 55,
     "w": 80,
     "h": 39,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-averi-turn-4",
   "background": {
    "type": "color",
    "value": "#F4E8DE"
   },
   "layers": [
    {
     "id": "ly-averi-turn-9",
     "type": "image",
     "src": "/assets/books/averi-half-turn-mix-up/p4.jpg",
     "alt": "Averi, Yuna and Corey standing together in the chalk circle facing the garage while Corey waves at it",
     "placement": "bottom-half",
     "x": 0,
     "y": 50,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-averi-turn-10",
     "type": "text",
     "content": "They stood in the middle of the circle, facing the street. “Quarter turn!” Averi called. Everyone turned one slice and faced the side.<br><br>“Half turn!” That was two slices. Now they all faced the garage, with their backs to the street. Corey waved at the garage door. “Hello, garage. Nice to see you again.”",
     "x": 10,
     "y": 8,
     "w": 80,
     "h": 40,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-averi-turn-5",
   "background": {
    "type": "color",
    "value": "#F4EADE"
   },
   "layers": [
    {
     "id": "ly-averi-turn-11",
     "type": "image",
     "src": "/assets/books/averi-half-turn-mix-up/p5.jpg",
     "alt": "Corey and Yuna nose to nose giggling while Averi holds up two fingers to count",
     "placement": "top-half",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-averi-turn-12",
     "type": "text",
     "content": "They practiced the dance again. On “half turn,” Corey got excited and spun all the way around. He ended up nose to nose with Yuna. “Oops,” he giggled.<br><br>So they counted the slices out loud as they turned. “One slice, two slices, stop!” This time everyone stopped in the very same spot.",
     "x": 10,
     "y": 55,
     "w": 80,
     "h": 39,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-averi-turn-6",
   "background": {
    "type": "color",
    "value": "#F4E8DE"
   },
   "layers": [
    {
     "id": "ly-averi-turn-13",
     "type": "image",
     "src": "/assets/books/averi-half-turn-mix-up/p6.jpg",
     "alt": "Averi and Yuna clapping and stepping in time while Stacey strums her guitar",
     "placement": "bottom-half",
     "x": 0,
     "y": 50,
     "w": 100,
     "h": 50,
     "fit": "cover",
     "locked": false
    },
    {
     "id": "ly-averi-turn-14",
     "type": "text",
     "content": "Then Averi made a new step for the ending. “Step, step, clap, quarter turn. Step, step, clap, quarter turn.” After four quarter turns, they were back facing the street.<br><br>“Four quarters make one whole turn!” Yuna said. Stacey played a happy strum to celebrate.",
     "x": 10,
     "y": 8,
     "w": 80,
     "h": 40,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-averi-turn-7",
   "background": {
    "type": "color",
    "value": "#F4E8DE"
   },
   "layers": [
    {
     "id": "ly-averi-turn-15",
     "type": "text",
     "content": "On Saturday, neighbors sat on lawn chairs along the driveway. Stacey strummed, and Averi, Yuna and Corey danced: step, step, clap, quarter turn. Half turn! Whole turn!<br><br>All three dancers landed facing the crowd at exactly the same moment. “Ta-da!” The neighbors clapped and cheered.",
     "x": 10,
     "y": 28,
     "w": 80,
     "h": 44,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-averi-turn-8",
   "background": {
    "type": "color",
    "value": "#F4E8DE"
   },
   "layers": [
    {
     "id": "ly-averi-turn-16",
     "type": "image",
     "src": "/assets/books/averi-half-turn-mix-up/payoff.jpg",
     "alt": "Averi, Yuna and Corey finishing their dance together in front of clapping neighbors while Stacey plays guitar",
     "placement": "full-bg",
     "x": 0,
     "y": 0,
     "w": 100,
     "h": 100,
     "fit": "cover",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-averi-turn-9",
   "background": {
    "type": "color",
    "value": "#F4E9DE"
   },
   "layers": [
    {
     "id": "ly-averi-turn-17",
     "type": "text",
     "content": "After the show, Averi drew a tiny chalk circle at the top of every new dance plan. One whole turn, two halves, four quarters, and not a single bonk.",
     "x": 10,
     "y": 32,
     "w": 80,
     "h": 36,
     "style": "body",
     "align": "left",
     "color": "",
     "locked": false
    }
   ]
  },
  {
   "id": "pg-averi-turn-10",
   "background": {
    "type": "color",
    "value": "#F4E9DE"
   },
   "layers": [
    {
     "id": "ly-averi-turn-18",
     "type": "text",
     "content": "The End",
     "x": 10,
     "y": 38,
     "w": 80,
     "h": 12,
     "style": "heading",
     "align": "center",
     "color": "",
     "locked": false
    }
   ]
  }
 ]
}$book$::jsonb)
on conflict (id) do nothing;

commit;
