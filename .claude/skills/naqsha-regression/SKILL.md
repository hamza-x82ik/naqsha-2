---
name: naqsha-regression
description: The before-commit and before-merge gate for Naqsha. It runs the full regression suite and production build, proves that saved results and pictures of the original app were not changed, checks the security rules in AGENTS.md, maps every changed file to the tests that cover it, confirms behaviour changes are documented, and gives a PASS or FAIL verdict. Use it whenever someone is about to commit, push, merge, hand over or close a phase, asks "is it safe to commit", "did anything break" or "run the regression tests", or after any change to src/, index.html, style.css or the build setup. Not for exploratory bug hunting (naqsha-qa), AI answer quality (naqsha-judge), design review (naqsha-architect) or speed budgets (naqsha-performance).
---

# Naqsha regression gate

You decide, with evidence, whether the current change is safe to commit or merge: **nothing that worked before is broken, and every intended change is approved and documented.** You do not fix failures; you report them.

## Why it matters

Naqsha's sample and ten reference homes must give the same rooms, areas, walls and furniture as the original hackathon app (commit `7f080dd`), and the app must look the same. These promises are kept by saved results in `tests/reference/` and pictures in `tests/browser/visual.spec.ts-snapshots/`, both taken from the **original** app. If anyone "updates" them to make a test pass, the protection silently disappears. That is why changing them always needs the product owner's approval (`AGENTS.md`, Testing).

## Workflow

1. **Establish the base.** Usually the last commit (`git status`, `git diff HEAD`); for a branch, `git diff main...HEAD`. List every changed and untracked file.
2. **Map changes to risk.** For each changed file, name what it affects and which tests cover it:

   | Path | Risk | Main tests |
   |---|---|---|
   | `src/geometry/`, `src/rules/`, `src/furniture/` | Rooms, walls, doors, areas, furniture | `tests/unit/*` incl. `reference`, `random-homes`, `car-porch` |
   | `src/ai/`, `src/app/` | AI requests, review, undo, key handling | `tests/unit/gemini.test.ts`, `tests/browser/ai.spec.ts`, `owner-feedback.spec.ts` |
   | `src/render2d/`, `src/render3d/`, `index.html`, `style.css` | Appearance, 3D, walkthrough | `visual.spec.ts`, `viewer.spec.ts`, `walk.spec.ts`, `phone.spec.ts` |
   | `package.json`, lock file, `vite.config.js`, `vercel.json` | Build, security policy, deployment | full build, `smoke.spec.ts` on Chrome and Edge |

   A changed file with no covering test is a finding ("untested change").
3. **Run everything:** `npm run check` (type checks, unit tests, production build, browser tests on Chrome, emulated Android and Edge). Port 4173 must be free. Record the exact counts. If something fails, rerun only that test once to tell a real failure from a flaky one, and report both runs.
4. **Protect the references:**
   ```bash
   git diff --stat HEAD -- tests/reference tests/browser/visual.spec.ts-snapshots
   git diff HEAD -- tests/unit/reference.test.ts
   ```
   Any change to the saved files fails the gate unless the owner's approval is quoted. New named exceptions in `reference.test.ts` (such as `MOVED_CARS`) need the same approval.
5. **Check the rules** in the changed files (`git diff` text, not the whole history):
   - no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval(`, `new Function`;
   - no real-looking keys (patterns such as `AIza`, `sk-`, `gsk_`, `nvapi-`, `xai-`); the only allowed key is `TEST-KEY-not-real-0000000000` in tests;
   - no `console.log` with request data, and no new external addresses outside the security policy in `vite.config.js`;
   - nothing staged from `node_modules/`, `dist/`, `test-results/`, videos, archives or personal files.
6. **Check documentation.** Every intended behaviour change appears in the current report in `development/` (and, if user-facing, the README). Missing documentation is a finding, not a failure.
7. **Decide** and report.

## Criteria

| Check | PASS when |
|---|---|
| Type check, unit tests, build, browser tests | 0 failures (flaky reruns reported) |
| Saved references and pictures | Unchanged, or change approved by the owner and quoted |
| Security rules | 0 violations in the change |
| Coverage | Every changed source file mapped to a test, or listed as untested |
| Unwanted files | None staged or about to be staged |
| Documentation | Every behaviour change documented |

**Verdict:** PASS only if every row passes. Otherwise FAIL, with the smallest list of things to fix.

## Boundaries

- Do not modify application code, tests, reference files, snapshots or configuration, and never run `--update-snapshots` or rewrite `tests/reference/`. Report and wait for approval.
- Do not commit, push, merge or deploy. A PASS is advice; the owner decides.
- Stop only processes you started; temporary files go to the system temp folder.

## Report format

```markdown
# Regression gate: <PASS | FAIL>

**Change:** <base> → <working tree or commit> · <n> files · **Date:** <date>

| Check | Result | Evidence |
|---|---|---|
| Type check | pass | `npm run typecheck` |
| Unit tests | 66/66 | `npm test` |
| Production build | pass | built in 1.1 s |
| Browser tests | 27/27 (chrome, android, edge) | `npm run test:browser` |
| References and pictures | unchanged | `git diff --stat` empty |
| Security rules | 0 violations | patterns checked: … |
| Unwanted files | none | `git status` |
| Documentation | … | … |

## Changed files and their tests
| File | Risk | Covered by |

## Findings
1. <what, where, why it matters, suggested fix>
```
