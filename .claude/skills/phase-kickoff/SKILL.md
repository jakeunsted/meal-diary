---
name: phase-kickoff
description: >-
  Starts development on a Meal Diary roadmap phase (now, next, later). Loads or
  scaffolds docs/roadmap/<phase>/, checks the previous phase's exit gate,
  prepares the environment and a baseline test run, creates the branch, and
  splits the phase into features that each go through the feature pipeline.
  Use when the user invokes /phase-kickoff or asks to start, initialise or
  kick off a roadmap phase.
argument-hint: "<phase: now | next | later> [feature to start with]"
disable-model-invocation: true
---

# Phase kickoff

Arguments: `$ARGUMENTS`. The first word is the phase slug. Use `now`, `next` or `later`, or any kebab-case name for a later phase. With no phase given, list the folders in `docs/roadmap/` and ask which one.

Phase folder: `docs/roadmap/<phase>-phase/`. The strategy doc for the whole roadmap is https://claude.ai/artifact/2RriMcpbbkvcZ88N5n1pLo. Read it with the Claude Docs tools when they are available, never with a web fetch.

Work through the steps in order. Stop at each **Gate** until the user answers.

## 1. Load the phase
The folder holds five files: `phase.md`, `checklist.md`, `criteria.md`, `testing.md`, `market-research.md`.

- **The folder exists:** read all five. Read `phase.md` and `criteria.md` in full. Read only the unticked items in `checklist.md`.
- **The folder is missing:** scaffold it from [templates.md](templates.md). Fill each file from the strategy doc's roadmap section for this phase and from the code as it is now. Before you write a decision, read the models, routes and entitlements it touches. Look up current competitor facts again with web search, and cite them in `market-research.md`.
  **Gate:** show the scope table and the decisions, then wait for approval before you write the other four files.

`docs/` is gitignored ("local only"). If the folder is missing because this is a fresh clone, say so. Ask whether to scaffold it or get the files from the user before you go on.

## 2. Check the previous phase's exit gate
Skip this for the first phase (`now`).

Open the previous phase's `criteria.md`, in the `## Exit gate` section.

- If the PostHog MCP tools are available, measure each metric with `posthog:querying-posthog-data` over the stated window.
- Otherwise, ask the user for the numbers. Tell them that PostHog needs authorising through `/mcp` or the claude.ai connector settings.

Report a table of metric, target, actual and pass or fail.
**Gate:** if any metric fails, recommend what that criteria file says to do (for example, a survey). Go on only if the user explicitly chooses to override.

## 3. Check what changed since the docs were written
The code moves on between phases. For each decision in `phase.md`, check that the file, model or route it names still exists and still behaves as described. Search the code, and don't trust the doc.

List each mismatch with the file and line, and how you propose to change the doc. Update `phase.md` and `checklist.md` only after the user agrees.

## 4. Prepare the environment
Follow `AGENTS.md`, in "Starting services" and "Environment files":

1. Run `npm install` from the root if `node_modules` is missing or out of date with the lockfile.
2. Check that `api/.env`, `frontend/.env` and `apps/mobile/.env.development` exist. Name any that are missing and the `.env.example` to copy from. Never invent secret values.
3. Take a baseline:
   ```bash
   npm test
   npm run build --workspace=meal-diary-api
   npm run build --workspace=meal-diary-mobile
   ```
   Record failures as **pre-existing**. `AGENTS.md` already lists the `FamilyGroup.random_identifier` and `RefreshToken` failures. Later steps must not add new failures.
4. Note which apps are running. Cypress (`npm run test:e2e`) needs the API and the frontend running.

## 5. Branch
If you are on `main`, create `phase/<phase>` from the latest `main`. Each feature then gets its own branch, `phase/<phase>/<feature-slug>`, off the phase branch. Commit only when the user asks. End commit messages with the attribution line the session gives you.

## 6. Plan the features
Turn the `## Scope` table and the unticked checklist sections into an ordered list of features. Follow the order in `## Sequencing` in `phase.md`. For each feature, give:

- the slug, using the same kebab-case as `docs/features/<slug>/`
- the surfaces: API, shared, web, mobile, marketing
- its PostHog flag key from `packages/shared/src/featureFlags.ts`. Add the key there and in the PostHog UI before the feature ships
- what it depends on
- the criteria in `criteria.md` and the tests in `testing.md` it must pass

Mark features with no shared files as safe to build in parallel, in separate git worktrees.
**Gate:** show the plan. The user picks the feature to start with, or it's the second word of `$ARGUMENTS`.

## 7. Run each feature through the pipeline
Follow `.cursor/skills/feature-pipeline/SKILL.md` with these changes:

- **Research is already done.** Pass `market-research.md` and the decisions in `phase.md` to `product-designer` as the research handoffs. Run `market-researcher` and `practice-reviewer` only for open questions the phase docs don't answer.
- **Agents:** the pipeline's agents live in `.cursor/agents/<name>.md`. In Claude Code, start each one as a `general-purpose` Agent. Its prompt is that file's body, then the pipeline's prompt content. Keep each agent inside the directories its file allows.
- **Done means:** the feature's `criteria.md` items pass, and its `testing.md` tests exist and are green. Tick its `checklist.md` items as they land.
- Keep the pipeline's gates: questions, design approval, one retry on a failed check.

## 8. Skills to use along the way
Suggest each of these when its step comes up. Don't run them unasked.

| When | Skill |
| --- | --- |
| Each feature works end to end | `run`, then `simplify` |
| Before each PR | `code-review` (`high` for sync, billing or entitlement changes) |
| New routes or user data | `security-review` |
| New UI | `design:accessibility-review`, `design:ux-copy` |
| Flags and events | `posthog:instrument-feature-flags`, `posthog:instrument-product-analytics` |
| Exit gate dashboard | `posthog:modeling-activation-metrics`, `posthog:building-a-dashboard` |
| Flags at 100% | `posthog:cleaning-up-stale-feature-flags` |
| AI features (Claude API) | `claude-api` |
| Marketing and SEO pages | `marketing:seo-audit`, `marketing:content-creation` |

## Repo rules to keep in mind
- Follow `.cursor/rules/meal-diary-rules.mdc`. Use the Composition API, i18n for all text, daisyUI and Tailwind, and `handle*` names for event handlers.
- Schema changes apply through `sequelize.sync({ alter: true })` in `api/db/db.ts`. There are no migrations. New columns must be nullable or have a default.
- `PlanLimits` is copied in `api/constants/subscriptionPlans.ts`, `frontend/types/Entitlements.d.ts` and `apps/mobile/types/api.ts`. Change all three.
- The browser calls Nuxt server routes, which proxy to Express. Mobile calls Express directly.
- Diary edits go through the offline sync (`/meal-diaries/:id/daily-meals/sync`). New fields must be optional so older clients still sync.
- New family data goes in `dataExport.service.ts`.
- iOS is deferred. Don't plan iOS work unless the phase says so.
