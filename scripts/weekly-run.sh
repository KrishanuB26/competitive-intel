#!/bin/bash
# Weekly competitive intel runner
# Runs every Monday at 9am via crontab

# Source zshrc to load env vars (cron doesn't load shell profile)
source ~/.zshrc 2>/dev/null || true

PROJECT_DIR="/Users/zeda/Desktop/MyProjects/Comp Intel - Plugin"
LOG_FILE="$PROJECT_DIR/scripts/run.log"
CLAUDE_BIN="/Users/zeda/.nvm/versions/node/v22.21.0/bin/claude"

# Rotate log — keep last 500 lines
if [ -f "$LOG_FILE" ]; then
  tail -500 "$LOG_FILE" > "$LOG_FILE.tmp" && mv "$LOG_FILE.tmp" "$LOG_FILE"
fi

echo "=== Intel run started: $(date) ===" >> "$LOG_FILE" 2>&1

cd "$PROJECT_DIR" && \
  "$CLAUDE_BIN" -p --dangerously-skip-permissions \
  "You are running an automated weekly competitive intelligence job. Do the following steps in order and do not stop until all are complete:

1. Read the file competitors.json in the current directory to get the competitor list.
2. For each competitor, call the linkedin-researcher agent with their linkedin URL and max_posts 20 for the last 7 days.
3. For each competitor, call the news-scanner agent with time_range week using check_sitemap and crawl_website.
4. Pass all outputs to the brief-writer agent to produce a full Markdown brief.
5. Call the send_email tool to email the brief to ${GMAIL_USER} with subject 'Competitive Intel Brief - $(date +%Y-%m-%d)'.
6. Print 'DONE' when complete.

This is an automated run. Do not ask any questions. Use all defaults. Complete all steps." \
  1>> "$LOG_FILE" 2>> "$LOG_FILE"

EXIT_CODE=$?
echo "=== Intel run finished: $(date) | exit code: $EXIT_CODE ===" >> "$LOG_FILE" 2>&1
