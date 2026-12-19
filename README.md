# sky-courier-flight-20261219

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/DLDX0528/sky-courier-flight-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/DLDX0528/sky-courier-flight-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Sky Courier — Ring Runner: an original flight game over one hand-built island, in plain static files with no build step and no network. Fly "Mabel", a cream-and-teal courier monoplane, through three sorties — thread eight glowing rings over the island (the gates tighten as you go, and centred crossings build a streak multiplier), drop supply crates by parachute into marked villages, and grease a sunset landing onto runway 36 — every touchdown is judged on sink, speed and centreline. Chase and cockpit cameras with lit instruments and a lagging, stall-buffeting frame, altitude/speed/heading HUD tapes, a compass and minimap, a one-line flight coach for the next decision, fuel and hull that turn every sortie into decisions, stall, gear, flaps, wind drift, PAPI lights and generated engine/wind sound. The island is lit by the sun: slopes facing it brighten, the rest fall into shade, under stacked cumulus with shaded bases over a wind-ruffled sea — country roads link the strip to both villages and the lighthouse, a river threads the west valley, sailboats work the bay and a striped balloon drifts over it. Thread a ring and it bursts into confetti; bank hard and the wingtips trail vortices; push the throttle and speed streaks rake the frame edges.

Controls: arrows or WASD bank and pitch (stick-style), Shift/Ctrl throttle, Q/E rudder, G gear, F flaps, B brake, X drop crate, C camera, drag the mouse to steer, wheel for throttle, P pause, R restart.

## Run it

```sh
node serve.ts  # then open http://localhost:8080
```

Or open `game/index.html` directly in desktop Chrome. To hand the entry in, `node main.ts` copies `game/` and `screenshots/` to `/output` (or `MAKEFUN_OUTPUT_DIR`) and writes `dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=bn79sqc3&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
