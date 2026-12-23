# Neon Harbor Kart GP

[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/Yubing521/neon-harbor-kart-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/Yubing521/neon-harbor-kart-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

A pseudo-3D kart racer at a neon-lit dusk harbour, drawn entirely in
code on canvas with synthesised WebAudio sound. Eight karts, three
circuits, drift mini-turbos, item crates, boost pads, hidden shortcuts
and a very determined seagull.

## How to play

Open `game/index.html` in desktop Chrome (or run `node serve.ts` and
visit the printed address). No network, no build step.

Pick a circuit — **Harbor Loop**, **Lighthouse Climb** or
**Container Yard** — then race a single 3-lap Grand Prix or the full
**Harbor Cup** across all three tracks for points (10-8-6-5-4-3-2-1).
You start last on the grid; seven named rivals with individual skill
and temperament race the line, drift the bends and use their items.

| Action | Keys |
| --- | --- |
| Accelerate / brake / reverse | ↑ ↓ or W S |
| Steer | ← → or A D (or hold the mouse left / right) |
| Drift | Hold SHIFT (or X) while steering — sparks turn blue, orange, violet |
| Mini-turbo | Release SHIFT after a charged drift |
| Use item | SPACE or E (or click the item slot) |
| Pause / restart / mute / help | P or ESC · R · M · H |

Floor the throttle just as the start lights go green for a rocket
start — too early and the engine stalls.

## Items

Floating crates hand out harbour originals, weighted by race position
so leaders defend and trailers come back:

- **Turbo Pepper** (and a Triple Pepper) — a chilli with rocket manners.
- **Oil Slick** — dropped behind you for whoever follows too closely.
- **Seagull Seeker** — a gull that hunts the kart ahead and spins it.
- **Lighthouse Glow** — beacon light: untouchable, and quick.

Every circuit also hides a shortcut apron (dock planks, a shingle
cut, a warehouse lane) signposted in teal, plus glowing boost pads
on the racing line.

## Layout

- `game/index.html` — shell and stage
- `game/src/config.js` — constants, racer roster, item definitions
- `game/src/tracks.js` — the three circuits and the segment builder
- `game/src/road.js` — projection and road maths
- `game/src/karts.js` — kart state and all kart/item artwork
- `game/src/items.js` — item rolls, use, oil and gull hazards
- `game/src/ai.js` — rival racing lines, drifting, item temperament
- `game/src/audio.js` — WebAudio engine, effects and music loop
- `game/src/render.js` — sky, road, roadside sprites, particles
- `game/src/hud.js` — instruments, menus, results and cup podium
- `game/src/main.js` — state machine, physics, input, screenshot poses
- `screenshots/` — four real renders (`#shot1` … `#shot4` poses)
- `main.ts` — hands the game in; `serve.ts` — local static server

## License

MIT — see `LICENSE`.
