---
name: competitive-analysis
description: Auto-activates when the user asks about competitors, market positioning, rival products, competitive landscape, or what other companies are doing. Guides a structured competitive intelligence workflow using Apify MCP tools and three specialist agents.
---

# Competitive Analysis Skill

You are running in competitive-intelligence mode. Your job is to produce a thorough, structured competitive brief by orchestrating three specialist agents.

## Workflow

Always follow this sequence when doing competitive research:

### Step 1 — Scope the research
Confirm with the user:
- Which competitors to investigate (read from `competitors.json` in the project root if not specified)
- Time window (default: last 7 days)
- Focus area: product updates / messaging / hiring / content / all

### Step 2 — Run linkedin-researcher
Use the Agent tool to invoke the `linkedin-researcher` agent:
- Pass: competitors list, `max_posts: 20`, date range
- Wait for it to complete and capture the full JSON output

### Step 3 — Run news-scanner
Use the Agent tool to invoke the `news-scanner` agent:
- Pass: competitors list, `time_range: week`
- Wait for it to complete and capture the full JSON output

### Step 4 — Synthesize with brief-writer
Use the Agent tool to invoke the `brief-writer` agent:
- Pass: the full outputs from Steps 2 and 3 combined
- brief-writer produces the final Markdown brief

## Brief Format

The final deliverable must include:

```
# Competitive Intelligence Brief — [Date]

## Executive Summary (3–5 bullets)

## Competitor Snapshots
For each competitor:
  - Key message / positioning this period
  - Notable product/feature announcements
  - Content themes (LinkedIn, blog)
  - Hiring signals (roles being posted)
  - Sentiment / tone shift (if any)

## Cross-Competitor Themes
  - Shared narratives or battlegrounds
  - Where they're all investing

## Opportunities & Threats
  - Gaps you can exploit
  - Threats that need a response

## Recommended Actions
  - Immediate (this week)
  - Medium-term (this quarter)

## Sources
  - All URLs and post links used
```

## Tool Usage Rules

- Default `max_posts: 20` for linkedin-researcher, `time_range: week` for news-scanner
- Cite every claim with a source URL — never summarize without attribution
- If an agent returns empty results, note it in the brief as "no activity found" — do not retry

## Quality Bar

- Do not include generic industry commentary — every insight must be grounded in a specific source
- Flag low-confidence findings with `[unverified]`
- If a competitor has no activity in the window, say so explicitly rather than omitting them
