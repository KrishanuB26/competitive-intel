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
  "Run the full competitive intelligence pipeline: read competitors.json, run the linkedin-researcher agent for each competitor (last 7 days, max 20 posts, use the linkedin URL from competitors.json as the query), run the news-scanner agent for each competitor (time_range: week, use check_sitemap then crawl_website on recent URLs), pass all results to brief-writer to produce a Markdown brief, then send the brief via the send_email tool to ${GMAIL_USER}." \
  1>> "$LOG_FILE" 2>> "$LOG_FILE"

EXIT_CODE=$?
echo "=== Intel run finished: $(date) | exit code: $EXIT_CODE ===" >> "$LOG_FILE" 2>&1
