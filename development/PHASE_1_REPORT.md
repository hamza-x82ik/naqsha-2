# Phase 1 report: safe engineering foundation

Date: 16 December 2026. Branch: `phase-1-foundation`. Baseline: commit `7f080dd`.

**Status: accepted for now, with AI edit quality as an open issue (section 14).** The work is committed to the local `phase-1-foundation` branch only. Nothing has been pushed, merged or deployed.

**Update, 17 December 2026:** you completed a real AI generation, edit, review and revert. The fixes made after that test are called **Phase 1.5** and are described in section 13. Sections 1 to 12 describe the earlier commit `56ac76c`. **Section 14 lists the issues that are still open.**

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

## 13. Phase 1.5: manual testing findings and fixes, 17 December 2026

### What worked with the real AI

You generated a real layout, requested an edit, reviewed the changes, applied them and reverted. This confirms live generation and the review step. A second live generation, from a more detailed description, was answered by `gemini-flash-latest` in 147 seconds.

### Findings

| # | Finding | Result |
|---|---|---|
| 1 | The car blocked the entrance | **Reproduced and fixed** |
| 2 | Telling Gemini not to block the entrance did not help | **Explained.** Gemini never places the car |
| 3 | A small porch and lounge change altered other rooms | **Explained, not fixed.** Needs Phase 2 and the Copilot |
| 4 | A Gemini availability error | **Cause of the first error not established.** A second one was a server error at Google; the app now handles these better |

### 1. The car and the entrance

**Cause.** The placement rules kept the area in front of doors clear, but the car porch was deliberately exempt from the rule that keeps the gate clear. When a porch was wider than deep, the car was parked sideways behind the gate. In a test of 624 porches, 15 were completely closed off, for example 15 × 10 ft. In others a visitor had to squeeze through about 2 ft.

**Fix.**

- A car always faces the gate.
- A clear 3 ft walkway must lead from the gate to every house door on the porch, and to a lawn that leads to a house door. The gate posts are included.
- If no position works, the car is left out and a notice under the plan explains why. It is shown for the 2D and 3D views.

**A second cause was found while testing the fix.** The walkthrough could face a door that opens only inside the house, so walking forward led into a wall. It now faces the nearest door that can be reached from outside.

**Limits.** Your exact layout was not saved, so I reproduced the fault with test homes. Please try your own home again. In the sample, the car stays where it was, with about 1.7 ft between its end and the wall beside the front door. The visitor can walk in, but it is a narrow spot.

### 2. Instructions to Gemini about the car

Gemini receives only room names, types, sizes and doors. Furniture and vehicles are added by Naqsha afterwards, so no instruction about the car can have an effect. The edit panel now says so.

### 3. Unwanted changes

Each edit asks Gemini to return the **whole** house. The request says "keep unaffected rooms in place where possible", but nothing enforces it. Rooms also share walls and fill the plot, so a bigger porch forces some neighbours to move. From the description alone I cannot tell which of your changes were necessary.

The review step lists all changes, and you can refuse them, but only all together. Changing one thing safely needs permanent IDs (Phase 2) and the Copilot (Phase 5).

### 4. The Gemini error

| Evidence | What it shows |
|---|---|
| Error details from your session | Not available. The app shows them on the page but does not save them |
| Google's AI Studio status page, checked 17 December, all traffic and free tier | No incident listed since 30 October |
| Google Cloud incident list | No matching incident |
| The app's code | The motorcycle request is sent exactly like any other edit, so the app does not treat it differently |

The word "availability" fits several messages: server busy (HTTP 5xx), limit reached (429), or model not available for the key (404). **I cannot tell which one you had.** An empty status page does not rule out a short problem.

If it happens again, open **Technical details** in the Generate card before doing anything else and send me the text. It never contains your key. It now also shows the time and the action, and edit errors point to it.

### Second Gemini error, with evidence

A later generation failed with "Gemini is having a temporary problem". The app shows that text only when Google's server answers with an HTTP 5xx error, and only after the retry has failed too. So this was a server-side error, not a refused key, a reached limit or a format problem. The exact code and Google's reason were not captured. Google's status page showed no incident.

The app made this worse than necessary: it retried once after 2.5 seconds and never tried the backup model. Google recommends several retries with growing waits. Now the app:

- tries up to 4 times, waiting about 2, 4 and 8 seconds, and shows this while it happens;
- then tries the backup model `gemini-3.5-flash-lite` the same way. The model that answered is always shown, and the main model comes first again next time;
- shows the HTTP code in the message, and every attempt under Technical details.

This cannot help if Google's service stays unavailable for longer. It was tested with simulated errors only.

### Time limit

A detailed request then took more than 2 minutes and was stopped by the app's own limit. At your request, the limit is now 5 minutes per request. A later edit with five changes in one request passed even that limit.

Google's documentation says that a higher thinking level makes answers slower. Current Flash models use "medium" by default, and the app did not set a level for `gemini-flash-latest`. It now asks for "low", as it already did for models chosen by name. This is a likely improvement, not a proven one: it needs a live test, and plans may be less carefully arranged. The geometry checks and the repair request still apply.

### Review and revert

Confirmed with simulated replies: unrequested changes are listed, and reverting restores exactly the same exported layout. If Gemini is busy during a later edit, both the current design and the revert stay available.

### Tests after the fix

| Check | Result |
|---|---|
| Unit tests | **66 of 66 passed** (15 new) |
| Browser tests | **27 of 27 passed** (4 new, simulated AI) |
| Visual comparison with the original | Passed |

The first six car tests were run against the old placement, and five failed there. The sixth checks that the sample keeps its car. A seventh, walking straight in from the gate, was added after the fix.

### Changed results

- One of the eleven reference homes (`square-plot`, 16 × 14 ft porch) now parks its car facing the gate. The saved original results were not edited. The difference is listed by name in `tests/unit/reference.test.ts`.
- Wide porches less than about 13.3 ft deep no longer show a car.

**Decision for you:** please confirm that the new car position in `square-plot` is acceptable.

## 14. Known remaining issues

This list is current for the Phase 1.5 commit.

### Waiting for a live test

| Issue | What is needed |
|---|---|
| Gemini speed. One design took 147 seconds and one edit passed 5 minutes. The "low" thinking setting has not been tried live | Generate a home again and note the seconds |
| Plan quality with "low" thinking is unknown | Compare the new plans with the earlier ones |
| Retries and the backup model were tested with simulated errors only | Note what the app shows the next time Gemini is busy |
| The first Gemini error was never identified, and the exact code of the second was not captured | Send the Technical details if it happens again |
| The car fix was tested with similar homes, not with your exact layout | Use Walk Inside in a newly generated home |
| iPhone Safari, a real Android phone and the Vercel build are untested | A preview deployment, which needs your approval |

### Limits of the current design

| Issue | Planned |
|---|---|
| An AI edit redraws the whole house. Unrelated rooms can change, and the changes can only be accepted or refused together | Phases 2 and 5 |
| Designs are not saved. Reloading the page, generating again or loading the sample loses the current one | Phase 2 |
| An exported JSON file cannot be opened again, and Undo goes back one step only | Phase 2 |
| Each room has exactly one door, so a guest room cannot have an outside door and an inside door | Phase 2 |
| Furniture, cars and plants cannot be edited one by one. There is no motorcycle and no lawn seating | Phases 2 and 3 |
| Two rooms can have the same name | Phase 2 |
| Two partly overlapping doors become one wide opening. Doors that belong to a porch or lawn are drawn incompletely | Phase 3 |
| Every kitchen is drawn with walls, so an open kitchen is not possible | Not planned yet. Decide at the start of Phase 2 |
| A separate store in a back yard is not supported, because there is no back yard or outdoor path | Not planned yet. Decide at the start of Phase 2 |
| The API key is kept in the browser | Phase 4 |
| VR is not properly supported | Not planned yet |
| Google marks `responseSchema` as deprecated, but still accepts it | After the live tests |

### Narrow spots that remain

- In the sample there is about 1.7 ft between the car and the wall beside the front door.
- Porches less than about 13.3 ft deep never show a car. A notice explains this.

### AI edit quality

After the Phase 1.5 commit `196c44d`, you tested again with the real AI. New homes are generated, but **AI edits do not give good layouts, even when the request is split into small steps.**

- **Known cause:** every edit asks the AI to redraw the whole house, and nothing in the app protects the other rooms.
- **Possible cause, not tested:** the "low" thinking setting added in Phase 1.5 makes answers faster, but may make plans worse. Comparing "low" and "medium" on the same edit would show this.
- **Planned:** permanent IDs (Phase 2), exact edits by the app itself (Phase 3) and targeted proposals (Phase 5). Phase 4 moves the AI to a secure server and will not improve layouts by itself.

### Acceptance

On 17 December 2026 you said that the rest is fine for now, and that AI edits will be checked again in Phases 4 and 5. Phase 1 is therefore recorded as **accepted for now, with AI edit quality as an open issue**. Phone, iPhone and Vercel tests are still open. Phase 2 has not been approved.
