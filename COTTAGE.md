# Puzzeltijd • Cottage

Based on ArthurRid/Puzzel-app main 7c0f8e6. Merge the files at the repository root, preserving existing documentation and Git history. The upstream repository has not been changed.

## Preview

Serve dist-single over HTTPS at a stable address for iPad testing. Open in Safari, add to the Home Screen, and test from that icon. A downloaded HTML preview is best for looking around. Storage in a file viewer or temporary preview may disappear. The app does not upload photos or sync between devices.

The normal release workflow is npm ci followed by npm run build:single. The included dist-single was generated with node tools/preview.mjs under Node 24, which bundles the current application without fetching npm packages. That local build does not type-check or downlevel for older Safari. Use the normal workflow before publishing.

## Saves

- Starting a puzzle creates a separate attempt, including at 0%. The last unfinished attempt appears on Galerij. Tap its card or any Bezig tile to continue.
- The timer counts screen-visible play time across sessions, stopping at the final placement. The percentage counts locked pieces, including the special piece. Voltooid shows time and actual piece count. Tapping a completed picture opens the picker for another attempt.
- Beheer reveals deletion controls. Removing an attempt also removes its saved image. Deletion requires confirmation.
- IndexedDB database puzzeltijd v1 stores saves and images separately. The image is the working canvas, resized to at most 2048 pixels on its longest side. Active games retain the same grid, seed, special shape, groups, loose positions, locked pieces and tray order. Resume starts at fit zoom with filters off.
- Writes are serialized. If storage is unavailable or full, keep the board open and retry. Clearing website data or losing device storage may erase local saves. An abrupt shutdown can interrupt the last write. There is no artificial save limit, cloud backup, or service worker.

## Checks

The engine and session suite runs with Node 24 and @napi-rs/canvas. The browser suite uses Playwright with Chromium. In a development checkout install these test-only dependencies with npm install --no-save --package-lock=false @napi-rs/canvas playwright and install the browser with npx playwright install chromium.

    node tests/roundtrip.mjs
    npm run dev
    # In a second terminal, set BASE_URL to the development server URL.
    BASE_URL=http://localhost:5173 node tests/resume.cjs

The simulated tests cover interrupted drags, queued saves, storage failure, retry, orientation, group reconstruction, timing, completion, corrupted data and a 401-piece board. The browser suite is included for verification with native IndexedDB. Before release, also check a personal photo, portrait and landscape layouts, repeated app closes, and the Home Screen icon on a physical iPad.
