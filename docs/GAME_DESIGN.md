# Game design

The decisions that shape how Bauble rescue plays. When a rule here changes, change `src/game/rules.js` (or the engine)
and its tests together, and update this page.

## Goal and progression

- Each level traps one or more Christmas baubles inside force fields. Destroying all the generators around a bauble
  frees it; a starwind then scrolls the screen and pushes the rocket on to the next bauble.
- A level has one bauble per tree row it sits on, counted from the bottom: levels 1-8 have 1, 9-15 have 2, 16-21
  have 3, 22-26 have 4, 27-29 have 5 and the topper (level 30) has 6. The count rises only when a new row starts.
- Each bauble has 3 force field generators on the bottom row (levels 1-8) and one more on each row above it: 4 on
  levels 9-15, 5 on 16-21, 6 on 22-26, 7 on 27-29 and 8 on the topper (level 30), the same for every bauble of a level.
- The level ends as soon as its last bauble is freed (there is no exit gate).
- After each level the camera zooms out to the **Christmas tree galaxy**: 30 slots in rows of 8, 7, 6, 5, 3 and the
  topper, filled from the bottom. Slot L shows the last bauble of level L.
- Level 30 is the finale: the topper star lights up, "The Christmas galaxy is saved!", and the game ends (play again
  from level 1).
- **Checkpoints:** completing a tree row (after levels 8, 15, 21, 26 and 29) is a permanent checkpoint. New games and
  game-over restarts may start at the first level of the first unfinished row (fresh continues, score 0); starting from
  level 1 is always offered too.

## The rocket

- No inertia: the rocket flies where it points at a speed set by the engine power and stops when released (rocket speed
  420). Enemies follow the same movement rules, for fairness.
- **Shield and star nova caps follow the tree** (S, 2026-12-19): by the tree's three green sections, the rocket holds
  at most 3 shield points on the bottom section (levels 1-15), 4 on the middle one (16-26) and 6 on the top one
  (27-30), and at most 1 star nova on the bottom section, 2 on the middle one and 3 on the top one. A level starts with
  a full shield at its cap; carried-over shield and novas above the cap are cut down to it, and gains never go above it
  (a nova earned at the cap is lost).
- **Shield:** up to 6 points (red baubles in the HUD; see the caps above). No regeneration and no pickups; +1 for each bauble freed, +1 for each shield
  bubble brought down (S, 2026-12-18) and +1 more for finishing the level. The shield carries over to the next level; replaying or restarting a level uses the shield the
  level began with.
- **One rocket per attempt:** a destroyed rocket is game over. There are 3 continues for the whole game (a continue
  restarts the current level with a full shield); after that, restart from level 1 or the checkpoint. The run is saved,
  so reloading the page can't refill continues.
- Hits show a big red growing and fading ring around the rocket and a red flash at the screen edges.
- **Star nova** (special weapon): start with 1, +1 for every bauble freed (up to the cap above). A huge shockwave from the
  rocket wipes out the enemies and enemy shots it touches (the rest are destroyed when it ends) and gives the same 1.1 s
  of invincibility as a hit.
- **Aim assist:** regular shots bend slightly toward the target nearest their line of fire (an enemy, a shield generator
  or a generator that can be hurt), aiming where a moving enemy will be. A shot turns at most about 8.6° (0.15 rad), and
  only toward a target it would miss by no more than 60 units beyond the target's edge, so far-off shots get no more
  help than close ones. Power-up shots (laser, homing missiles, spread shot) get no assist.
- **Weapon power-ups:** one per bauble, at a random time and place: laser (continuous scorching beam), homing missiles,
  spread shot. A hit while carrying one costs only the power-up, not a shield point (it still gives the 1.1 s of
  invincibility); the power-ups are also reset at the start of a level.

## Enemies

- **Enemies alive at once follow the tree row:** 1 on the first row (levels 1-8), 2 on the second (9-15), 3 on the
  third (16-21), 4 on the fourth (22-26), 5 on the fifth (27-29) and 6 on level 30, the same for every bauble of a
  level. **Normally enemies arrive one at a time** with regular shots (aim assist does not count as homing), laser or
  spread shot, and **the wait grows with the enemies alive right now** (S, 2026-12-19): one spawn interval with none
  alive, 1.5 intervals with one, 2 with two, and so on (`SPAWN_MULT_STEP` = 0.5 more per enemy alive), recomputed
  whenever that count changes. **While the rocket carries homing missiles** the wait is always two intervals
  (`HOMING_INTERVAL_MULT` = 2), however many are alive, but they top up instead: that long after the cap stops being
  full, all the missing enemies arrive at once (kept at least 220 units apart). Picking up or losing a weapon, or an
  enemy arriving or leaving, mid-wait keeps the time already waited. Each enemy warps in right
  inside the player's view, near the edge of the screen (5% of the shorter side in, 30 to 60 pixels), at a fringe spot
  at least 90% as far from the rocket as the farthest one (`SPAWN_FAR_SHARE`), clear of the force field and
  generators. Enemies no longer spawn on a timer at the arena's edge.
- **Bauble countdown** (S, 2026-12-19): every bauble has a countdown of a few seconds for each of its generators,
  main and shield generators alike. The seconds per generator fall linearly with the level (S, 2026-12-19), from 10 s
  on level 1 to 5 s on level 30 (`COUNTDOWN_PER_GENERATOR_START`/`_END`), 5/29 s (about 0.17 s) less each level:
  about 8.79 s on level 8, 8.62 s on level 9, 7.41 s on level 16 and 6.38 s on level 22. With 3 generators on levels
  1-8, 7 on 9-15 (4 + 3), 11 on 16-21, 15 on 22-26, 19 on 27-29 and 23 on level 30, a bauble's countdown is 30 s on
  level 1, about 26 s on level 8, 60 s on level 9, 53 s on level 15, 82 s on level 16, 96 s on level 22, 105 s on
  level 27 and 115 s on level 30 (not rounded; the display rounds up to whole seconds). It shows on the bauble and under the generator diamonds in
  the HUD (orange and ticking in the last 10 s), and only the bauble being fought at counts down (not during the
  starwind, a pause or the menu). When it runs out, that bauble's base spawn interval halves
  (`OVERTIME_INTERVAL_MULT` = 0.5; the multipliers below still apply, and the time already waited is kept) until it
  is freed, and **one bomber warps in right away** at the fringe of the view, whatever else is around: neither the
  enemy cap nor the one-bomber limit holds it back (a star nova in progress delays it until the nova ends). The
  next bauble starts a fresh countdown at the full interval. The escape time below is not halved.
- **Escaping an enemy:** an enemy that stays out of view for one spawn interval (`OUT_OF_VIEW_GAPS` = 1, about 4 s
  on level 1, never doubled) leaves quietly, with no score, and counts as missing from then on, like a destroyed one.
- **Only one bomber at a time**, anywhere in the game (they are the strongest enemy; the bomber a bauble's countdown
  sends is the one exception), and **at most two drones at a
  time** (S, 2026-12-18: three is too much). Darts have no limit of their own beyond the cap.
- **Spawn interval** (S, 2026-12-19): 4 s on level 1 (±20%), falling linearly with the level to 2 s on level 30, about
  0.069 s (2/29 s) shorter each level: about 3.45 s on level 9, 3.17 s on level 13 and 2.97 s on level 16. Every bauble
  of a level uses the same interval and destroying generators does not change it, so it never jumps back up. The clock
  counts from the moment the cap stops being full (later losses do not restart it) and waits while the cap is full,
  so after an enemy is destroyed the next arrival comes a full wait later (1 + 0.5 × the enemies still alive
  intervals, or two with homing missiles). For example, on level 30 (cap 6, 2 s interval) the sixth enemy comes 5 s
  after the fifth, and after one of six is destroyed the next comes 7 s later.
- Types: purple **drones** (slow followers, about 175), green **darts** (cruise about 250, charge fast at 650 on level 1,
  +20 per level, capped at 810 from level 9),
  **bombers** (slow, about 80 to 105, heavy). All get slightly faster with the level. Darts appear from level 2,
  bombers from level 3.
- Bomber hit points: 10 + level (11 on level 1, 23 from level 13).
- **Hit points stop growing after level 13:** generators (9 + 2 × level: 11 on level 1, 35 from level 13), shield
  generators (40% of a generator), bombers, drones (3 on level 1, 6 from level 12) and darts (2 on level 1, 5 from
  level 12) are as tough on levels 14-30 as on level 13. Later levels get harder through more baubles, generators,
  shield generators and bombers, not tougher targets.
- **Enemy acceleration stops growing after level 13** (S, 2026-12-18): drones 330 + 15 × level (345 on level 1, 525
  from level 13), darts 420 + 15 × level (435 on level 1, 615 from level 13).
- **Enemy shooting stops growing after level 13** (S, 2026-12-18): fire rate 1 + 0.07 × level (1.07× on level 1,
  1.91× from level 13), drone bullets 235 + 10 × level (365 from level 13), bomber bullets 190 + 6 × level (268 from
  level 13) and 5 + level / 2 bullets per bomber spread (11 from level 13). Drones fire bursts of 1, 2 from level 4
  and 3 from level 8.
- **Bombers shoot at once** (S, 2026-12-19): a bomber fires its first spread the moment it is in view with a clear
  line of fire, at any distance (`BOMBER_FIRST_SHOT` = 0), then every 2.8 to 3.6 s divided by the fire rate. Drones
  wait 1.5 to 2.6 s after arriving and shoot only within 650 of the rocket (`DRONE_FIRE_RANGE`). After an enemy
  regains a line of fire it waits at least 0.4 s before its next shot (never before a bomber's first).
- The AI takes up firing positions and leads its shots (predictive aim), but early levels stay manageable; sharpness
  ramps from level 1 to level 9.
- **Cover:** the baubles, their force fields, the generators (and their shield bubbles) and the shield generators block enemy shots and charging darts (darts crash).
  The player can hide; enemies flank to regain a line of fire and only shoot with a clear line.
- Generators never shoot.

## Shield generators

- From the second tree row up, some force field generators hide inside a shield bubble powered by **3 shield
  generators**: metal trident heads with a slightly 3D, space-gear look (an engine pod at the back, glowing circuit
  traces), their prongs facing the generator they protect and linked to its bubble by thin pulsing beams. Each bauble
  of a level gives its tridents a different colour. The bubble stops every shot (bullets, laser, missiles) until all
  three are destroyed; then the generator can be destroyed as usual, and bringing the bubble down gives the rocket one
  shield point (never above the maximum).
- Protected generators per bauble: none on the bottom row (levels 1-8), 1 on levels 9-15, 2 on 16-21, 3 on 22-26, 4 on
  27-29 and 5 on the topper (level 30), the same for every bauble of a level.
- The three shield generators of a generator sit unevenly around it, in angle and distance. They are weaker than a
  generator (40% of its strength), worth 200 points, and are solid cover like the generators.
- In the HUD, dots under a generator's diamond count its shield generators still standing; the off-screen arrows point
  only at what can be destroyed now (shield generators and unprotected generators).

## Generator layout

- Generators and shield generators never touch each other, the force field or the bauble: every one keeps at least 44
  units from the field and 60 units from any other generator group, so the rocket (28 wide) can fly between them. A
  shield generator keeps at least 34 units from its own generator's bubble and 44 from its siblings.
- A generator's beam to the field never runs through another generator or shield generator.
- They all orbit the bauble together, like one wheel, so the layout never overlaps as they turn.
- They stay within the rocket's reach (see the camera rule below). Only if a screen is too small to fit them does the
  layout move outward, rather than overlap.
- The layout is in `src/game/layout.js` and is unit tested for every level and bauble on a range of screen sizes.
- No score "bits" float to the player after kills.

## Levels and look

- Levels are procedural and seeded by the level number.
- Variety grows with the level: bauble radius about 55 to 230, generators 70 to 630 beyond the field, uneven angles.
- The camera keeps a constant zoom. It follows the rocket, but a slice of the bauble (about 4% of the screen) always
  stays in view and the rocket stays on screen; that limits how far the rocket can fly, and the generators are placed
  within that reach.
- Background parallax, fastest to slowest: the bauble and world (1.0), planets (about 0.42), deep-space wonders (black
  holes, supernovas, pulsars, nebulae; about 0.2), stars (0.02 to 0.08). Black holes and nebulae use realistic
  procedural textures (a lensed accretion disk, fBm gas clouds).
- The sky palette changes every level (violet, ocean, crimson, aurora, amber, indigo, rose, ice, cycling), and each
  bauble of a level gets a different generator crystal colour.
- The overall look: colourful and magical, a 2D starry galaxy.

## Controls

- **Touch:** twin sticks. A floating move stick on the left (direction = facing and movement, distance from the centre
  = speed) and a floating aim stick on the right that replaces a fire button (touching it shoots, its direction sets
  the shot direction). The sticks rest where they were last used (saved). The nova button sits just above the right
  stick, semi-transparent; only its count badge is solid when a nova is available.
- **Gamepad:** left stick moves (tilt = speed), right stick aims and fires (RT and RB also fire), B fires a nova, A
  presses menu buttons, Start pauses.
- **Desktop:** W A S D or the arrow keys fly directly, the mouse aims independently, the left button shoots, Space
  fires a nova, P pauses.
