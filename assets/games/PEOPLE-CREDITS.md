# People in Kart Rally and Ribbon Road

3D people by **Quaternius** (https://quaternius.com), released under **CC0 1.0** (public domain,
https://creativecommons.org/publicdomain/zero/1.0/). No credit is required; we give it anyway.

| Folder | Pack | Files |
|---|---|---|
| `kart-rally/drivers/` | Ultimate Animated Character Pack (Nov 2019) | Casual (male and female), Casual2 female, Casual3 (male and female) |
| `ribbon-road/people/` | Ultimate Modular Men (Feb 2022) | Casual_2, Casual_Hoodie, Farmer, Worker, Suit |
| `ribbon-road/people/` | Ultimate Modular Women (Apr 2022) | Casual, Formal, Suit |

Changes made for this site (scripts/slim-people.mjs): only the animations we use are kept (drivers: SitDown,
Victory; town: Walk, Idle_Neutral, Wave), the unused UVs are dropped, weapons are removed (the Suit man came
with a pistol), and the files are compressed with meshopt (decoder: assets/vendor/three/0.160.0/addons/libs).
Skin, clothes and hair are recolored in code. Left out on purpose: costume characters (zombies, ninjas,
soldiers and so on) and the woman worker (cropped top).
