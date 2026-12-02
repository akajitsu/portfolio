# Tests

Tests for the 3D universe at `/explore`, and for the portfolio's own pages
where the two meet. There are two kinds, and both run from the project folder.

## Unit tests: `npm test`

These run in plain Node (23.6 or newer), with no browser and no server. They
test the pure logic straight from `src/explore/lib/`:

| File | What it checks |
| --- | --- |
| `unit/ship.test.mts` | The flight model: acceleration, braking, turning, unlimited boost (no fuel, no cooldown), collisions, a smooth stop at the world's edge even at full boost, analog (touch) throttle, frame-rate independence |
| `unit/autopilot.test.mts` | Autopilot routes against the real destination layout: every trip clears every landmark and parks inside reach |
| `unit/governor.test.mts` | Auto graphics: steps down when slow, recovers, ignores hitches and background tabs, never flip-flops |
| `unit/regions.test.mts` | The five star systems: separated by open space and inside the world. Also: which system the ship is in (with hysteresis), cruise speed between systems and easing back inside one, and the edge still stopping a ship at full cruise |

## Browser tests: `npm run test:e2e`

Real Chromium drives the production build. Start the site first, in a second
terminal:

```bash
npm run build
npm start -- -p 3210
```

Then run `npm run test:e2e` for every suite, one after another, or just some
with `npm run test:e2e -- journey mobile`. Screenshots are saved in
`tests/e2e/output/`, which is not committed.

The suites draw the universe on this computer's graphics card. Set
`ASTRA_SOFTWARE=1` to draw in software instead (SwiftShader). That gives the
same result on any machine, but it is much slower. One check in `mobile`
always uses software drawing, because it needs a genuinely slow device. To use
another address, set `ASTRA_URL=http://localhost:3000`.

First time on a new machine, run `npx playwright install chromium`.

| Suite | What it checks |
| --- | --- |
| `flight` | Keyboard flight, unlimited boost, collisions, the interaction prompt taking over from a name label, the world's edge |
| `journey` | The arrival: a dark sky, then hyperspace with no title screen, landing ready to fly. Also: skipping it, reduced motion, every section's panel (including the games and certificates), and the portfolio's own home page and its links to `/explore` |
| `navigation` | No navbar in the universe; the map is the way around. Also: opening a section from the map, travel and fast travel, setting a course, taking back control from the autopilot, phones, reduced motion |
| `universe` | Star systems, cruising through open space, the arrival banner, name-only distant labels (no distance read-outs), the galaxy and system map, fast travel to visited systems, hidden stars, orbiting a world, the ship's engines, and the fonts loaded |
| `polish` | Sound: off by default, never autoplays (not even the arrival's), every event heard. Also: shooting stars, asteroids, and the constellation's lines drawing in |
| `mobile` | Touch controls, layouts on phones and tablets (the arrival's Skip included), the pause menu and settings, auto graphics, and the fallbacks when WebGL is missing, fails or is lost, each linking to the portfolio's sections |
| `readiness` | Every link and image on the portfolio's pages, and a keyboard-only tour reaching every section through the map. Also: 11 screen sizes, an accessibility audit (axe), metadata, and the 404 page |

The accessibility audit needs `axe-core`, which is not one of the site's
dependencies. Either install it or point `AXE_PATH` at a copy of
`axe.min.js`; without it, that part is skipped with a note.

## Performance: `npm run test:perf`

These are measured on this computer's graphics card:

- loading time, on a fast connection and on a simulated mid-range phone
- frame rate for each graphics preset
- frame pacing at 60 Hz
- auto graphics on real hardware
- a memory soak test
- the picture itself (never a black screen)
- the arrival's smoothness on a first visit
- going back and forth between the portfolio and the universe, with nothing left behind

Results depend on the machine, so the checks are deliberately generous.

## Notes

- The suites use the `?debug` URL parameter, which exposes live state on
  `window.__astra` so tests can see what the ship and store are doing.
  `?focus=<destination>` starts there directly, skipping the arrival.
- They read text the visitor sees, so changing the content in `src/data/` can
  mean updating a test's expectations.
