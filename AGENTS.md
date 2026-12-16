# Naqsha: guide for coding agents

Naqsha turns a plain-language description (English, Urdu or Roman Urdu) into a concept floor plan that can be explored in 2D and 3D. This file is the single source of rules for every agent. `CLAUDE.md` only points here.

## Product direction

- For Pakistani families planning homes on small plots. Simple, honest and fast on ordinary devices.
- Platforms, in order: Windows Chrome, Android Chrome, Edge, iPhone Safari.
- Long term: a professional manual editor and the Naqsha Copilot. Gemini is the first AI provider; others (OpenAI, Anthropic, NVIDIA) must be possible without major changes.
- Keep the disclaimer "AI concept only — not an architect-approved or structural design." Label the sample as not AI-generated. Never present a proposed feature as finished, and never invent statistics, fees or test results.

## Commands

| Purpose | Command |
|---|---|
| Install | `npm ci` |
| Run locally | `npm run dev` |
| Type check | `npm run typecheck` |
| Unit tests | `npm test` |
| Build and browser tests | `npm run test:browser` |
| Everything (before any hand-over) | `npm run check` |

## Code map (`src/`)

- `model/` shared types and the sample. `geometry/` walls, openings, areas. `rules/` validation and layout comparison. `furniture/` placement. `ai/` providers and prompts. These are TypeScript and must not use the page (DOM) or Three.js. Only `ai/gemini.ts` uses the network.
- `render2d/`, `render3d/`, `ui/`, `app/` are JavaScript for now, checked for mistakes by `tsconfig.js.json`. Convert a file to TypeScript when you have another reason to change it.
- `state.ts` holds the one current design. `app/design.js` → `applyLayout()` is the only way to replace it.
- `development/` holds the audit, the phase reports and `ROADMAP.md`, the current plan. Read the latest report first.

## Engineering principles

- Make small, focused changes. Do not rewrite working code without evidence of a problem.
- 2D, 3D, furniture and areas must all come from the same validated layout. Never read dimensions back from the drawing.
- AI output is untrusted. It must pass through `validateLayout()`. Never move or invent rooms to hide a problem.
- Furniture and vehicles are placed by `furniture/`, never by the AI. They must never block the way from the gate to a house door. If something is left out, tell the user.
- An AI edit must never change the design until the user has seen every added, removed and changed room and accepted.
- To add an AI provider, implement `AiProvider` (`ai/provider.ts`), choose it in `ai/index.ts`, and add its address to the security policy in `vite.config.js`.

## Geometry conventions

- Units are feet. The origin is the front-left corner of the plot. `x` grows to the right. `y = 0` is the street and `y` grows towards the back.
- Door walls: `N` front, `S` rear, `W` left, `E` right. These are drawing directions, not compass directions.
- A door offset is where the opening starts, from the left end (N/S) or the front end (E/W).
- In 3D, 1 unit = 1 ft and `worldZ = -y`.
- Round and align room edges, never sizes, so neighbours share exactly one wall.
- Future resizing moves shared walls, previews every affected room and needs the user's approval. Locked rooms stay protected.

## Testing

- For each task: define what done means, change, test, look at the result, fix, retest. After three failed attempts at the same problem, stop and document it.
- Every bug fix needs a test that fails without the fix.
- `tests/reference/` holds results and pictures of the original app. Never update them to make a test pass. If a change to them is intended, the product owner must approve it. See `tests/README.md`.
- Automated tests simulate the AI with a dummy key. Say clearly that they are simulated. Only a person with a real key can confirm real generation.

## Security

- Never ask for, hardcode, log, export or commit an API key. Keys go only in the request header, never in a URL, a message or a frontend environment variable.
- Show user and AI text with `textContent`. No `innerHTML`, `eval` or `Function`. Never run AI-generated code.
- No analytics, telemetry or personal data.
- Never weaken or work around Windows security or the Content-Security-Policy.

## Dependencies

- Versions are exact. Vite stays on version 7, and `rollup` is replaced by its official WebAssembly package (`overrides` in `package.json`), because Windows Smart App Control blocks the unsigned native files of Vite 8 (Rolldown) and Rollup. Do not change this without testing on a PC with Smart App Control on.

## Git and human approval

The product owner reviews every milestone. Ask first before:

- installing a dependency, MCP server or skill, or connecting a service;
- major architecture changes;
- pushing, merging into `main`, or deploying;
- deleting or reorganising files you did not create;
- changing the repository's visibility or licence.

Work on a branch for the phase. Commit only when asked. Commit `7f080dd` is the audited hackathon version and must stay recoverable.

## Phase boundaries

Finish one phase, write its report in `development/`, then stop for review. Phase 1 is the engineering foundation only. The document model and history (2), manual editor (3), secure AI service (4), Copilot (5), accounts (6) and commercial features (7) each need their own approval. Phase 2 must give every room, opening and object (furniture, vehicles, plants) a permanent ID, so that one object can be changed without touching any room. Copilot memory must be project-specific, visible, editable and deletable.
