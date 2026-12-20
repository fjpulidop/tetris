# Changelog

Every pull request adds a line under **Unreleased** saying what changed for players.

## Unreleased

- Phone-friendly portrait play: the whole board, next piece and score fit without scrolling, with drag/tap/swipe gestures plus a thumb control bar (rotate, drop, hold, pause), steadier held left/right, and a raised block look with a landing column guide.
- New playable 3D Tetris at /tetris3d.html: a 5x5x12 well with perspective, 8 3D pieces that move, drop and rotate on 3 axes (arrows, Shift, Space, A/D W/S Z/X), full layers clear, and Q/E orbit the camera; the 2D game is unchanged.
- Press R during a game to restart it: a RESTART GAME? prompt freezes the game; S restarts from a fresh board, N (or nothing else) keeps your game exactly as it was.
- A progress bar under LEVEL in the HUD shows how many of the 10 lines you have cleared toward the next level; it empties on each level-up and is hidden in SPRINT.
- New synthwave look: animated horizon-grid background with a sun, neon magenta/cyan/violet menus, HUD, pause and game-over screens, retro type and a neon piece palette; gameplay is unchanged.
- The pause menu now shows your game stats: TIME played (mm:ss, pause time excluded), PIECES placed and PIECES PER MINUTE (PPM), refreshed every time you pause; they reset on RESTART.
- Lock a T piece with a rotation into a tight slot (3 of its 4 corners filled) for a T-SPIN bonus, and chain Tetrises or T-Spin line clears for a x1.5 Back-to-Back bonus; "T-SPIN" and "B2B" appear briefly beside the board.
- Clear lines with consecutive pieces to earn increasing combo bonuses and briefly see your streak beside the board.
- Draw the active piece above its landing preview when their cells overlap.
- New RECORDS table: your 5 best scores are saved in the browser and shown on the game-over screen and from the main menu; a top-5 score asks for 3 initials first.
- CI checks lint, tests and the build on every pull request.
- You can hold the falling piece with C or Shift; the held piece shows in the HUD above NEXT (once per piece).
- The HUD shows a PIECES list counting how many I, O, T, S, Z, J and L pieces have appeared in the current game.
- The game-over screen shows how many of each piece appeared and how many single, double, triple and quadruple line clears you made, next to total lines.
- New SPRINT mode in the main menu, below PLAY: clear 40 lines as fast as you can with a visible timer and x/40 progress; your best time is saved in the browser and shown in the menu.
