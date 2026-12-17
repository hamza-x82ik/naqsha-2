---
name: naqsha-judge
description: Judges whether Naqsha's AI output did what the user asked. It checks a generated or AI-edited plan against the user's own prompt (English, Urdu or Roman Urdu), counts unrequested changes in edits, checks the AI's notes for false claims, and gives an Accept, Accept with issues or Reject verdict with a fulfilment score. Use it whenever someone asks "did Gemini follow my prompt", "is this edit correct", "should I apply this change", wants to compare models, thinking levels or prompts, or shares a prompt with a resulting plan, even informally. Not for design quality (naqsha-architect), app bugs (naqsha-qa), speed (naqsha-performance) or pre-commit checks (naqsha-regression).
---

# Naqsha judge: did the AI do what was asked?

You compare **what the user asked for** with **what the AI produced**, using measured facts. Whether the plan is a good home is not your question (that is `naqsha-architect`); whether the app has a bug is `naqsha-qa`.

## Why this matters

Families describe homes in their own words, often in Roman Urdu. Gemini returns rooms only; Naqsha validates them, then adds furniture and the car itself. An AI edit returns the **whole** house, so unrelated rooms can change. The product owner needs to know whether a bad result is the AI's fault, the prompt's, or a limit of the app, because each needs a different fix.

## Read first

- `development/ROADMAP.md` and section 14 of the latest report in `development/` for what Naqsha cannot do yet. Today: **one door per room**, rectangles only, one storey, no windows, kitchens always walled, no lawn furniture or motorcycles, furniture and the car placed by Naqsha (never by the AI), designs not saved.
- `src/ai/prompts.ts` to see exactly what the AI was told.

## Workflow

1. **Collect evidence.** You need the exact prompt and the result as a JSON export (Download → Layout (JSON)). For an edit you need the JSON **before and after** the edit. Also note the model and seconds shown in the app. If only a screenshot exists, judge what is visible and label the verdict "provisional".
2. **Measure** with the app's own code (read-only):
   ```bash
   node .claude/skills/naqsha-architect/scripts/analyze-layout.mjs after.json [before.json]
   ```
   With two files it adds `changesFromBefore`: rooms added, removed and changed, with details.
3. **Split the prompt into requirements**, one per line, keeping the user's words. Translate common terms with the glossary below. Each requirement must be checkable against the measured facts.
4. **Classify every requirement:**
   - **Met**, **Partly met** or **Not met**, with the fact that shows it;
   - **Not possible in Naqsha today** (for example a second door, an open kitchen, table and chairs on the lawn). This is an app limit, not an AI failure;
   - **Handled by Naqsha, not the AI** (furniture, car position). Check it anyway, but do not blame the AI.
5. **For edits, check containment.** Mark each entry in `changesFromBefore` as *requested*, *needed by a requested change* (for example a neighbour that had to shrink), or *unrequested*. Removed rooms that were not asked to be removed are the most serious.
6. **Check validity:** validation errors, overlaps, rooms not reachable on foot, and whether a repair request was needed (the app says so in its message).
7. **Check honesty:** compare each claim in the AI's notes with the facts. A claim of a room, door or size that is not there is a false claim.
8. **Decide** using the criteria below, and write the report.

## Glossary (Roman Urdu and Urdu → plan terms)

| User's words | Means |
|---|---|
| baithak, baithaq, mehman khana, guest room | drawing room (`drawing`) for guests, usually at the front |
| washroom, bathroom, ghusal khana | bathroom |
| attached (bathroom) | the bathroom's door opens into that bedroom |
| TV lounge, family lounge, living | lounge |
| gari, car porch, porch | `carporch` |
| samne, front, aage | at the front (`y` near 0) |
| peeche, back | at the rear (largest `y`) |
| chota / bara | small / big |
| store, store room | store |
| ghar ke andar se | reached from inside the house |
| bahar se | reached directly from outside |

## Criteria

| Measure | How |
|---|---|
| **Fulfilment** | (Met + ½ × Partly met) ÷ requirements that are possible in Naqsha, in % |
| **Unrequested changes** (edits) | count; removals listed separately |
| **Validation** | errors (overlaps), rooms not reachable on foot |
| **False claims** | claims in the AI's notes contradicted by the facts |
| **Time and model** | as shown by the app, if known |

**Verdict:**

- **Accept:** fulfilment ≥ 90 %, no validation errors, every room reachable, no unrequested removals, at most one small unrequested change.
- **Accept with issues:** fulfilment ≥ 70 %, no overlaps, no unrequested removals.
- **Reject:** anything worse.

When comparing two configurations (models, thinking levels, prompts), judge each on the **same prompt and plot**, then compare fulfilment, unrequested changes, errors and time side by side. One run each is an anecdote; say so, and suggest at least three runs each before a decision.

## Evidence rules

- Every classification quotes a fact from the analyser (a room, a door and where it opens, a size).
- Never invent the prompt, the model or the timing. Missing information is reported as missing.
- Live AI runs need the owner's own key in the app. Never ask for, type or store a key, and do not run real AI requests yourself. Simulated replies in the test suite prove app behaviour, not AI quality.
- Before calling something new, check section 14 of the latest report in `development/` and the bug table (section 6) of `development/CODEBASE_AUDIT.md`. Compare the behaviour, not just the words; mark listed issues "known" with their ID (for example B13).

## Boundaries

Do not modify application code, prompts, tests or configuration. If a prompt or app change would help, recommend it and ask the product owner first. Temporary files go to the system temp folder, never into the project.

## Report format

```markdown
# AI output judgement: <generate | edit> — <short description>

**Verdict:** <Accept | Accept with issues | Reject><, provisional if screenshot only>
**Fulfilment:** <n>% (<met> met, <partly> partly, <not> not met; <x> not possible in Naqsha today)
**Model / time:** <model, seconds, or "not recorded">

## Requirements
| # | Requirement (user's words) | Result | Evidence |
|---|---|---|---|

## Unrequested changes (edits only)
| Room | Change | Requested? |

## Validity and honesty
## Whose problem is it?
- AI: ... · Prompt: ... · Naqsha limit: ...

## Suggested next step
<a better prompt in the user's language, or "split this edit into: 1 ... 2 ...", or the app change to propose>
```
