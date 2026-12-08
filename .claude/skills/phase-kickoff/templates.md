# Phase templates

Skeletons for `docs/roadmap/<phase>-phase/`. Replace every `<...>`. Delete any section that has nothing true to say. The Now phase folder is the worked example when it exists locally.

## phase.md
```markdown
# <Phase name> phase: <one-line theme>

## Goal
<What a family can do when this ships, in 2–3 sentences.> This is phase <n> of 3 in the [strategy doc](https://claude.ai/artifact/2RriMcpbbkvcZ88N5n1pLo). The next phase starts when the [exit gate](./criteria.md#exit-gate) is met.

## Scope
| # | Feature | Summary | Flag |
| --- | --- | --- | --- |
| 1 | <feature> | <one line> | `<flag_key>` or none |

## Decisions
### 1. <feature>
- <Data model: table, fields, types, defaults>
- <API: routes, validation, entitlements, SSE>
- <Web and mobile behaviour>
- <Billing: which plan gets it, and what happens on lapse>

## Sequencing
1. <first, and why>

## Out of scope
<comma-separated list>
```

## checklist.md
```markdown
# <Phase name> phase checklist

Tick items as they merge to `main`.

## <n>. <feature>
### API
- [ ] <task>
### Web
- [ ] <task>
### Mobile
- [ ] <task>

## Analytics (PostHog)
- [ ] `<event_name>` (`<props>`)
- [ ] Exit gate dashboard

## Release
- [ ] Internal groups for 1 week, then 25%, 50%, 100%
- [ ] Marketing and Play Store updates
```

## criteria.md
```markdown
# <Phase name> phase criteria

## Acceptance criteria
### <n>. <feature>
- <testable statement: given, when, then>

## Non-functional
- <performance, accessibility, copy, CI>

## Exit gate
Proposed targets, measured over 4 weeks after full rollout.

| Metric | Definition (PostHog) | Proposed target |
| --- | --- | --- |
| <metric> | <event or query> | <target> |

<What to do if the gate fails.>
```

## testing.md
```markdown
# <Phase name> phase testing

## Commands
<from AGENTS.md>

## Unit tests
| File | Cases |
| --- | --- |

## Cypress e2e
| Spec | Flow |
| --- | --- |

## Manual test matrix
| Scenario | Web | Android device | Android emulator |
| --- | --- | --- | --- |

## Regression risks
- <risk and how to cover it>
```

## market-research.md
```markdown
# Market research: context for the <phase name> phase

Research date: <YYYY-MM-DD>. <Note on how the sources were checked.>

## Positioning
## Competitors
| App | Best at | Price (reported) | Gap for UK families |
| --- | --- | --- | --- |
## Pain points and how this phase answers them
| Pain point (evidence link) | Feature |
| --- | --- |
## Pricing direction
## SEO hooks for mealdiary.co.uk
```
