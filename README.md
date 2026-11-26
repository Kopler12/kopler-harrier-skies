# kopler-harrier-skies

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/Kopler12/kopler-harrier-skies/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/Kopler12/kopler-harrier-skies/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Harrier Skies: Island Ring Run — an original 3D-feel browser flight game. Fly the **Kestrel K-7**, a single-prop bush plane, over a tropical archipelago at sunset: thread glowing rings, land on island runways, and deliver cargo between three islands. Three missions, a full HUD with instruments and minimap, and WebAudio synth sound — pure Canvas 2D with a hand-built low-poly 3D projector. No libraries, no network, no build step.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in your browser.

## How to play

Serve the `game/` folder with any static server (or run `node serve.ts` and open http://localhost:8080/), then fly with keyboard and mouse. The plane flies itself on autopilot until you take the stick, so the game is always alive — press Enter or click to fly.

### Missions

1. **Ring Run** — fly 8 glowing rings in order against the clock. Each ring is +250, with a time bonus for beating the 2:30 par.
2. **Island Courier** — land on the runways of Isla Palma, Isla Verde and Isla Coral in order to deliver cargo. Each delivery is +500. Landing on a runway refuels the plane.
3. **Free Flight** — explore the archipelago. Rings score +100 any time.

Fuel burns as you fly; a runway landing refuels. Run out of fuel and you are gliding. Land too fast, too steep, or in the sea and the sortie ends with a debrief.

### Controls

| Input | Action |
| --- | --- |
| Mouse | Steer (pointer = stick; click to capture the pointer) |
| W / S or Shift / Ctrl | Throttle up / down |
| A / D or ← / → | Roll |
| ↑ / ↓ | Pitch down / up |
| Space | Airbrake |
| C | Toggle chase / cockpit camera |
| R | Reset flight |
| P | Pause |
| M | Mute |
| 1 / 2 / 3 | Select mission |

### Instruments

Airspeed (kt), altitude AGL/MSL (ft), vertical speed, heading compass tape, artificial horizon, throttle and fuel gauges, ring/delivery counter, timer, score, minimap with islands, runways and the next ring — plus stall and pull-up warnings.

## Tech notes

- `game/src/world.js` — constants, sunset palette, island/runway/ring layout
- `game/src/terrain.js` — procedural heightmap (islands, beaches, runway pads)
- `game/src/render3d.js` — camera, perspective projection, sky/sea/clouds
- `game/src/plane.js` — the Kestrel K-7 low-poly model with spinning prop
- `game/src/physics.js` — arcade flight model: lift, stall, banked turns, landings
- `game/src/input.js` — keyboard + mouse stick
- `game/src/audio.js` — WebAudio synth: engine, wind, chimes, thuds
- `game/src/missions.js` — the three sorties, scoring, debrief
- `game/src/hud.js` — instruments, minimap, cockpit dashboard, menus
- `game/src/shots.js` — deterministic `?shot=` presets for screenshots
- `game/src/main.js` — boot, loop, state machine, autopilot attract mode

Screenshots are real renders of the game itself, staged with `?shot=takeoff`, `?shot=rings`, `?shot=cockpit` and `?shot=landing`.

## License

MIT — see [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?ref=3t08f211&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
