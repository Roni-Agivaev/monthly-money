# Next Month Plan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Plan tab that forecasts next month from real data, lets the owner set up to 4 pots, add extras and a buffer, and saves the total as the month's target. Plus a fresh-start prompt and a plan review on the Overview.

**Architecture:**
- **Engine:** pure engine in `src/insights/plan.ts`. It reuses `recurring`, `installments`, `monthTotals`, `quantile`, `median` and `addMonths`.
- **Data:** a new `plans` table. Saving also writes the month's target.
- **UI:** `src/ui/planTab.ts` with `src/ui/plan.css`, plus `src/ui/planCards.ts` for the prompt and review cards on the Overview.

**Tech Stack:** Vite, TypeScript strict, Vitest, supabase-js.

**Spec:** `docs/superpowers/specs/2026-12-07-next-month-plan-design.md`. The exact values, types and copy are there.

## Global Constraints

- Every rule from the richer-home plan still applies:
  - posted totals, `purchases()`
  - `<bdi>` for names, `ils()` for amounts
  - craft floor: no eyebrows, no gradient text, no glow, icons from `icons.ts`, 4.5:1 contrast, 44px targets, reduced motion respected
  - never commit the local demo files or exports
  - don't push without the owner's say-so
- Gates:
  - `npx tsc --noEmit` is clean.
  - `npm test` is green.
  - The dummy-env `vite build` passes.

### Task 1: Engine (`src/insights/plan.ts`, `tests/insights/plan.test.ts`)

**Fixture:** Aug–Oct 2026, all complete (a Fuel ₪200 row on the 30th of each month).

| | Aug | Sep | Oct |
|---|---|---|---|
| Super (Groceries) | ₪900 | ₪1,000 | ₪1,050 |
| Cafe (Restaurants & cafés) | ₪400 | ₪600 | ₪500 |
| NETFLIX (Telecom, standing order) | ₪50 | ₪50 | ₪55 |
| Store installment (Home, ₪300) | payment 1 of 6 | payment 2 of 6 | payment 3 of 6 |
| TV (Electronics, one-off) | — | ₪2,400 | — |

**Expected `forecast` (for Nov):**
- `basedOn`: Aug, Sep, Oct
- **Fixed:**
  - Store, Installment, ₪300, `payment 4 of 6`
  - NETFLIX, Subscription, ₪55
  - `fixedTotal`: ₪355
- **Everyday:**
  - Groceries ₪1,000, Restaurants ₪500, Fuel ₪200
  - `everydayTotal`: ₪1,700
- **Buffer:** ₪800
- **`usualMonth`:** ₪2,105

**Expected for the other functions:**
- `planTotal` with a Restaurants pot capped at ₪450, a gift extra of ₪200 and a buffer of ₪800 gives **₪3,005**.
- `suggestCap(500)` gives **₪450**.
- **Single partial month:** `basedOn` is that month.
- **`planReview`** on Nov rows (Cafe ₪300 + ₪200, Super ₪700, NETFLIX ₪55), with a pot cap of ₪450 and a planned total of ₪3,005, gives spent **₪1,255** and pot spent **₪500**.

- [ ] Write the tests, run them red, implement, run them green, and commit.

### Task 2: Data

- [ ] Add the `plans` table to `schema.sql` and apply it as the migration `plans`.
- [ ] Add `fetchPlans` and `upsertPlan` to `supabase.ts`.
- [ ] Add `State.plans` (default `[]`) and load it in `reload`.
- [ ] Add `savePlan(plan & {total})` to `actions.ts`. It upserts the plan, then the target, then updates `plans` and `targets` in state.
- [ ] Tests:
  - store default
  - `savePlan` updates both, with the data layer mocked
  - a failure changes nothing
- [ ] Commit.

### Task 3: UI

- [ ] Add `Tab` `'plan'` with the label "Plan", and register `VIEWS.plan` in `main.ts`.
- [ ] Build `planTab.ts` following the spec: draft state, in-place total updates, validation and save.
- [ ] Build `planCards.ts`:
  - `freshStartCard(st, md)`, placed at the top of the Overview
  - `planReviewCard(st, md, fresh)`, placed after the Target card
- [ ] Write `plan.css` (sticky total bar above the bottom nav, pot bars).
- [ ] Commit.

### Task 4: Verify

- [ ] In the demo (with `VIEWS.plan` registered in `src/demo.ts`, local only), check 375px and 1280px, in light and dark:
  - toggle pots
  - add and remove extras
  - edit the buffer
  - save (the error path in the demo)
  - simulate a saved plan for the review
- [ ] Run the detector on the source and the URL. Fix findings.
- [ ] Gates. Commit.
