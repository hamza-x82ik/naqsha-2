# Phase 1 report: safe engineering foundation

Date: 16 December 2026. Branch: `phase-1-foundation`. Baseline: commit `7f080dd`.

**Status: engineering work complete, final acceptance pending.** Phase 1 is accepted only after the product owner has tested live Gemini generation and finished the manual checklist. The work is committed to the local `phase-1-foundation` branch only. Nothing has been pushed, merged or deployed.

**Still needed from you:** one real AI generation and one real AI edit with your own key (section 10). Every AI test so far was simulated.

## 1. Completed work

- `app.js` (3,963 lines) is split into 39 small files. The code was moved by a script that checked every line, and then compared with the original.
- Vite, TypeScript, Vitest and Playwright are installed and working with Windows protection fully on.
- The Phase 1 bugs from the audit are fixed (section 4).
- An AI edit now lists every added, removed and changed room. Nothing changes until you choose **Apply changes**.
- Gemini sits behind a small provider interface (`src/ai/provider.ts`), so other AI providers can be added later.
- Three.js is served with the app instead of from a CDN, and the built page has a Content-Security-Policy.
- `AGENTS.md`, `CLAUDE.md`, `README.md` and `tests/README.md` are written or updated.

## 2. Directory structure

```text
naqsha/
├── index.html, style.css
├── src/
│   ├── main.js, state.ts, config.ts, util.ts
│   ├── model/       shared types, built-in sample
│   ├── geometry/    walls, doors, gate, areas
│   ├── rules/       validation, before/after comparison
│   ├── furniture/   placement rules
│   ├── ai/          provider interface, Gemini client, prompts
│   ├── render2d/    2D plan
│   ├── render3d/    3D model, views, tour, walkthrough, VR
│   ├── ui/          form, settings, results, export, edit review
│   └── app/         generate, edit, undo, apply a design
├── tests/           unit/, browser/, reference/ (results of the original app)
├── development/     CODEBASE_AUDIT.md, PHASE_1_REPORT.md
├── AGENTS.md, CLAUDE.md, README.md
└── package.json, package-lock.json, vite.config.js, vercel.json,
    tsconfig.json, tsconfig.js.json, playwright.config.ts
```

The geometry, rules, furniture and AI code is TypeScript (17 files). The drawing and interface code (22 files) is still JavaScript, but is checked automatically for mistakes.

`app.js` is removed from the working folder. It stays in Git: `git show 7f080dd:app.js`.

## 3. Dependencies

| Package | Version | Purpose | Shipped to users |
|---|---|---|---|
| three | 0.160.0 | 3D (same version as before) | Yes |
| vite | 7.3.8 | Local server and production build | No |
| typescript | 7.0.2 | Finds type mistakes | No |
| vitest | 5.1.2 | Unit tests | No |
| @playwright/test | 1.66.0 | Browser tests, using your installed Chrome and Edge | No |
| @rollup/wasm-node | 4.71.1 | Official WebAssembly version of Rollup, which Vite uses to build | No |

`npm audit` found 0 known vulnerabilities.

### Why Vite 7 and the WebAssembly package

Windows Smart App Control blocks program files that are unsigned and not widely known. It blocked the native files of Rolldown (used by Vite 8) and Rollup (used by Vite 7). Windows Defender reported no threat.

| Attempt | Result |
|---|---|
| Vite 8, native Rolldown | Blocked |
| Vite 8, Rolldown's WebAssembly package | Started, but could not read files on this PC. Removed |
| **Vite 7, Rollup's WebAssembly package** | **Works. This is the final setup** |

- The replacement is one `overrides` entry in `package.json`, npm's standard way to do this.
- The package's fingerprint matches the npm registry, and its signed build record points to Rollup's official repository.
- Smart App Control and real-time protection stayed on. After the final setup was installed, no file was blocked. Smart App Control does not check WebAssembly code the way it checks Windows program files.
- Option B was not needed.
- **Later:** Vite 8 can be used once Rolldown's files are accepted by Windows or its WebAssembly version works here.

### Vercel

A clean copy of the project was installed with `npm ci` and built here, with the same output. The lock file includes the Linux versions of the tools. `vercel.json` sets the build. **The build has not been run on Vercel or Linux**, because that needs a push.

## 4. Bugs

### Fixed

| ID | Problem | Now |
|---|---|---|
| B1 | AI edits could silently delete or change rooms | Every change is listed and needs your approval |
| B2 | Outdated Gemini settings | Fallback is `gemini-3.5-flash-lite`; `temperature` and `thinkingBudget` are no longer sent |
| B3 | The gate or boundary wall could block the front door | The gate follows the entrance, and every street door has an opening |
| B4 | Empty or wrong values became 0 or 1 | They are rejected. Numbers written as text are converted, with a warning |
| B5 | Pressing Tour twice broke the wall mode and timer | The old tour ends first |
| B6 | Corridors beside a lawn had no wall | Corridors are enclosed |
| B7 | Joined corridors were reported as unreachable | They are linked |
| B8 | Rounding split one shared wall into two | Room edges are aligned |
| B10 | AI edits with overlaps got no repair request | They get one, like new designs |
| B11 | VR looked supported | Labelled as not properly supported |
| B14 | No message when the graphics card stopped the 3D view | A message appears, and goes away on recovery |
| B16 | Keyboard focus left the settings window; the plan needed a mouse | Focus stays inside; arrow keys select rooms |
| B17 | Edited designs were labelled "AI-generated" in the PNG | Labelled "AI-edited" |
| New | Text on the active view tab vanished under the mouse | Readable |

**Proof.** Tests for B3, B4, B6, B7 and B8 were run before the fix and failed (15 tests). Tests for B5, B14 and B16 fail on the original app. The tests for B1, B2, B10, B11 and B17 were written with the fix and were not run on the old code. The tab fix has no test of its own.

### Remaining

| Item | Planned |
|---|---|
| B9: generating or loading the sample discards the current design; reloading loses it | Phase 2 |
| B15: duplicate room names | Phase 2 |
| B12: two partly overlapping doors become one wide opening | Phase 3 |
| B13: doors that belong to a porch or lawn are drawn incompletely | Phase 3 |
| `responseSchema` is marked deprecated by Google, but still accepted. Changing it needs a live test | After your key test |
| The API key is still held in the browser | Phase 4 |
| Not tested: iPhone Safari, a real Android phone, a VR headset | Manual checks |

## 5. Automated test results

Final run of `npm run check` on 16 December 2026, Windows 11:

| Check | Result |
|---|---|
| Type check | Passed |
| Unit tests | **51 of 51 passed** |
| Production build | Passed |
| Browser tests (Chrome, emulated Android Chrome, Edge) | **23 of 23 passed** |

- The sample and ten other homes give the same validation, areas, gate, walls and furniture as the original code.
- One test checks 3,000 random homes. I broke the code on purpose in three ways, and it failed each time as it should.
- 15 pictures and exports were compared with the original: 14 were identical. The settings window differed by at most 2 of 255 colour levels, which the eye cannot see.

### Simulated and real AI

- **Simulated:** every automated AI test. Replies were invented by the tests, with a dummy key. They prove how the app reacts.
- **Real: none.** No request reached Google. The model names and settings come from Google's documentation, read on 16 December 2026, and have not been confirmed with a live request.

## 6. Features preserved

Plot presets and sizes, text input with examples, AI generation with cancel and timer, the sample, 2D plan, furniture, 3D home with all wall modes, themes and quality levels, room selection, guided tour, walkthrough, AI editing with Undo, cost estimate, PNG and JSON export, fullscreen, and key settings. The mouse-pointer lock in the walkthrough was imitated in the tests, so please try it by hand.

## 7. Changed behaviour

- AI edits need one more click, to review and apply.
- An edit that makes rooms overlap can use a second Gemini request.
- Some homes look different because of B3, B6 and B8: a moved gate, extra openings in the boundary wall, or new corridor walls. The sample does not change.
- A front lawn with no opening to the street now gets a warning.
- In a home whose door opens straight onto the street, the walkthrough starts outside that door.
- Live Server no longer works. Use `npm run dev`.
- **Vercel:** merging into `main` will change the live site from plain files to the built version. Please test a preview first. Other files in the repository, such as the README and pitch deck, will no longer be reachable on the live site's address.

## 8. Run locally

In the VS Code terminal, inside the project folder:

```powershell
npm ci
```

```powershell
npm run dev
```

Open <http://localhost:5173>. Press `Ctrl+C` to stop. `npm ci` is needed only the first time, or when the dependencies change.

To try the production version, open <http://localhost:4173> after:

```powershell
npm run build
```

```powershell
npm run preview
```

## 9. Run the tests

| Purpose | Command |
|---|---|
| Everything | `npm run check` |
| Unit tests | `npm test` |
| Build and browser tests | `npm run test:browser` |
| Types only | `npm run typecheck` |

Stop `npm run preview` before running the browser tests, because both use port 4173.

## 10. Manual checklist

**Windows Chrome**

- [ ] The sample looks the same as before in 2D and 3D.
- [ ] Full, Dollhouse and Floor, the three themes, furniture and labels all work.
- [ ] Tour: Next, Previous, Auto-play and End.
- [ ] Walk Inside: mouse, WASD, `R` and `Esc`.
- [ ] PNG and JSON downloads open correctly.

**Real AI, with your own key entered in Settings (never in a file or chat)**

- [ ] Generate a home in English and one in Roman Urdu. Write down the model name shown above the plan.
- [ ] Edit it, for example "Make the kitchen bigger". Check that the review list matches what changed.
- [ ] Choose **Keep current design** once and check that nothing changed.
- [ ] Choose **Apply changes**, then **Undo**.

**Other devices** (needs a preview deployment, which you must approve)

- [ ] Android Chrome: no sideways scrolling, 3D is smooth enough, the review window fits.
- [ ] Edge, and iPhone Safari if available.

## 11. Next steps for Phase 2

1. Review this report and finish the checklist.
2. Decide about pushing the branch and testing a Vercel preview.
3. Phase 2, document model and history: permanent room IDs, undo and redo, saving in the browser, named versions, and JSON import. This fixes B9 and B15 and is the base for the manual editor.

No extra dependency is needed to start Phase 2.

## 12. Commit message

```text
Phase 1: modular code, tests and safer AI edits

- Split app.js into modules; move core logic to TypeScript
- Add Vite 7 (Rollup WebAssembly build), Vitest and Playwright
- Ask for review before applying AI edits
- Update Gemini fallback model and request settings
- Fix gate, corridor, shared-wall, validation, tour and dialog bugs
- Serve Three.js with the app and add a Content-Security-Policy
- Add AGENTS.md, CLAUDE.md and the Phase 1 report
```
