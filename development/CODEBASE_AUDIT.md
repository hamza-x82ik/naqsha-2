# Naqsha: Phase 0 codebase audit

| | |
|---|---|
| Date | 16 December 2026 |
| Audited version | commit `7f080dd` (`main`) |
| Scope | `index.html`, `app.js` (3,963 lines), `style.css`, `README.md`, `assets/submission.md` |
| Application code changed | None |
| Status | Draft for product-owner review |

**How to read the evidence labels**

- **[V] Verified:** I ran it and saw this result.
- **[R] Read:** follows from the code, but I did not run it.
- **[N] Not tested:** nobody should assume it works.

---

## 1. Summary

**The base is worth keeping.** One validated layout drives the 2D plan, the 3D model, the schedule, the costs and the exports. The geometry, furniture and rendering code passed almost every test, is fast, and does not leak memory.

**It cannot support targeted editing yet.** Four things block it:

1. **Rooms have no identity.** They are known only by list position and a name that may be duplicated.
2. **AI editing replaces the whole house.** In a simulated test the AI was asked for a bigger kitchen. It returned a design with three rooms missing and a *smaller* kitchen, and the app reported "Edit applied and validated".
3. **Doors are a property of a room, one each, and windows do not exist.**
4. **There is one undo step, no redo, and no saving.** Reloading the page loses the design.

**Recommendation:** evolve the code, do not rewrite it. Split `app.js` into modules, add tests, then introduce a versioned document model with IDs and a single command system. Manual editing and the Copilot should both use those same commands.

**Most urgent item:** the fallback model, `gemini-2.5-flash`, is deprecated, and Google's documentation says requests to it are redirected from 1 December 2026. See B2.

---

## 2. What was tested

Tests ran in headless Chrome on Windows with an Intel UHD integrated GPU. They used copies of the app outside the repository: one identical copy, and one with a single added line exposing internal functions.

**Gemini was simulated.** A dummy key was used and no request was sent to Google. The tests show how the app handles replies. They say nothing about the quality of real AI layouts.

| Area | Result |
|---|---|
| Page load, sample, statistics | [V] Pass, no console errors |
| Room selection in 2D and 3D | [V] Pass |
| Wall modes, themes, quality levels | [V] Pass |
| Validation: overlaps, trimming, limits, bad shapes | [V] Pass, except B4 |
| Furniture rules: 400 random layouts, 15,964 items | [V] 0 violations (inside the room, clear of doorways, no collisions) |
| Generate, one repair, rate limit, model fallback, cancel, bad replies | [V] Pass (simulated) |
| Key in header only, masked in errors, absent from export | [V] Pass |
| HTML in AI text stays inert | [V] Pass |
| PNG and JSON export | [V] Files created with the expected content |
| Page width at 360, 412, 768 and 1280 px | [V] No horizontal overflow |
| 3D library (CDN) blocked | [V] 2D still works and a message appears |
| Walkthrough movement and collision | [V] Pass, with the browser's pointer-lock event simulated |
| Every room reachable on foot in the sample | [V] 10 of 10 |
| Memory over 150 3D rebuilds | [V] Stable (7.2 to 7.3 MB) |

**Not tested [N]:** a live Gemini call, layout quality, Urdu input against a real model, a VR headset, physical phones, Safari, Firefox, Edge, real pointer lock (headless Chrome refuses it), screen readers, and the deployed site.

---

## 3. Findings for the 20 audit areas

| # | Area | Current state | Decision |
|---|---|---|---|
| 1 | Architecture | Static site, no build step. One-way flow from layout to views | Preserve the flow |
| 2 | Source organization | One 3,963-line file in 23 commented sections, sharing globals | Split into modules |
| 3 | Layout JSON | `plot`, `rooms[]`, `notes`. No version number | Extend to v2 |
| 4 | Room identification | Array index and name. Unknown fields such as `id` are stripped (L1202) | **New** |
| 5 | State management | Mutable `state` and `three` objects, written directly from many functions | Refactor |
| 6 | Gemini integration | Robust request lifecycle, tied to one provider and to layout JSON | Refactor into an adapter |
| 7 | AI editing | Sends the full layout and replaces it with the full reply (L3703) | **Replace** |
| 8 | Geometry validation | Good rules. Issues are plain sentences, not codes | Preserve rules, refactor output |
| 9 | 2D renderer | Canvas, shared by screen and PNG export. Click only, no dragging | Preserve, add an editing overlay |
| 10 | 3D renderer | Full rebuild on each change. Fast and leak-free | Preserve |
| 11 | Furniture | Deterministic and rule-based. Not editable | Preserve |
| 12 | Doors and walls | Walls derived from rooms and merged. Doors cut from them. No windows | Preserve walls, **new** openings |
| 13 | Walkthrough | Works on desktop. Disabled on touch devices | Preserve |
| 14 | VR | Button only. Scale is wrong by reading (B11) | Label unsupported or fix |
| 15 | Export | PNG and JSON. No import | Preserve, add import |
| 16 | Mobile | Layout fits. Controls are small and the plan is far down the page | Refactor UI |
| 17 | Performance and memory | Good on tested hardware | Preserve, reduce idle work |
| 18 | API key security | Careful for a prototype, unsuitable for a commercial product | **New** backend |
| 19 | Bugs and debt | See sections 6 and 7 | Fix in Phase 1 |
| 20 | Fit for targeted editing | Not suitable yet | Phases 2 and 3 |

### Implemented features

- Plot presets and custom sizes from 10 to 150 ft.
- Free-text requirements, with English, Urdu and Roman Urdu examples.
- Gemini generation with timeout, cancel, model fallback and one overlap repair.
- Whole-layout AI editing with one undo.
- Furnished 2D plan and 3D model, guided tour and desktop walkthrough.
- Room schedule, areas, validation messages and a rough cost from the user's own rate.
- PNG and JSON export.

Not present: manual editing, windows, stairs, multiple storeys, redo, saved projects, import, conversation, memory, accounts, or a second AI provider.

---

## 4. Current architecture

```mermaid
flowchart TD
    U[User text and plot size] --> P[Prompt builder]
    P --> G[Gemini REST call from the browser]
    G --> X[extractLayoutJson]
    X --> V[validateLayout]
    S[Built-in sample] --> V
    V --> A[applyLayout]
    A --> ST[(state.layout)]
    ST --> W[buildWallSegments]
    ST --> F[computeFurnitureLayout]
    W --> D2[2D canvas]
    F --> D2
    W --> D3[Three.js model]
    F --> D3
    ST --> T[Schedule, areas, cost]
    ST --> E[PNG and JSON export]
    ED[Edit text] --> P
    ST -. full layout resent .-> P
```

**Strengths to protect**

- Every layout passes through `validateLayout` before use.
- 2D and 3D share the same wall and furniture calculations, so they cannot disagree about them.
- The 2D plan does not depend on Three.js.
- User and AI text is written with `textContent`. There is no `innerHTML` or `eval`.

---

## 5. Data structures

### 5.1 Today

```json
{
  "plot": { "width_ft": 25, "length_ft": 45 },
  "rooms": [
    { "name": "Kitchen", "type": "kitchen", "x_ft": 15, "y_ft": 15,
      "width_ft": 10, "length_ft": 9, "door": { "wall": "W", "offset_ft": 3 } }
  ],
  "notes": "..."
}
```

Origin is the front-left plot corner. `y` grows away from the street. Walls and furniture are derived and never stored.

| In-memory object | Purpose | Problem for editing |
|---|---|---|
| `state.layout` | Current design | Replaced whole on each change |
| `state.selectedRoom` | Selected room | A list index, reset on each change |
| `state.previous` | Undo | One snapshot |
| `state.validation` | Issues | Text only, so software cannot act on them |
| `three` | Scene, colliders, walk and tour state | Mixes rendering with interaction state |

### 5.2 Proposed v2 (for review, not implemented)

```json
{
  "schemaVersion": 2,
  "id": "prj_...",
  "revision": 14,
  "plot": { "width_ft": 25, "length_ft": 45 },
  "rooms": [
    { "id": "rm_k1", "name": "Kitchen", "type": "kitchen",
      "x_ft": 15, "y_ft": 15, "width_ft": 10, "length_ft": 9, "locked": false }
  ],
  "openings": [
    { "id": "op_d1", "kind": "door", "roomId": "rm_k1", "wall": "W",
      "offset_ft": 3, "width_ft": 3, "height_ft": 7, "sill_ft": 0 },
    { "id": "op_w1", "kind": "window", "roomId": "rm_k1", "wall": "E",
      "offset_ft": 3, "width_ft": 4, "height_ft": 4, "sill_ft": 3 }
  ],
  "notes": "..."
}
```

- **IDs never change and are never reused.** Names are labels only.
- **Openings are separate objects attached to a room edge.** Walls stay derived, so there is no second geometry to keep in step.
- **Old files keep working.** A v1-to-v2 converter assigns IDs and turns each `door` into an opening.

---

## 6. Confirmed bugs

Severity reflects product impact, not difficulty. Line numbers refer to `app.js` unless stated.

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| B1 | **Critical** | AI edits can delete or change unrelated rooms while the app reports success. Nothing compares before and after (L3723-3735) | [V] simulated |
| B2 | **High** | The fallback `gemini-2.5-flash` (L31) is deprecated. Google documents a redirect to `gemini-3.5-flash-lite`. The app also sends `temperature` (L712), which newer models ignore and future ones will reject, and `thinkingBudget` (L705), replaced by `thinkingLevel` | Google docs. Live behaviour [N] |
| B3 | **High** | Without a car porch, the gate sits mid-plot and the boundary wall blocks a front door placed elsewhere. Validation reports no problem (L1415, L3141) | [V] |
| B4 | Medium | `null`, `""`, `true` and `[]` are accepted as coordinates and become 0 or 1 without a warning (L1187) | [V] |
| B5 | Medium | Pressing Tour twice restores the wrong wall mode. Pressing it during auto-play leaves a timer that keeps advancing later tours (L3615) | [V] |
| B6 | Medium | A corridor beside a lawn or porch gets no wall, leaving the house open, with no warning (L2941) | [V] |
| B7 | Medium | Two joined corridors have no wall between them but are reported as possibly unreachable (L1116) | [V] |
| B8 | Medium | Rounding can split one shared wall into two, 0.01 ft apart. Reproduced with rooms of 10/3 ft (L1202, L2928) | [V] |
| B9 | Medium | Generate and Load Sample discard the current design with no undo or warning. Reload loses it, and exported JSON cannot be re-imported (L956, L1383) | [V] |
| B10 | Medium | An AI edit that creates overlaps is applied without the repair step that generation uses (L3725) | [V] |
| B11 | High for VR only | The model uses 1 unit = 1 ft, while WebXR uses metres, so rooms would appear about 3.3 times too large. There is also no VR start position or movement | [R] |
| B12 | Low | Two doors that partly overlap on a shared wall merge into one wide opening, for example 5 ft (L2958) | [V] |
| B13 | Low | A door belonging to a porch or lawn cuts the house wall but gets no frame, 2D symbol or furniture clearance (L2947, L2040, L3051, L1728) | Opening [V], rest [R] |
| B14 | Low | No message when the graphics context is lost. Rendering did resume after it was restored | [V] |
| B15 | Low | Duplicate room names are accepted silently. This becomes serious once users refer to rooms by name in chat | [V] |
| B16 | Low | Accessibility: keyboard focus leaves the open settings dialog, and the plan canvas cannot be focused | [V] |
| B17 | Low | The PNG export labels AI-edited designs "AI-generated" (L1959) | [R] |

### How to reproduce the main ones

- **B1:** make the edit reply return a valid layout with rooms removed. The success message still appears.
- **B3:** validate a 25 × 45 plot with one lounge at `y = 0` and a north door at offset 1. The gate is at 10.5 to 14.5 ft and the door at 1 to 4 ft.
- **B4:** validate a room with `x_ft: null`.
- **B5:** choose Full walls, press Tour twice, then End. The walls change to Dollhouse.
- **B6:** place a corridor at `x 0-5` and a lawn at `x 5-20`, both with `y 0-20`.

---

## 7. Technical debt

1. **One file, shared globals.** A change to one section can affect any other.
2. **No automated tests, package file, linter or CI.**
3. **`applyLayout` does too much.** It redraws everything, clears the selection and resets the 3D camera. Users would lose their place after every edit. [R]
4. **Generation, editing and repair share one system prompt** that always demands a full layout.
5. **Messages are fixed English strings inside the logic.** This blocks an Urdu interface and makes issues hard to act on.
6. **Hackathon text remains** in `index.html` (L365, L370), the README and `assets/submission.md`.
7. **No `LICENSE` file** in a public repository. Ownership and terms should be decided before commercial work.
8. **A 3.4 MB pitch deck** is tracked beside the source.

---

## 8. Security and privacy

| Concern | Level | Detail and recommendation |
|---|---|---|
| API key in the browser | **High for commercial use** | "Remember" stores it as plain text in `localStorage`, readable by any script on the page. Move AI calls behind a backend |
| No Content-Security-Policy | Medium | Add a policy limiting scripts and network destinations |
| Third-party script without integrity check | Medium | Three.js loads from jsDelivr at a fixed version, with no hash. A compromised file could read the key. Bundle it with the app |
| No rate limits, quotas or abuse control | High once a backend exists | Needed before any shared key is used |
| Prompt injection | Medium, rising with the Copilot | Validation limits the damage today. The Copilot must only be able to call allowed commands |
| Conversation privacy | **High for the Copilot** | Users may reveal health, family or money worries. Consent, retention and deletion rules are needed before storing chats |
| Provider data terms | Needs a decision | Check how each AI provider may use submitted text on the chosen plan |

**Good practice already present [V]:** the key is sent only in a request header, never in the URL, and is masked in error text. It stays in memory unless the user opts in. A pattern search of all Git history found no Google, OpenAI or GitHub keys.

---

## 9. Performance

Median times, 1005 × 592 view, Intel UHD graphics. **[V]**

| Measurement | Sample (10 rooms) | Stress test (40 rooms, 100 × 150 ft) |
|---|---|---|
| Validate | 0.1 ms | 0.1 ms |
| Furniture | 0.2 ms | 0.6 ms |
| Draw 2D plan | 1.3 ms | 2.5 ms |
| Rebuild 3D (CPU) | 2.3 ms | 6.7 ms |
| Render one 3D frame | 4.8 ms | 7.9 ms |
| Draw calls per frame | 318 | 1,623 |

**What this means**

- The 2D plan can be redrawn live while dragging.
- A full 3D rebuild after each completed edit is affordable, so complex partial 3D updates are **not** needed at first.
- Draw calls are the main risk on phones. Merging or instancing furniture parts is the first optimization to try.
- The 3D view redraws about 60 times a second even when nothing moves. Rendering only on change would save battery.
- Three.js costs about 200 KB compressed and is fetched for everyone, including people who only use 2D. The minified build is about 135 KB.

**Mobile [V]:** the plan starts about 1,100 px down the page at 360 px wide, and 29 of 35 visible controls are under 44 px tall. Physical phones were not tested.

---

## 10. Recommended editing architecture

```mermaid
flowchart LR
    M[Mouse, touch, forms] --> C[Commands]
    AI[Copilot] --> C
    C --> K[Apply to a draft copy]
    K --> R[Geometry rules]
    R -->|blocking issue| N[Explain and offer options]
    R -->|acceptable| H[(Document and history)]
    H --> V1[2D]
    H --> V2[3D]
    H --> V3[Schedule and cost]
    H --> SV[Save]
```

**Commands.** Each is a pure function that takes a document and returns a new document plus issues:

`addRoom`, `deleteRoom`, `moveRoom`, `resizeRoom`, `moveSharedWall`, `renameRoom`, `setRoomType`, `addOpening`, `updateOpening`, `deleteOpening`, `setLocked`, `batch`

**The most important design decision: neighbours.** The sample fills 100% of its plot, so enlarging any room must take space from another. Editing a rectangle alone will nearly always cause an overlap. The editor needs an explicit policy:

| Policy | Behaviour | Use |
|---|---|---|
| Shared wall (recommended default) | Moving a wall grows one side and shrinks the other | Resizing |
| Strict | Refuse a change that overlaps | Moving rooms |
| Free | Allow it, but mark the overlap | Advanced drafts |

**History.** Keep whole-document snapshots. Layouts are only a few kilobytes, so this is simpler and safer than reversing individual operations. One drag, or one accepted Copilot proposal, is one undo step.

**2D interaction.** Keep the canvas for drawing and PNG export. Add an SVG layer above it for handles, snapping guides and keyboard focus.

**3D.** Rebuild when an edit is completed, and keep the camera and selection. Editing inside the 3D view can come later.

**Validation.** Return structured issues, for example `{ code: "ROOM_OVERLAP", severity, roomIds, data }`. The interface translates them, and the Copilot can reason about them.

---

## 11. Recommended Copilot architecture

```mermaid
sequenceDiagram
    participant U as User
    participant O as Orchestrator
    participant L as AI provider
    participant E as Command engine
    U->>O: Natural message
    O->>L: Message, compact plan with IDs, issues, preferences, recent turns
    L-->>O: Reply, question, or proposed commands
    O->>E: Test commands on a draft
    E-->>O: Result, issues, exact difference
    O-->>U: Reply and preview
    U->>O: Accept, adjust or reject
    O->>E: Commit as one undo step
```

**Principles**

1. **Talking is not editing.** Most messages deserve a reply or a question. A change is proposed only when it helps.
2. **The AI never returns a full house.** It returns commands that name room IDs. The app rejects unknown IDs, locked rooms and out-of-date revisions.
3. **The app, not the AI, states what changed.** The difference is computed from the document.
4. **Nothing is applied without a preview**, at least in the first versions.
5. **Limits stay clear.** No structural, legal or safety approval is implied.

**Example.** *"I'm worried my mother can't walk far at night."* Today this is sent as an edit request, the full layout is replaced, and no conversation is kept [V]. The Copilot should acknowledge the worry, notice which bedroom is closest to a bathroom, ask which room is hers, and offer one or two small changes to preview.

**Memory, in three separate layers**

| Layer | Content | Rule |
|---|---|---|
| Recent turns | Last messages | Sent as is |
| Summary | Older conversation | Compressed, belongs to one project |
| Preferences | "Privacy matters", "mother uses Bedroom 1" | Visible, editable and deletable by the user |

**Multiple providers.** Define one internal interface (`sendTurn`, tool calls, errors, usage), with Gemini as the first adapter. Prompts, tools and memory stay provider-neutral. Adding a second provider before the first works well is not recommended.

**Quality needs its own tests.** Build a reviewed set of conversations in English, Urdu and Roman Urdu covering vague wishes, worries, contradictions and refusals. Run it whenever the prompt or model changes.

---

## 12. Technology stack

**Preserve the core and migrate gradually.**

| Part | Recommendation | Reason |
|---|---|---|
| Geometry, furniture and rendering code | Keep | Tested and fast |
| Three.js | Keep 0.160 for now | Upgrade separately, with visual checks |
| Single `app.js` | Split into ES modules | Needed for testing and safe change |
| Build tool | Add Vite *(approval needed)* | Bundles Three.js, removes the CDN dependency |
| Language | Move to TypeScript file by file *(approval needed)* | The document and command types matter most |
| Tests | Vitest and Playwright *(approval needed)* | See section 17 |
| UI framework | Not now | Decide before the Copilot interface, when real needs are known |
| Backend | Required before public Copilot use | Choose hosting, database and sign-in together in Phase 4 |

A full rewrite is **not** recommended. It would risk working behaviour without solving the four blockers faster.

---

## 13. Proposed organization

```text
naqsha/
├── index.html
├── src/
│   ├── main            start-up and wiring only
│   ├── model/          document types, v1 to v2 conversion, IDs
│   ├── geometry/       walls, openings, areas, snapping
│   ├── rules/          parsing untrusted input, issue codes
│   ├── commands/       edit commands, history
│   ├── furniture/      placement rules
│   ├── render2d/       canvas plan, editing overlay, PNG
│   ├── render3d/       scene, materials, factories, walk, tour
│   ├── ai/             provider interface, Gemini adapter, prompts, tools
│   ├── copilot/        conversation, memory, proposals
│   ├── storage/        project store, import and export
│   └── ui/             panels, dialogs, text in English and Urdu
├── server/             added in Phase 4
├── tests/              unit, browser, fixtures, conversation set
└── development/        planning documents
```

**Rule:** `model`, `geometry`, `rules`, `commands` and `furniture` must not touch the page, Three.js or the network. That keeps them easy to test and reusable on a server.

| Existing section of `app.js` | Destination | Work |
|---|---|---|
| 9, 10 Validation and areas | `rules`, `geometry` | Move, then return issue codes |
| 11 Furniture | `furniture` | Move mostly unchanged |
| 12 2D renderer | `render2d` | Move, pass data in instead of reading globals |
| 13 to 19 3D, walk, tour | `render3d` | Move and separate view state |
| 7, 8 Prompt and Gemini | `ai` | Split transport from layout handling |
| 21 AI editing | `copilot` | Replace |
| 22 Export | `storage`, `render2d` | Move, add import |
| 2, 4, 5, 6, 23 State and interface | `ui`, `commands` | Refactor |

---

## 14. Feature dependencies

```mermaid
flowchart TD
    T[Modules and tests] --> D[Document v2 with IDs]
    D --> C[Commands and geometry policy]
    C --> H[Undo and redo]
    C --> ME[Manual room editing]
    D --> O[Openings model]
    O --> DW[Door and window editing]
    C --> DW
    D --> S[Saved projects and versions]
    C --> CP[Copilot]
    H --> CP
    B[Backend AI proxy] --> CP
    P[Provider interface] --> CP
    S --> MEM[Conversation and preference memory]
    CP --> MEM
    B --> AC[Accounts and cloud sync]
    S --> AC
    AC --> COM[Commercial launch]
    MEM --> COM
```

The document model and commands come first because every other feature depends on them. Building the Copilot before them would recreate B1.

---

## 15. Phased plan and acceptance criteria

> The current plan, with requirements added after this audit, is in [ROADMAP.md](ROADMAP.md).

Complexity is relative: **S** small, **M** medium, **L** large, **XL** very large. No calendar dates are given, because they depend on team size and decisions still open.

### Phase 1: Safe foundation (M, high confidence)

Split the file, add tooling and tests, replace the deprecated model settings, and fix B2 to B8, B10, B14, B16 and B17. VR is labelled unsupported (B11).

B1 gets an interim safeguard here, because its full fix is the Copilot in Phase 5: after an AI edit, the app compares the two layouts, lists every room added, removed or changed, and asks before applying it.

- [ ] The sample gives the same rooms, areas, walls and furniture as the audited version.
- [ ] Each fixed bug has a test that failed before the fix.
- [ ] An AI edit that removes or changes rooms cannot be applied without the user seeing those rooms listed.
- [ ] Unit and browser tests run with one command and pass.
- [ ] Three.js is served with the app, and a Content-Security-Policy is active.
- [ ] One real generation is checked by the product owner with their own key, and the model used is recorded.
- [ ] No visible feature is lost.

### Phase 2: Document model and history (L, high confidence)

Document v2, IDs, commands, undo and redo, local autosave, named versions and JSON import. Resolves B9 and B15.

- [ ] Any exported v1 file opens as v2 with no change in geometry.
- [ ] Room and opening IDs survive edits, saving and reloading.
- [ ] 1,000 random command sequences can be fully undone and redone to identical documents.
- [ ] Reloading the page restores the current project.
- [ ] Loading a sample or generating never destroys unsaved work.
- [ ] Selection and camera remain after an edit.

### Phase 3: Manual editor (XL, medium confidence)

Select, move, resize, add and delete rooms. Edit doors and windows. Show windows in 2D, 3D and the export. Resolves B12 and B13.

- [ ] Every action works with mouse and touch, and has a keyboard or form alternative.
- [ ] 2D, 3D, schedule, areas and cost agree after every edit.
- [ ] Resizing follows the chosen neighbour policy and previews affected rooms.
- [ ] An edit changes only the rooms shown in its preview.
- [ ] Openings stay on their wall or are clearly flagged after a resize.
- [ ] Dragging stays smooth on an agreed low-cost Android phone.
- [ ] Five non-technical people complete a set of basic edits without help.

### Phase 4: Secure AI service (L, medium confidence)

Backend proxy, provider interface, limits and cost tracking.

- [ ] No provider key reaches the browser in the hosted product.
- [ ] Requests are authenticated or limited, and size-checked.
- [ ] A spending limit stops usage before the agreed budget is passed.
- [ ] Logs contain no keys and no conversation text by default.
- [ ] A mock provider can replace Gemini without changes outside `ai/`.

### Phase 5: Naqsha Copilot (XL, lower confidence)

Conversation, proposals, previews and project memory.

- [ ] Unrelated rooms are identical before and after every accepted proposal, checked automatically.
- [ ] Each accepted proposal is one undo step.
- [ ] Unknown, locked or outdated room references are refused safely.
- [ ] Worries and opinions receive a relevant reply without forcing an edit.
- [ ] The reviewed conversation set passes an agreed score in all three language styles, judged by people.
- [ ] Users can see, correct and delete everything remembered.

### Phase 6: Accounts and cloud projects (L, medium confidence)

- [ ] One user cannot open another user's project, proven by tests.
- [ ] Two devices editing one project never lose work silently.
- [ ] Users can export and permanently delete their data.
- [ ] A backup has been restored successfully.

### Phase 7: Commercial readiness (L, lower confidence)

- [ ] Independent security review has no open high-severity findings.
- [ ] Terms, privacy notice and professional disclaimers are legally reviewed.
- [ ] Error monitoring, support process and rollback are tested.
- [ ] Accessibility is reviewed against WCAG 2.2 AA.

Performance work, an Urdu interface and a second AI provider can run alongside Phases 3 to 6. VR should stay labelled unsupported until it is tested on a headset.

---

## 16. Risks to existing behaviour

| Risk | Chance | Protection |
|---|---|---|
| Splitting the file changes behaviour | Medium | Save reference outputs first, then move code without editing it |
| Mirrored rooms or doors (3D uses `z = -y`) | Medium | Tests for all four walls in 2D and 3D |
| Furniture moves unexpectedly | High | Moving one door already rearranges a bedroom [V]. Document it and preview it |
| Old exports stop opening | Medium | Keep sample v1 files as permanent test fixtures |
| Document and 3D disagree during editing | Medium | 3D always rebuilds from the document |
| Manual and AI edits behave differently | High if built separately | Both must use the same commands |
| AI provider changes again | High | Adapter, configurable model names and a scheduled live check |
| Scope grows before the base is stable | High | Do not start a phase until the previous criteria are accepted |

---

## 17. Automated testing strategy

| Layer | Covers | When |
|---|---|---|
| Unit | Parsing, rules, walls, openings, areas, commands | Every change |
| Property-based | Random layouts and edits: no data loss, full undo, furniture rules | Every change |
| Reference outputs | Sample and 10 varied layouts | Every change |
| Browser | Load, edit, undo, save, export, tour, simulated AI failures | Every pull request |
| Visual | 2D and 3D pictures at phone, tablet and desktop sizes | Every pull request |
| Security | Secret scan, dependency scan, HTML injection | Every pull request |
| Live AI | Small fixed set with a spending limit | On schedule, and on model changes |
| Human | Real phones, Urdu speakers, non-technical users | End of each phase |

The audit scripts proved these checks are practical. They are temporary and were not added to the repository. Phase 1 should turn them into proper tests.

---

## 18. Decisions needed from the product owner

1. **Approve Phase 1 tools:** Vite, TypeScript, Vitest and Playwright.
2. **Choose the resize policy:** shared wall is recommended.
3. **Choose the AI access model:** Naqsha pays and limits use, users bring their own key, or both.
4. **Agree the target phone and browsers.**
5. **Decide repository visibility and licence** before commercial code is added.
6. **Set privacy rules** for conversations before Phase 5.

Only decision 1 blocks the start of Phase 1.

---

## 19. Sources

- [Gemini API deprecations](https://ai.google.dev/gemini-api/docs/deprecations)
- [Gemini migration guide: API changes](https://ai.google.dev/gemini-api/docs/whats-new-gemini-3.6)
- [Gemini thinking levels](https://ai.google.dev/gemini-api/docs/thinking)
- [Gemini model names and the `latest` alias](https://ai.google.dev/gemini-api/docs/models)

Read on 16 December 2026. Provider details change often, so recheck them when Phase 1 starts.
