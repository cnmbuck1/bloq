# Build 14: Overdrive smoothness and stability pass

Chris's feedback on 1.0 (106): generally better, still laggy during some Overdrives, more noticeable after 100,000 points. Preparing for submission. No visual or rules changes.

## Causes found

| Cause | Effect |
| --- | --- |
| Overdrive's gold frame glow was drawn as a board-sized image every frame; almost all of it is empty, but the phone still blends every pixel. | Overdrive frames cost about twice a normal frame (35 ms vs 17 ms in the test browser). |
| The Overdrive warmth and the drifting background light were large scaled blends at full 3x resolution. | Same: extra cost on every backdrop repaint during Overdrive. |
| The whole board was redrawn 60 times a second even when nothing on it moved. | Constant work for the whole session; phones heat up and slow themselves down after a long run (the likely link to "after 100,000 points": those are long sessions). |
| The local analytics log (up to 3,000 events, ~400 KB) was re-serialised and written to storage every 2 seconds of play. | A main-thread stall every 2 s that grows as the log fills over many sessions. |

## Fixes

- Frame glows are drawn as four edge strips, 1:1 on device pixels (only the lit band).
- Background light (drifts, dust, blooms, combo tint, Overdrive warmth) moved to its own layer at 1.5 pixels per point; the static background is painted once per layout.
- The game canvas redraws only when something can have changed (animation, drag, breathing Pulse/Overdrive light, state change, glint due), and at least twice a second.
- Analytics log capped at 800 events, written at most every 20 s in idle time (and when the app is hidden).

## Measured (Chromium, iPhone 14 Pro size, 3x)

| Moment | 1.0 (106) | 1.0 (107) |
| --- | --- | --- |
| Overdrive active, canvas work per frame | 35.3 ms (30 fps) | 15.9 ms (60 fps) |
| Overdrive ready | 17.4 ms | 15.0 ms |

Pixel comparison of the same Overdrive frame: the gold frame sits up to a third of a device pixel differently (snapped to whole pixels); the background light is very slightly softer. Nothing else differs.

## Stability soak

Bot played 400 moves at human pace (6 games, 25 Overdrives, scores 60k-82k): no errors, JS heap flat at 12-19 MB, all render caches bounded (baked 20, glow 5, radial 4), particle and effect lists return to zero after every move, longest JS handler 6.9 ms (drop). Picking up a piece during a clear and dropping it still works.
