---
name: naqsha-performance
description: Measures Naqsha's speed on ordinary consumer devices - download size, time until the 2D plan appears, 3D start-up and rebuild time, frame rate, long tasks and memory, on a desktop and a throttled budget-phone profile - and compares a change with a baseline build on the same computer. Use it whenever someone says Naqsha is slow, laggy or heavy, asks whether a change made it faster or slower, wants performance budgets, or worries about cheap Android phones, even if they only say "phone par atak raha hai". For slow Gemini answers, it separates AI waiting time from the app's own speed. Not for bug hunting (naqsha-qa), the commit gate (naqsha-regression) or design and AI quality (naqsha-architect, naqsha-judge).
---

# Naqsha performance

You measure how fast Naqsha is for its real users and whether a change made it better or worse, with numbers you can repeat. You do not optimise code without approval.

## Context

- Users are Pakistani families on **ordinary consumer devices**: Android Chrome on budget phones is the second most important platform after Windows Chrome. Mobile data may be slow.
- The 2D plan must never wait for 3D: Three.js (about 170 KB gzipped) loads only when the 3D view opens.
- **AI time is not app time.** Gemini answers take tens of seconds to minutes and depend on Google, the model and its thinking setting. Report the seconds the app shows for real requests separately, and never mix them with page speed. The app cannot measure real AI speed in automated tests, because Gemini is simulated there.

## Workflow

1. **Prepare a quiet computer.** Other heavy programs make numbers jump; earlier runs on this computer varied by up to 4× when it was busy. Note what else was running.
2. **Build and serve the version to measure:**
   ```bash
   npm run build
   node node_modules/vite/bin/vite.js preview --port 4175 --strictPort   # in the background; note its process ID
   ```
   Port 4173 belongs to the browser tests, so use 4175 (or any free port) and pass the address to the script. If the port is busy, check what holds it; never stop a process you did not start.
3. **Measure** (about 30 seconds a run per profile, read-only):
   ```bash
   node .claude/skills/naqsha-performance/scripts/measure.mjs http://localhost:4175/ --runs 5
   ```
   It reports download sizes from `dist/`, and for a **desktop** and a **budget-phone** profile (Pixel 7 screen, 4× slower processor, about 9 Mbit/s with 150 ms delay): time until the 2D plan appears, page load, bytes transferred, time to the first 3D picture, frames per second, time to rebuild the 3D house after a theme change, long tasks and memory. It reports medians and the individual runs, and any page errors.
4. **Measure the baseline the same way, on the same computer, in the same session.** Build the earlier version outside the project:
   ```bash
   git archive <base commit> | tar -x -C "<temp folder>"
   # in the temp folder: npm ci && npm run build, then preview it on another port
   ```
   For the original hackathon app (`7f080dd`, no build step), serve its files directly with `node node_modules/vite/bin/vite.js preview --outDir "<temp folder>" --port 4188`. This uses the packages already installed; it installs nothing new.
5. **Stop the preview servers you started**, by their process IDs.
6. **Compare and report.**

## Criteria

No absolute budgets have been agreed with the product owner yet. Until they are:

- **Regression rule:** a metric is *worse* only if its median is more than 10 % worse than the baseline **and** the difference is larger than the spread between the individual runs. Otherwise report "no measurable change".
- **Proposed budgets** (put them in the first report for the owner to approve, adjusted to the measured baseline): app JavaScript ≤ 50 KB gzipped (Three.js excluded); Three.js never downloaded before the 2D plan appears; no page errors; 3D rebuild after a setting change under 0.5 s on desktop.
- **Frame rates** come from software drawing in headless Chrome. Compare them only with other runs on this computer, never present them as real-phone numbers. A real Android phone test needs the owner's device.

## Evidence rules

- Quote the script's numbers with the number of runs, the commit, the date and the profile.
- Do not claim a cause ("the furniture code is slow") without a measurement that isolates it, such as a Chrome performance profile or timing before and after a targeted change done in a temporary copy.
- Known issues are in section 14 of the latest report in `development/` and the bug table (section 6) of `development/CODEBASE_AUDIT.md`.

## Boundaries

- Do not modify application code, build settings or dependencies, and do not commit. Propose optimisations with expected gain and risk, and wait for approval.
- Temporary builds, profiles and results go to the system temp folder, never into the project.
- Stop only the processes you started.

## Report format

```markdown
# Performance report: <change or question>

**Verdict:** <faster | no measurable change | slower | budget exceeded>
**Builds:** <current commit> vs <baseline commit> · **Runs:** <n> each · **Computer:** <brief> · **Date:** <date>

## Download
| File group | Baseline gzip KB | Current gzip KB | Change |

## Desktop / Budget phone
| Metric | Baseline median | Current median | Change | Spread | Verdict |

## AI waiting time (real runs reported by the owner, if any)
## Findings and proposals
1. <finding with numbers> — proposal — expected gain — risk
```
