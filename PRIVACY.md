# Privacy Policy

**competitive-intel Claude Code Plugin**
Last updated: April 4, 2026

---

## Overview

competitive-intel is an open-source Claude Code plugin. This policy explains what data the plugin collects, how it is used, and where it goes.

---

## What data this plugin collects

### Data you provide
- **Competitor names, domains, and LinkedIn URLs** stored in `competitors.json` on your local machine
- **API credentials** (`APIFY_TOKEN`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`) stored in your local shell environment

### Data fetched during a run
- **LinkedIn posts** — publicly visible posts from company LinkedIn pages, fetched via Apify
- **Website content** — publicly accessible pages from competitor domains, fetched via Apify
- **Google search results** — public search results for competitor-related queries, fetched via Apify or SerpAPI
- **Sitemap entries** — publicly available `sitemap.xml` files from competitor domains

All data fetched is **publicly available** — the plugin does not access any private or authenticated content.

---

## Where data goes

| Data | Destination |
|---|---|
| Competitor queries | Sent to Apify's cloud infrastructure to run scraping actors |
| Search queries | Sent to Apify (Google Search Scraper) or SerpAPI |
| Generated brief | Stored locally in `output/` on your machine |
| Email | Sent via Gmail SMTP using your own Gmail account credentials |

**The plugin author (Krishanu Borah) has no access to your data.** All API calls go directly from your machine to the respective services (Apify, SerpAPI, Gmail) using your own credentials.

---

## Third-party services

This plugin uses the following third-party services. Each has its own privacy policy:

- **Apify** — [apify.com/privacy-policy](https://apify.com/privacy-policy) — processes scraping requests
- **SerpAPI** (optional) — [serpapi.com/privacy](https://serpapi.com/privacy) — processes Google search requests
- **Gmail / Google** — [policies.google.com/privacy](https://policies.google.com/privacy) — delivers the email brief

---

## Data storage

- **No data is stored by the plugin author** — there are no servers, databases, or analytics
- **Local storage only** — briefs are saved to `output/` on your own machine
- **Credentials** — stored in your local shell environment (`~/.zshrc`) and never transmitted to anyone other than the respective API provider

---

## Data retention

- Generated briefs are stored in `output/` until you delete them
- Apify stores run results in your Apify account's dataset storage per their retention policy
- No other data is retained by this plugin

---

## Your rights

Since this plugin stores no data centrally, there is nothing to request deletion of on our end. To remove all data:

1. Delete the `output/` directory on your machine
2. Remove your Apify API key from your Apify account settings
3. Revoke your Gmail App Password from your Google account settings
4. Uninstall the plugin: `claude plugin remove competitive-intel`

---

## Changes to this policy

Updates will be reflected in this file in the GitHub repository. Check the git history for changes.

---

## Contact

For questions, open an issue at [github.com/KrishanuB26/competitive-intel/issues](https://github.com/KrishanuB26/competitive-intel/issues).
