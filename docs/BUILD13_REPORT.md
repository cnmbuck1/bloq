# Build 13: Responsiveness

Chris's TestFlight feedback (1.0 (105)): "Game is great, but still slow to respond, very laggy." No visual or rules changes.

## Causes found

| Cause | Effect on device |
| --- | --- |
| Input was refused while the last move's clear or Pulse chain animated (about 0.4 s for a line, up to 1 s for chains). | Grabbing the next piece right after a clear did nothing; the touch was simply dropped. |
| The dragged piece cast a live 22 px shadow blur on every layer of every crystal, every frame. | The single largest cost while dragging: frames 3-4x slower, so the piece trailed the finger. |
| While a piece grew from the tray to board size (and flew back), each frame built a new crystal sprite at a new size and cached it forever. | Hitch on pick-up and release; memory kept growing. |
| The full-screen background (gradient, light drifts, dust, tints) was redrawn from several full-screen layers every frame. iPhone canvas is drawn on the CPU. | Constant heavy load; play sat near 30 fps and touches queued behind slow frames. |
| A dozen live shadow blurs every frame: tray platforms, Overdrive-ready corners, lit energy cells, meter rings. Muted tray pieces used a canvas filter per draw. | More constant load (and heat, which throttles the phone further). |

## Fixes

- Pieces can be picked up and rotated while a clear or chain is still playing. Dropping or rotating settles the previous sequence at once (the move was already fully resolved). Tutorial keeps its pacing.
- Drag shadow rendered once per pick-up; dragged/returning pieces reuse the board-size sprite.
- Backdrop moved to its own canvas behind the game canvas, repainted ~20 times a second (it moves sub-pixel per frame). The board well stays on the game canvas, so additive effects over the board look the same.
- Static glows baked once into device-pixel-aligned images and faded with alpha; muted sprites cached.

## Measured (Chromium, iPhone 14 Pro size, 3x, software canvas)

| Moment | Before | After |
| --- | --- | --- |
| Idle with Overdrive ready, frame interval | 28 ms | 16.7 ms (60 fps) |
| Dragging, frame interval | 94 ms | 24-28 ms |
| Touch event wait while dragging | 266 ms | 65-70 ms |
| Line clear resolving, frame interval | 54 ms | 21 ms |

Pixel comparison of the same frame before/after: max channel difference 21/255 (Overdrive-ready corner glow rounding), otherwise identical.
