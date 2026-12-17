# Naqsha feature checklist for QA

Element IDs come from `index.html` and `src/ui/dom.ts`. Check them there if a selector fails, because the page may have changed.

| Area | What to check | Main elements |
|---|---|---|
| Plot | Presets, typed sizes, 10–150 ft limits, area text | `.preset`, `#plotWidth`, `#plotLength`, `#plotArea`, `#plotError` |
| Description | Typing, examples, 1,000-character limit, Urdu direction | `#requirements`, `.example`, `#charCount` |
| Generate | Busy state, timer and retry messages, cancel, success message with model and seconds, errors with HTTP code | `#generateBtn`, `#genProgress`, `#genTimer`, `#cancelBtn`, `#formMessage`, `#diagBox`, `#diagText` |
| Sample | Loads without a key, labelled not AI-generated | `#sampleBtn`, `#sourceBadge` |
| 2D plan | Rooms, walls, doors, gate, legend, click and arrow-key selection, furniture toggle, car notice | `#planCanvas`, `#roomInfo`, `#furnitureBtn`, `#furnitureNotice` |
| 3D | Loads, Full / Dollhouse / Floor, themes, quality, labels, room click, Visit room | `#tab3d`, `[data-wall=…]`, `#themeSelect`, `#qualitySelect`, `#labelsBtn` |
| Tour | Next, Previous, Auto-play, End, restart keeps wall mode | `#tourBtn`, `#tourBar`, `#tourNextBtn`, `#tourPlayBtn`, `#tourEndBtn` |
| Walkthrough | Desktop only; starts outside, faces the entrance, WASD, R, Esc | `#tabWalk`, `#walkStartBtn`, `#walkHud`, `#walkRoom` |
| AI edit | Review dialog lists added, removed and changed rooms; Keep and Escape change nothing; Apply; Undo restores exactly; "no change" message | `#editInput`, `#editBtn`, `#reviewDialog`, `#reviewApplyBtn`, `#reviewKeepBtn`, `#undoBtn`, `#editMessage` |
| Export | PNG labels (sample, AI-generated, AI-edited), JSON without key | `#downloadMenu`, `#downloadPngBtn`, `#downloadJsonBtn` |
| Settings | Save, test, remove key, remember option, model list, focus stays in the dialog, Escape | `#settingsBtn`, `#settingsModal`, `#apiKeyInput`, `#saveKeyBtn`, `#testKeyBtn`, `#findModelsBtn` |
| Results | Statistics, room table, validation list, notes, cost | `#roomTableBody`, `#validationDetails`, `#notesText`, `#rateInput` |
| Phone | No sideways scrolling, dialogs fit, tap targets, Walk Inside disabled with a reason | android project, Pixel 7 |

The walkthrough needs pointer lock, which automated browsers cannot grant; `tests/browser/walk.spec.ts` shows how to imitate it. Movement and collisions are still the app's own code.

Gemini replies are shaped like `{ candidates: [{ content: { parts: [{ text: "<layout JSON>" }] } }] }`. Errors are `{ error: { message } }` with an HTTP status. `tests/browser/app.ts` (`simulateGemini`) is the reference.
