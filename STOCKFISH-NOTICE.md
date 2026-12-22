# Third-party engine notice

## Stockfish.js 19.0.2

Chess Arena loads the **Stockfish 19 lite single-threaded WebAssembly engine** from the official Stockfish.js GitHub release assets at runtime:

- Package: https://www.npmjs.com/package/stockfish
- Source: https://github.com/nmrugg/stockfish.js
- Engine project: https://github.com/official-stockfish/Stockfish
- License: GNU General Public License, version 3 (GPL-3.0): https://www.gnu.org/licenses/gpl-3.0.html

The lite single-threaded browser build is approximately 1.7 MB and does not require cross-origin isolation headers. The engine is not bundled into this repository; the browser downloads its JavaScript and WebAssembly files from the pinned Stockfish.js 19.0.2 release assets when chess engine functionality is first used.

Stockfish is a UCI engine. The arcade's worker bootstrap and UI integration are original code in this repository. Stockfish is a third-party project and is not affiliated with or endorsed by this arcade.

The game-review classifications and accuracy figure in this project are local educational estimates based on engine centipawn evaluations. They are not the proprietary Chess.com classification or accuracy algorithms.
