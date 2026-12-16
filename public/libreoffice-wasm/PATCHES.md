# Local changes to the LibreOffice engine

Based on `@matbee/libreoffice-converter` 2.6.0 (the WASM binary is unchanged in 2.7.2).
Re-apply both changes when these files are updated; `src/tests/libreoffice-engine-patches.test.ts` checks them.

1. `soffice.js`: `pthreadPoolSize` 4 -> 8. Converting a spreadsheet can need a 5th thread. A new
   worker cannot start while the engine thread is busy, so the conversion froze (3 runs out of 6
   on a loaded machine).
2. `browser.worker.global.js`: user settings layer made read-only (`user:!` -> `user:*` in
   `fundamentalrc`) before LibreOfficeKit starts. LibreOffice saves its settings from a background
   thread one second after start-up; when start-up took longer, both threads waited for each other
   (12 runs out of 12 frozen on a loaded machine, 0 out of 12 with the change).
