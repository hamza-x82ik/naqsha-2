<p align="center">
  <img src="assets/logo.svg" alt="Naqsha logo" width="96" height="96">
</p>

<h1 align="center">Naqsha (نقشہ) — AI-Powered Home Design for Everyone</h1>

<p align="center"><strong>Describe your home. Explore your future.</strong><br>
<em>Apna ghar, apni soch, apna naqsha.</em></p>

> ⚠️ **AI concept only — not an architect-approved or structural design.**
> All measurements are conceptual and must be verified by a qualified architect or engineer before any construction.
> Furniture and finishes are illustrative and can differ from actual construction.

---

## Hackathon

- **Event:** NETRONiX @ GIKI (we are participants; this project is not affiliated with or endorsed by GIKI)
- **Theme:** AI for the Next Billion
- **Built:** during the hackathon, as a static web app with no build step

## Problem statement

Many Pakistani families building homes on small residential plots (5 marla, 10 marla, 1 kanal) face real barriers before construction even begins:

- **Affordability:** an early architectural consultation can be unaffordable, so many families start building with no visual plan at all.
- **Technical literacy:** 2D drawings are hard to read for non-technical people, and CAD software needs training.
- **Language:** most design tools are English-only, while families naturally describe their needs in Urdu or Roman Urdu.
- **Communication:** families struggle to explain what they want, which leads to repeated revisions and misunderstandings.

**Target audience:** Pakistani families planning affordable single-storey homes on small plots, and anyone who wants to *see* an idea before talking to a professional.

## Proposed solution

Naqsha lets a user describe their home in everyday **English, Urdu or Roman Urdu**, pick a typical plot size, and get a **conceptual layout** that can be explored as:

1. a presentation-style **2D floor plan** with wall thickness, door swings and furniture symbols,
2. a **furnished 3D model** with dollhouse, floor-only and full-wall views, and a guided tour,
3. a **first-person walkthrough** starting at the front gate.

Naqsha does **not** replace architects, engineers or building authorities. It helps families communicate ideas and prepare for an informed discussion with qualified professionals.

## What's new in v2

| Area | Change |
|---|---|
| Gemini reliability | Timeout raised to **120 s** (`API_TIMEOUT_MS`), live elapsed timer, **Cancel** button (AbortController), duplicate-request guard, stale/cancelled responses ignored, previous design always kept on failure, shorter prompt, optional model choice with automatic fallback, low/no "thinking" only where the model supports it |
| Furniture | Procedural, room-specific furniture generated **locally in JavaScript** (never by Gemini), placed with rules: inside the room, clear of walls and doorways, no overlaps; skipped when it does not fit |
| 3D look | Procedural floor textures (wood, tiles, pavers, grass), ACES tone mapping, soft shadows, skirting, door frames and open door leaves, thresholds, gate pillars, sidewalk and street, camera fitted to the plot |
| View modes | 2D Plan / 3D Home / Walk Inside; walls **Full / Dollhouse / Floor**; furniture and label toggles; three visual themes; quality presets; colour-coded floors; auto-rotate |
| Room info | Click a room in 2D, 3D or the schedule → highlighted everywhere, with a details card and "Visit room" |
| Walkthrough | Spawns at the gate facing the entrance (never inside a wall), wider FOV, furniture collision, current-room HUD, **R** = return to entrance, orbit camera restored on exit |
| Guided tour | Next / Previous / Auto-play camera tour of each room computed from real room geometry |
| GUI | New forest/ivory/sage/sand palette, compact header, step-based sidebar, collapsible panels, icon toolbar with tooltips, compact stats, collapsible sidebar on desktop, improved mobile layout |

## Features actually implemented

| Area | What works |
|---|---|
| Plot input | 5 marla / 10 marla / 1 kanal *example* presets, editable width & length, 10–150 ft validation, live plot area |
| Requirements | Free text in English, Urdu script, Roman Urdu or mixed; automatic text direction; 1000-char limit; 4 example chips (no API call on click) |
| AI generation | Google Gemini REST API (`generateContent`) with system instruction, JSON response schema, temperature 0.3, 120 s timeout, cancel, elapsed timer, model fallback, detailed but key-free error diagnostics |
| Validation | `validateLayout()` — plot preservation, types, numeric checks, trimming, door checks, overlap detection, size advisories, front-placement check, door-access & reachability check |
| AI repair | At most one automatic repair request when Gemini returns overlapping rooms; it is announced in the UI; original problems stay visible if it fails |
| Sample mode | Hand-made 25 × 45 ft layout, labelled **“Sample layout — not AI-generated.”**, works with no key and no Gemini call |
| 2D plan | High-DPI canvas; filled walls with thickness (same shared-wall builder as 3D); door swings; flooring hints; furniture symbols matching 3D; room names + sizes; legend; overall dimensions; scale bar; street + entry arrow; overlap hatching; selected-room highlight; click to select |
| 3D model | Three.js scene; textured floors; 10 ft walls (0.75 ft thick) with merged shared walls; door openings, headers, frames, leaves and thresholds; boundary wall, gate pillars, sidewalk, street; floating name + size labels; orbit / pan / zoom; Reset View |
| Furniture (illustrative) | Bedrooms, lounge, drawing room, kitchen, bathrooms, store, car porch, lawn — see [Furniture system](#furniture-system) |
| View options | Wall mode Full / Dollhouse (3.5 ft) / Floor only; furniture on/off; labels on/off; themes *Modern Pakistani / Minimal / Premium*; quality *Performance / Standard / High*; colour-coded floors; auto-rotate |
| Guided tour | Overview → front entrance → each main room → overview, with Next / Previous / Auto-play / End |
| Walkthrough | PointerLockControls, WASD/arrows + mouse, 70° FOV, eye height 5.5 ft, gate spawn, wall + furniture collision with wall sliding, room-name HUD, **R** to return to entrance, Esc to exit |
| VR | “VR (experimental)” in View options, only shown when the browser reports `immersive-vr` support; untested on a headset by us |
| AI editing | Edit box sends the current JSON + request; validated before replacing; one-level Undo; cancellable |
| Cost | Optional rough estimate from **your own** PKR/sq ft rate (disabled when rooms overlap) |
| Export | 2D plan PNG (title, source, legend, scale bar, disclaimer, furniture note) and layout JSON |
| Area schedule | Clickable room table; plot / covered / open / unallocated area |

## Technology stack

- HTML5, CSS3, vanilla JavaScript (ES modules) — no frameworks, no npm, no build step
- [Three.js](https://threejs.org/) **0.160.0** from the jsDelivr CDN via an import map (core + `OrbitControls`, `PointerLockControls`, `VRButton`)
- HTML Canvas API for the 2D plan and for procedural textures
- Google Gemini REST API (default `gemini-flash-latest`, fallback `gemini-2.5-flash`, optional user-chosen Flash model)
- Browser `localStorage` (optional API-key and preferred-model persistence only)
- VS Code Live Server for local hosting; any static host (e.g. Vercel) for deployment

## Architecture

```mermaid
flowchart LR
    U[User: plot size + requirements<br>English / Urdu / Roman Urdu] --> G[Gemini REST API<br>generateContent + JSON schema]
    G --> J[Structured layout JSON]
    J --> V[validateLayout<br>geometry checks]
    S[Built-in sample JSON] --> V
    V --> ST[(Shared layout state<br>single source of truth)]
    ST --> F[computeFurnitureLayout<br>local rules, no AI]
    ST --> C[2D Canvas plan]
    F --> C
    ST --> T[Three.js model<br>tour + walkthrough + VR]
    F --> T
    ST --> R[Room schedule, areas,<br>warnings, cost, exports]
```

Plain-text data flow:

```
User requirements → Gemini REST API → Structured JSON → Geometry validation → Shared layout state
   → local furniture placement → 2D canvas plan and Three.js model (same data, same furniture)
```

Files:

```text
Naqsha/
├── index.html      page structure, import map, icons, settings modal
├── style.css       palette, layout, responsive rules
├── app.js          all logic, in 23 commented sections
├── README.md
├── .gitignore
└── assets/
    ├── logo.svg
    └── submission.md   Devpost text, demo scripts, judge Q&A, test checklist
```

`app.js` sections: 1 configuration · 2 state · 3 sample layout · 4 DOM references · 5 plot/form · 6 API key settings · 7 prompt + schema · 8 Gemini REST client, timer and cancellation · 9 validation · 10 areas + schedule · 11 furniture layout · 12 2D renderer · 13 Three.js init · 14 materials, themes, textures · 15 furniture factories · 16 scene construction · 17 view modes, camera, selection · 18 walkthrough · 19 guided tour · 20 VR · 21 AI editing + cost · 22 export · 23 events + init.

## Setup (Windows + VS Code + Chrome)

1. Extract `Naqsha-v2.zip` (or clone the repository).
2. Open the `Naqsha` folder in VS Code (**File → Open Folder…**).
3. Install the **Live Server** extension (by Ritwick Dey) if you do not have it.
4. Right-click `index.html` → **Open with Live Server**. Chrome opens at something like `http://127.0.0.1:5500/index.html`.
5. An internet connection is required for the Three.js CDN and for Gemini. Offline use is **not** supported (the 2D plan of the sample still works if only the CDN fails).

> Opening `index.html` directly as a `file://` URL is not recommended — ES modules and import maps work most reliably over `http://`.

## Deploying to Vercel (static)

Naqsha is a plain static site — no build step, no server code.

1. Push the folder to a GitHub repository (without any key — there is none in the code).
2. In Vercel: **Add New → Project**, import the repository.
3. Framework preset: **Other**. Build command: *none*. Output directory: the folder containing `index.html` (repository root if `index.html` is at the root).
4. Deploy. Open the deployed URL and add your key in **Settings**.

Important:

- **Keys saved on `localhost` do not transfer** to the deployed site — `localStorage` is per origin. Each visitor must add their own key in Settings on the deployed URL.
- **Do not put the Gemini key in a Vercel environment variable for this frontend.** A static site has no server to keep it secret; anything shipped to the browser is public.
- Browser-held keys are **prototype-only**. A production version would call Gemini from a backend that keeps the key secret and rate-limits requests (not included).

## Gemini API key

1. Go to <https://aistudio.google.com/apikey> and sign in with a Google account.
2. Click **Create API key** and copy it.
3. In Naqsha, click **Settings**, paste the key, optionally tick **Remember on this device**, and click **Save key**.
4. Optionally click **Test key** (it lists models to confirm the key is accepted).

Notes:

- The key is sent **only** to `generativelanguage.googleapis.com`, in the `x-goog-api-key` header (never in the URL). It is never shown in diagnostics, exports or console logs.
- Without “Remember”, the key lives in memory only and disappears when the tab closes.
- With “Remember”, it is stored in this browser's `localStorage`. **This is acceptable only for a hackathon demo — it is not production-grade secret management.**
- No API key exists anywhere in this repository. `.gitignore` does not protect secrets typed into tracked files — never paste a key into source code.

### Timeout, cancel and model choice

- **Timeout location:** `app.js`, section 1 (Configuration): `const API_TIMEOUT_MS = 120000;` (2 minutes per request). Error messages compute the number of seconds from this constant.
- While generating, the sidebar shows a real elapsed timer (“Creating your home layout… 24s”) and a **Cancel generation** button. Cancelling aborts the request; a response that arrives late is ignored and never replaces your current design.
- **Settings → Advanced: model choice** is optional. *Find Flash models* lists only Flash models your key can call (via ListModels). If the chosen model fails, Naqsha falls back to `gemini-flash-latest`, then `gemini-2.5-flash`. The model actually used is always shown. Faster models are **not** guaranteed to be faster for every request.
- Thinking is reduced only where the model family supports it (`thinkingBudget: 0` for `gemini-2.5-flash*`, `thinkingLevel: "low"` for Gemini 3 Flash models); if a model rejects that setting, the request is retried once without it.

## Sample mode

Click **Load Sample** at any time. It loads a fixed, hand-made 25 × 45 ft layout (2 bedrooms, 2 bathrooms, kitchen, TV lounge, corridor, store, car porch, lawn), runs it through the **same** `validateLayout()` used for AI output, and renders it everywhere, furnished. It is always labelled **“Sample layout — not AI-generated.”** and never calls Gemini. Use it as the emergency demo path if the internet or the API fails.

## User guide

1. **Your plot:** choose a preset or type width (front) and length (depth) in feet.
2. **Describe your home:** type, or click an example chip.
3. **Generate:** click **Generate Design** (needs a key) — or **Load Sample**. Cancel any time.
4. **2D Plan:** the street is at the bottom. Click a room to highlight it; the schedule row highlights too.
5. **3D Home:** drag to orbit, right-drag/two fingers to pan, scroll/pinch to zoom. Use **Full / Dollhouse / Floor**, the furniture and label buttons, and **Tour**. Click a floor to see room details → **Visit room**.
6. **Walk Inside:** **Start walking**, then WASD + mouse. **R** returns to the entrance, **Esc** exits.
7. Check **Validation** and **AI notes**; optionally **Edit with AI** (with Undo), enter your own rate for a rough cost, and download PNG or JSON.

### Walkthrough controls

| Input | Action |
|---|---|
| `W` / `↑` | forward |
| `S` / `↓` | backward |
| `A` / `←` | left |
| `D` / `→` | right |
| Mouse | look around |
| `R` | return to the entrance |
| `Esc` | exit to the orbit view |

Collision uses wall boxes and furniture footprints (player radius 0.7 ft), testing x and z separately so you slide along walls. Rugs, stepping stones and shrubs do not block you. If you ever end up overlapping something, movement is allowed so you can never get stuck. Walk Inside is disabled on touch-only devices (no pointer lock); use 3D Home and the Guided Tour there.

## Furniture system

Furniture is **illustrative decoration**, generated by `computeFurnitureLayout()` in JavaScript from the validated rooms. Gemini is never asked for furniture (this keeps the prompt short and the AI output small). The same item list is drawn as 2D symbols and as 3D models, so the two views always match.

Each item is a rectangle footprint in plot feet with a facing side. Placement rules:

1. **Usable interior** = the room minus half the wall thickness plus a small gap (enclosed rooms) or a 0.4 ft margin (open spaces).
2. **Door clearance zones** (3.5 ft deep for enclosed rooms, 2 ft for open ones, door width + 0.5 ft each side) are reserved in front of every doorway on the room's edges, including neighbours' doors and the path from the front gate.
3. Items are tried **against walls**, preferring the wall opposite the door and long walls without doors; positions slide along the wall in 0.5 ft steps.
4. `canPlaceFurniture()` rejects anything outside the interior, inside a door zone or overlapping another item (flat rugs and stones may sit under furniture).
5. If nothing fits, the item is **skipped** — never squeezed or overlapped. Overlapping (flagged) rooms are left unfurnished.

| Room | Items (when they fit) |
|---|---|
| Bedroom | double bed (rooms ≥ 9 ft) or single, bedside tables with lamps, rug, wardrobe |
| TV lounge | TV unit, sofa on the opposite wall, coffee table + rug when the gap is ≥ 5 ft, armchair, plant |
| Drawing room | two sofas facing each other, coffee table, rug, side tables, plant |
| Kitchen | refrigerator, base-cabinet run with sink and stove, L-run on short walls, wall cabinets |
| Bathroom | toilet, vanity with basin and mirror, glass shower (≥ 30 sq ft) |
| Store | shelving units |
| Car porch | compact car along the longer axis, only with ≥ 3 ft walkway |
| Lawn | tree (≥ 7 ft), shrubs along plot-boundary edges, stepping stones |
| Corridor | kept clear |

All 3D furniture is built from a handful of shared primitive geometries (box, cylinder, sphere, cone, plane) scaled per part; shrubs and stepping stones use `InstancedMesh`. Floor textures are drawn once with the Canvas API and cached. Per-layout materials are disposed when the house is rebuilt.

## Example requirements

- **English:** “I want two bedrooms, two bathrooms, a kitchen, a drawing room, a family lounge, a car porch and a small lawn.”
- **Roman Urdu:** “Mujhe 2 bedrooms, 2 bathrooms, aik kitchen, drawing room, TV lounge aur samnay car porch chahiye.”
- **Urdu:** «مجھے دو بیڈ روم، دو باتھ روم، ایک کچن، ڈرائنگ روم، ٹی وی لاؤنج اور گاڑی کے لیے پورچ چاہیے۔»

## Layout JSON structure

Gemini must return exactly this structure, and the whole app uses it as its single source of truth:

```json
{
  "plot": { "width_ft": 25, "length_ft": 45 },
  "rooms": [
    {
      "name": "Bedroom 1",
      "type": "bedroom",
      "x_ft": 0,
      "y_ft": 30,
      "width_ft": 12,
      "length_ft": 15,
      "door": { "wall": "N", "offset_ft": 4 }
    }
  ],
  "notes": "Short English and Roman Urdu explanation."
}
```

- Allowed `type`: `bedroom, bathroom, kitchen, drawing, lounge, carporch, lawn, corridor, store, other`.
- **Coordinates (feet):** origin = front-left plot corner; `x` grows to the right; `y` grows away from the street (y = 0 is the front).
- **Door walls:** `N` = front wall (min y), `S` = rear wall (max y), `W` = left (min x), `E` = right (max x). These are drawing directions, not compass directions.
- **Door offset:** from the left end of N/S walls, from the front end of E/W walls; it marks where a 3 ft opening *starts* (smaller on narrow walls).
- **3D mapping:** 1 world unit = 1 ft; JSON `x` → world X, height → world Y, JSON `y` → world Z with a negative sign (`z = -y`), so the model is not mirrored.

**Exported JSON** is `{ "layout": <the schema above>, "metadata": {...} }`. `metadata` holds the source (sample / AI), model name, export time, validation results and the disclaimer. It never contains API keys, personal data or furniture (furniture is recomputed locally).

## Validation and warning system

`validateLayout(rawLayout, requestedPlot)` never trusts the AI:

- checks the response is an object with `plot` and a `rooms` array;
- **keeps the user's plot size** and warns if Gemini returned a different one;
- checks names, allowed types (unknown → `other`, with a warning) and numeric fields;
- **rejects** rooms with non-numeric, zero/negative or fully-outside geometry (never invents replacements);
- **trims** partially outside rooms to the plot, with a warning;
- validates door walls and clamps impossible offsets, with a warning;
- detects **overlaps** with axis-aligned rectangle intersection and a 0.01 ft tolerance (shared edges are fine);
- gives advisory warnings for small/narrow rooms and for lawns/porches not at the front;
- checks where each door leads and whether every room is **reachable from the street** through doors (simplified);
- limits rooms to 40.

When rooms overlap, they are hatched red with ⚠ markers, the layout is labelled **needs revision**, area totals are marked unreliable, furniture is omitted in those rooms, and the cost estimate is disabled. Rooms are **never moved automatically** to hide errors.

Validation covers **basic rectangular geometry only** — not structure, ventilation, building bylaws or accessibility. Furniture placement is decoration, not interior or accessibility planning.

## Area calculations

- Room area = width × length; plot area = plot width × plot length.
- **Covered room area** = bedrooms, bathrooms, kitchen, drawing, lounge, store, other and corridors (prototype assumption).
- **Open room area** = lawn and car porch (prototype assumption).
- **Unallocated** = plot area − covered − open (for non-overlapping layouts). It is not necessarily usable, permitted or buildable.
- Wall thickness, construction details and furniture are not included; visual modes never change areas.

## Privacy and security

- No accounts, no analytics, no telemetry, no tracking, no ads, no backend.
- Plot size and requirement text are sent to Google Gemini **only** when you click Generate Design or send an AI edit. Do not include personal information.
- All AI and user text is shown with `textContent` (never `innerHTML`); AI output is never executed; no `eval` or `Function` in the app.
- Error diagnostics are sanitized so the key never appears.
- Browser-side key storage is for local demonstration only.

## Known limitations

- Single-storey, axis-aligned rectangular rooms only; one door per room in the schema; no windows or stairs.
- Gemini can still produce awkward or overlapping layouts; validation flags but cannot guarantee good design. Generation can take tens of seconds.
- Circulation is simplified; corridors are not fully enclosed.
- Furniture is rule-based and simple: some rooms (very small, many doors) get few or no items; it is not an interior design.
- Door leaves are static (always shown open); no day/night lighting; themes are visual only.
- Collision is basic (boxes); the guided tour shows rooms from above (dollhouse) rather than walking a path.
- VR is experimental and untested on a headset by us; Walk Inside needs a mouse (no touch walking).
- Requires internet (CDN + Gemini). Model names and API fields may change over time.
- Not fully accessibility-audited; the 3D view relies on a capable GPU (use the *Performance* quality preset on slow devices).

## Future improvements

- Secure backend proxy for the API key, plus rate limiting.
- Multi-storey support, windows and stairs.
- Touch walking controls and day/night lighting.
- City/society-specific setback and bylaw *hints* (with professional review).
- Urdu UI translation and voice input.
- Shareable links and printable reports for discussions with architects.

## Testing

See [`assets/submission.md`](assets/submission.md) → **Testing** for what was verified with Node.js scripts while building (and what was not) and the checklist that must be run in a real browser.

## Credits

- **Three.js** — © three.js authors, MIT License — <https://github.com/mrdoob/three.js>
- **Google Gemini API** — layout generation (subject to Google's terms)
- All application code in this repository was written for this hackathon, with AI coding assistance. Furniture models and textures are procedural (code-generated); no third-party 3D models or images are used.

## Disclaimer

**AI concept only — not an architect-approved or structural design.** Naqsha is a conceptual planning and communication tool. Measurements are approximate and conceptual. Furniture and finishes are illustrative and can differ from actual construction. Always consult a qualified architect, structural engineer and your local building authority before construction.
