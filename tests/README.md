# Tests

| Folder | What it checks | Command |
|---|---|---|
| `unit/` | Geometry, validation, furniture, AI edit comparison and the Gemini client | `npm test` |
| `browser/` | The built app in Chrome, emulated Android Chrome, and Edge | `npm run test:browser` |
| `reference/` | Saved results of the original app (Git commit `7f080dd`) | used by `unit/reference.test.ts` |

**Gemini is always simulated.** Tests answer the requests themselves and use a dummy key. They prove how the app behaves, not how good or available the real AI is.

The browser tests use the Chrome and Edge already installed on the computer.

## Saved results and pictures of the original app

`reference/original-output.json` was made by running the original code with `node tests/reference/capture.mjs`.

The pictures in `browser/visual.spec.ts-snapshots/` show the original app, not the new code, so the visual test proves that the look was kept. They were taken on Windows, and the test is skipped on other systems. To take them again (Git Bash):

```bash
mkdir -p /tmp/naqsha-original
git archive 7f080dd app.js index.html style.css assets | tar -x -C /tmp/naqsha-original
npx vite preview --outDir /tmp/naqsha-original --port 4188 &
NAQSHA_URL=http://localhost:4188 npx playwright test visual --project=chrome --update-snapshots
```
