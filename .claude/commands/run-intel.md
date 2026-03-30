---
name: run-intel
description: Triggers a full competitive intelligence cycle — scrapes LinkedIn, scans news, and produces a structured brief for all configured competitors.
---

Run a full competitive intelligence cycle.

## Steps

1. Read `competitors.json` from the project root. This file contains each competitor's `name`, `domain`, and `linkedin` URL. If the file is missing or empty, stop and tell the user to add competitors to `competitors.json` first.

2. Ask the user (or use defaults if running non-interactively):
   - Time window: last `[7 / 30 / 90]` days? (default: 7)
   - Focus: `all` / `product` / `content` / `hiring`? (default: all)
   - Output format: `markdown` / `clipboard`? (default: markdown)

3. Launch **linkedin-researcher** and **news-scanner** agents sequentially, passing:
   ```json
   {
     "competitors": "<array of competitor objects from competitors.json>",
     "time_range": "<chosen window>",
     "focus_areas": "<chosen focus>"
   }
   ```

4. Wait for both agents to complete. If either fails, note the failure and continue with partial data — do not abort.

5. Pass combined outputs to **brief-writer** with:
   ```json
   {
     "period": "<human-readable date range>",
     "linkedin_data": "<linkedin-researcher output>",
     "news_data": "<news-scanner output>",
     "user_context": "<optional — from config or user input>"
   }
   ```

6. Deliver the final brief:
   - `markdown`: Print to conversation
   - `clipboard`: Run `pbcopy` (macOS) to copy the brief to clipboard, then confirm to the user

7. Send the brief by email using the `send_email` tool:
   - Subject: `Competitive Intel Brief — [date]`
   - Body: the full Markdown brief wrapped in `<pre>` tags for readable formatting
   - Recipient: `GMAIL_USER` (sends to yourself)

8. Print a summary line: `Intel cycle complete — [N] competitors, [N] sources, emailed to [GMAIL_USER], [date]`

## Requirements

- `competitors.json` must exist in the project root with at least one entry
- `APIFY_TOKEN` must be set in the environment (used by the MCP server)
- `SERP_API_KEY` is optional — improves Google search quality if set

If `APIFY_TOKEN` is missing the MCP tools will fail. Tell the user:
> Add `export APIFY_TOKEN="your_token"` to your `~/.zshrc` and restart Claude Code.
