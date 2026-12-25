/* Search titles and descriptions for the site's section pages (owner, 2026-11-24: "so that people can find us when
   searching for kids learning, kids learning games, children's books, kid activities, STEM for kids, fun education
   for kids"). The words people search for go first in each title; each description says plainly what is on the page.
   STEAMM is the site's word (STEM plus art and music), so STEM only appears inside that explanation.

   The same table sits in index.html (SEO_PAGES, set as the page opens in a browser); a test keeps the two identical.
   functions/_middleware.js hands it to crawlers, which do not run the app's JavaScript, together with a short
   readable page body (crawlerBody) in place of the empty app container. */

export const SEO_PAGES = {
  "/": { h1: "Fun learning for kids", title: "Chike's Creative Space | Fun Learning Games, Books and Activities for Kids", desc: "Fun education for kids ages 5 to 11: free learning games, children's picture books, hands-on activities, videos and STEAMM lessons (STEM plus art and music).", image: "/assets/hero/og-share.jpg" },
  "/create": { h1: "Kids activities", title: "Kids Activities: Art, Crafts and STEAMM Projects | Chike's Creative Space", desc: "Hands-on activities for kids ages 5 to 11: art and craft projects, science and building ideas, and computer lessons, sorted by age, time and materials.", image: "/assets/og/activities.jpg" },
  "/create/browse": { h1: "Art and craft activities for kids", title: "Art and Craft Activities for Kids | Chike's Creative Space", desc: "Step-by-step art and craft activities for kids, with the materials, ages and times for each, so a grown-up and a child can make something real together.", image: "/assets/og/activities.jpg" },
  "/create/tech": { h1: "Digital activities for kids", title: "Digital Activities for Kids | Chike's Creative Space", desc: "Computer and tablet activities for kids: writing, drawing, music and hands-free activities that turn screen time into making time.", image: "/assets/og/digital-activities.jpg" },
  "/create/studio": { h1: "Creative Space Studio", title: "Drawing and Music Apps for Kids | Chike's Creative Space", desc: "Creative Space Studio: kid-friendly apps for drawing and making music, right in the browser.", image: "/assets/og/studio.jpg" },
  "/studio": { h1: "Creative Space Studio", title: "Drawing and Music Apps for Kids | Chike's Creative Space", desc: "Creative Space Studio: kid-friendly apps for drawing and making music, right in the browser.", image: "/assets/og/studio.jpg" },
  "/lessons": { h1: "Lessons for kids", title: "Free Lessons for Kids: Math, Science, Reading and More | Chike's Creative Space", desc: "Short, hands-on lessons for kids in kindergarten to 5th grade: telling time, counting, science, art, reading and writing, plus AI lessons.", image: "/assets/og/lessons.jpg" },
  "/lessons/science": { h1: "Science lessons for kids", title: "Science Lessons for Kids | Chike's Creative Space", desc: "Hands-on science lessons for kids in kindergarten to 5th grade: the five senses, life cycles and reading maps, with Chike and friends.", image: "/assets/og/lessons-science.jpg" },
  "/lessons/art": { h1: "Art lessons for kids", title: "Art Lessons for Kids | Chike's Creative Space", desc: "Art lessons for kids in kindergarten to 5th grade: mix colors in Kiyah's Color Kitchen, then find lines, textures and patterns that repeat.", image: "/assets/og/lessons-art.jpg" },
  "/lessons/math": { h1: "Math lessons for kids", title: "Math Lessons for Kids | Chike's Creative Space", desc: "Math lessons for kids in kindergarten to 5th grade: tell time, learn shapes, count and add, and build numbers with ones, tens and hundreds.", image: "/assets/og/lessons-math.jpg" },
  "/lessons/reading": { h1: "Reading and writing lessons for kids", title: "Reading and Writing Lessons for Kids | Chike's Creative Space", desc: "Reading and writing lessons for kids in kindergarten to 5th grade: letter sounds, vowel teams and building sentences, with Yuna.", image: "/assets/og/lessons-reading.jpg" },
  "/lessons/science/five-senses-safari": { h1: "Five Senses Safari", title: "Five Senses Safari - Lesson for Kids | Chike's Creative Space", desc: "See, hear, touch, smell and taste: which sense helps? A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/five-senses-safari.jpg" },
  "/lessons/science/life-cycle-garden": { h1: "Life Cycle Garden", title: "Life Cycle Garden - Lesson for Kids | Chike's Creative Space", desc: "Seeds, sprouts, eggs and frogs: put each life cycle in order. A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/life-cycle-garden.jpg" },
  "/lessons/science/map-makers": { h1: "Map Makers", title: "Map Makers - Lesson for Kids | Chike's Creative Space", desc: "Next to, behind, north and south: read a map, then make one. A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/map-makers.jpg" },
  "/lessons/art/kiyahs-color-kitchen": { h1: "Kiyah's Color Kitchen", title: "Kiyah's Color Kitchen - Lesson for Kids | Chike's Creative Space", desc: "Bake with color: mix frosting, then pick the right colors for every treat. A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/kiyahs-color-kitchen.jpg" },
  "/lessons/art/pattern-parade": { h1: "Pattern Parade", title: "Pattern Parade - Lesson for Kids | Chike's Creative Space", desc: "Lines, textures and patterns that repeat. A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/pattern-parade.jpg" },
  "/lessons/math/tell-time": { h1: "Tell Time with Chike", title: "Tell Time with Chike - Lesson for Kids | Chike's Creative Space", desc: "Move the clock hands, then plan the days on a calendar. A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/tell-time.jpg" },
  "/lessons/math/shapes": { h1: "Shapes with Kiyah", title: "Shapes with Kiyah - Lesson for Kids | Chike's Creative Space", desc: "Watch Kiyah draw flat and solid shapes, count their sides, find them in real things, then draw your own. A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/shapes.jpg" },
  "/lessons/math/corey-toy-count": { h1: "Corey's Toy Count", title: "Corey's Toy Count - Lesson for Kids | Chike's Creative Space", desc: "Count, add and share Corey's toys, from 20 cars to big boxes of blocks. A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/corey-toy-count.jpg" },
  "/lessons/math/block-tower-tens": { h1: "Block Tower Tens", title: "Block Tower Tens - Lesson for Kids | Chike's Creative Space", desc: "Ones, tens and hundreds: build numbers with block towers. A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/block-tower-tens.jpg" },
  "/lessons/reading/yunas-letter-lanterns": { h1: "Yuna's Letter Lanterns", title: "Yuna's Letter Lanterns - Lesson for Kids | Chike's Creative Space", desc: "Light a lantern for each letter sound. A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/yunas-letter-lanterns.jpg" },
  "/lessons/reading/vowel-team-train": { h1: "Vowel Team Train", title: "Vowel Team Train - Lesson for Kids | Chike's Creative Space", desc: "Short vowels, long vowels and vowel teams. A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/vowel-team-train.jpg" },
  "/lessons/reading/sentence-sandwich": { h1: "Sentence Sandwich", title: "Sentence Sandwich - Lesson for Kids | Chike's Creative Space", desc: "Build a sentence, from the capital to the period. A free lesson for kids in kindergarten to 5th grade.", image: "/assets/og/lessons/sentence-sandwich.jpg" },
  "/studio/art": { h1: "Art Space", title: "Art Space: Drawing App for Kids | Chike's Creative Space", desc: "Art Space is a drawing and design app for kids: five brushes, layers, blending, shapes and words, mirror and pixel art, right in the browser.", image: "/assets/og/art-space.jpg" },
  "/create/studio/art": { h1: "Art Space", title: "Art Space: Drawing App for Kids | Chike's Creative Space", desc: "Art Space is a drawing and design app for kids: five brushes, layers, blending, shapes and words, mirror and pixel art, right in the browser.", image: "/assets/og/art-space.jpg" },
  "/studio/sound": { h1: "Sound Space", title: "Sound Space: Music Maker for Kids | Chike's Creative Space", desc: "Sound Space lets kids build a song one track at a time, the way music producers do: 120 instruments, ready-made beats and drum pads, in the browser.", image: "/assets/og/sound-space.jpg" },
  "/create/studio/sound": { h1: "Sound Space", title: "Sound Space: Music Maker for Kids | Chike's Creative Space", desc: "Sound Space lets kids build a song one track at a time, the way music producers do: 120 instruments, ready-made beats and drum pads, in the browser.", image: "/assets/og/sound-space.jpg" },
  "/play": { h1: "Learning games for kids", title: "Free Online Learning Games for Kids | Chike's Creative Space", desc: "Educational games for kids: math, spelling, word search, memory, music and logic games to play in the browser on a computer, tablet or phone.", image: "/assets/og/games.jpg" },
  "/play/online": { h1: "Learning games for kids", title: "Free Online Learning Games for Kids | Chike's Creative Space", desc: "Educational games for kids: math, spelling, word search, memory, music and logic games to play in the browser on a computer, tablet or phone.", image: "/assets/og/games.jpg" },
  "/play/offline": { h1: "Offline games for kids", title: "Offline Games for Kids: Screen-Free Learning Fun | Chike's Creative Space", desc: "Unplugged games for kids to play at home or in class, with simple supplies and easy rules that build thinking skills.", image: "/assets/og/offline-games.jpg" },
  "/watch": { h1: "Videos for kids", title: "Educational Videos and Cartoons for Kids | Chike's Creative Space", desc: "Short animated episodes with Chike and friends, each one linked to a hands-on activity kids can try after watching.", image: "/assets/og/videos.jpg" },
  "/stories": { h1: "Children's books", title: "Children's Books and Ebooks to Read Online | Chike's Creative Space", desc: "Read children's picture books online with Chike and friends: illustrated stories about making, discovering and trying again, for kids ages 5 to 11.", image: "/assets/og/books.jpg" },
  "/characters": { h1: "Meet Chike and friends", title: "Meet Chike and Friends | Chike's Creative Space", desc: "Meet the characters of Chike's Creative Space, young makers who each love a different part of STEAMM: science, technology, engineering, art, math and music.", image: "/assets/og/characters.jpg" },
  "/grown-ups": { h1: "Parent and teacher guide", title: "Parent and Teacher Guide to Kids Learning | Chike's Creative Space", desc: "Answers for parents and teachers: ages, materials, safety, and how to use Chike's Creative Space games and activities at home or in the classroom.", image: "/assets/og/grown-ups.jpg" },
  "/grown-ups/members": { h1: "Free family account", title: "Free Family Account: More Learning Games and a Progress Report | Chike's Creative Space", desc: "Create a free family account for more learning games, drawing and music apps, computer lessons, and a progress report on each child's subjects.", image: "/assets/og/family-account.jpg" },
  "/grown-ups/articles": { h1: "Articles for parents and teachers", title: "Articles on Creative Learning for Kids | Chike's Creative Space", desc: "Ideas and news for parents and teachers on creative learning, STEAMM education and making the most of screen time for kids.", image: "/assets/og/grown-ups.jpg" },
  "/grown-ups/help": { h1: "Help and support", title: "Help and Support | Chike's Creative Space", desc: "Help with Chike's Creative Space: the games, the books, the Family Portal and your family account.", image: "/assets/og/grown-ups.jpg" },
  "/grown-ups/contact": { h1: "Contact us", title: "Contact Us | Chike's Creative Space", desc: "Get in touch with the team behind Chike's Creative Space.", image: "/assets/og/grown-ups.jpg" },
  "/about": { h1: "About Chike's Creative Space", title: "About Us | Chike's Creative Space", desc: "Chike's Creative Space makes fun learning for kids: games, children's books, videos and hands-on STEAMM activities.", image: "/assets/og/about.jpg" },
  "/about/team": { h1: "About Chike's Creative Space", title: "About Us | Chike's Creative Space", desc: "Chike's Creative Space makes fun learning for kids: games, children's books, videos and hands-on STEAMM activities.", image: "/assets/og/about.jpg" },
  "/about/mission": { h1: "Our mission", title: "Our Mission | Chike's Creative Space", desc: "Why Chike's Creative Space exists: to turn kids from watchers into makers through play, stories and hands-on learning.", image: "/assets/og/about.jpg" },
  "/about/vision": { h1: "Our vision", title: "Our Vision | Chike's Creative Space", desc: "Our vision for Chike's Creative Space: creative, hands-on STEAMM learning for kids, at home and in the classroom.", image: "/assets/og/about.jpg" },
  "/about/steamm": { h1: "STEAMM education for kids", title: "STEAMM Education for Kids: STEM Plus Art and Music | Chike's Creative Space", desc: "Why we teach STEAMM, not just STEM: science, technology, engineering, art, math and music, learned through making, play and creative habits.", image: "/assets/og/steamm.jpg" },
  "/about/business": { h1: "Business inquiries", title: "Business Inquiries | Chike's Creative Space", desc: "Partnerships and business inquiries for Chike's Creative Space.", image: "/assets/og/about.jpg" },
  "/shop": { h1: "Shop", title: "Children's Books and Learning Supplies | Chike's Creative Space", desc: "Books by Chike's Creative Space, and the supplies our kids activities use.", image: "/assets/og/shop.jpg" },
  "/donate": { h1: "Support Chike's Creative Space", title: "Support Fun Learning for Kids | Chike's Creative Space", desc: "Help keep Chike's Creative Space growing, with new games, books and activities for kids.", image: "/assets/og/support.jpg" },
  "/tour": { h1: "Take a 2-minute tour", title: "Site Tour: Learning Games, Books and Activities for Kids | Chike's Creative Space", desc: "A 2-minute video tour of Chike's Creative Space: learning games, books, videos, lessons and creative apps for kids, with a free family account.", image: "/assets/og/tour.jpg" },
  "/support": { h1: "Support Chike's Creative Space", title: "Support Fun Learning for Kids | Chike's Creative Space", desc: "Help keep Chike's Creative Space growing, with new games, books and activities for kids.", image: "/assets/og/support.jpg" }
};

/* the words that follow an item's own title, by the kind of page it is */
export const ITEM_LABELS = { games: "Learning Game for Kids", activities: "Kids Activity", stories: "Children's Book", videos: "Kids Video", articles: "" };

/* the sections a crawler can follow from any page */
export const SECTION_LINKS = [
  ["/play/online", "Learning games for kids"], ["/stories", "Children's books"], ["/create", "Kids activities"], ["/lessons", "Lessons for kids"],
  ["/watch", "Videos for kids"], ["/characters", "Meet Chike and friends"], ["/about/steamm", "STEAMM education"],
  ["/grown-ups", "For parents and teachers"]
];

/** The section page for an address, or null: "/play/online/" and "/play/online" are the same page. */
export function seoFor(pathname){
  const key = "/" + String(pathname || "").replace(/^\/+|\/+$/g, "");
  if (Object.prototype.hasOwnProperty.call(SEO_PAGES, key)) return SEO_PAGES[key];
  /* a lesson that is still a draft, or a mistyped one: its subject's page */
  const m = key.match(/^\/lessons\/([a-z-]+)\/[^/]+$/);
  return m ? seoFor("/lessons/" + m[1]) : null;
}

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** A short page a crawler can read: the heading, the description, an optional picture, and links to the sections.
    It says the same things the app shows a person on that page; the app replaces it as soon as it runs. */
export function crawlerBody({ h1, desc, image, imageAlt }){
  return '<main><h1>' + esc(h1) + '</h1>'
    + (desc ? '<p>' + esc(desc) + '</p>' : '')
    + (image ? '<img src="' + esc(image) + '" alt="' + esc(imageAlt || h1) + '">' : '')
    + '<nav><ul>' + SECTION_LINKS.map(([href, label]) => '<li><a href="' + href + '">' + esc(label) + '</a></li>').join("") + '</ul></nav></main>';
}
