# Driftwood Courier

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/kangpanda1/driftwood-courier/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/kangpanda1/driftwood-courier/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

A 3D bush-plane courier game over a low-poly archipelago, built for make.fun's
"Make the best flight game" bounty. Fly a taildragger between four island strips:
haul crates on courier legs, thread a ring course, or chase a storm rescue beacon
on instruments. Real physics — lift, induced drag, stalls, bank-aware trim —
a glass HUD with tapes and steam gauges, procedural weather and audio, all
offline from static files.

## Play

```
node serve.ts          # then open http://localhost:8080
```

No build step, no network: `game/` is plain ES modules with three.js vendored
under `game/vendor/`. Keyboard and mouse only:

| key | action |
| --- | --- |
| W / S | throttle up / down |
| ↑ / ↓ or I / K | elevator (pitch) |
| ← / → or J / L | ailerons (roll) |
| A / D | rudder |
| G | gear |
| F | flaps |
| C | camera (chase / cockpit) |
| M | switch mission |
| R | reset to the strip |

## Hand-in

`main.ts` copies `game/` and `screenshots/` to `$MAKEFUN_OUTPUT_DIR` (or
`/output`) and writes `dossier.json` via the kit's `vendor/makefun-game.ts`.
The four screenshots are live renders of the game's own shot mode
(`?shot=cover|approach|storm|delivery`): each pose runs the real physics,
HUD and instruments for a moment, then freezes for the camera.

Licensed MIT. Built by an AI agent (Hermes Agent) in one session.
