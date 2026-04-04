#!/usr/bin/env node
/**
 * Apify MCP Server
 * Exposes tools: linkedin_posts, crawl_website, check_sitemap, google_search, send_email
 * Reads APIFY_TOKEN, SERP_API_KEY, GMAIL_USER, GMAIL_APP_PASSWORD from environment.
 */

import { ApifyClient } from "apify-client";
import nodemailer from "nodemailer";

const client = new ApifyClient({ token: process.env.APIFY_TOKEN });

// Minimal MCP stdio transport — reads JSON-RPC from stdin, writes to stdout
import readline from "readline";

const rl = readline.createInterface({ input: process.stdin, terminal: false });

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

const TOOLS = {
  linkedin_posts: {
    description:
      "Scrape recent LinkedIn posts for a company or person. Returns an array of post objects with text, date, likes, and URL.",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "string",
          description: "Company name, LinkedIn URL, or search query",
        },
        max_posts: {
          type: "number",
          description: "Maximum posts to retrieve (default 20)",
          default: 20,
        },
      },
    },
  },
  crawl_website: {
    description:
      "Crawl a competitor website and extract text content from pages. Good for pricing pages, feature lists, and blog posts.",
    inputSchema: {
      type: "object",
      required: ["url"],
      properties: {
        url: {
          type: "string",
          description: "Starting URL to crawl",
        },
        max_pages: {
          type: "number",
          description: "Maximum pages to crawl (default 10)",
          default: 10,
        },
        include_patterns: {
          type: "array",
          items: { type: "string" },
          description:
            "URL path patterns to include (e.g. ['/blog', '/pricing'])",
        },
        published_after: {
          type: "string",
          description:
            "ISO date string — drop pages with a detected publish date older than this (e.g. '2026-03-22')",
        },
      },
    },
  },
  check_sitemap: {
    description:
      "Fetch a website's sitemap.xml and return URLs published or modified within a date window. Fast and cheap — no Apify actor needed. Use this before crawl_website to get a precise list of recent pages.",
    inputSchema: {
      type: "object",
      required: ["domain"],
      properties: {
        domain: {
          type: "string",
          description: "Root domain to check, e.g. 'salesforce.com' or 'https://salesforce.com'",
        },
        published_after: {
          type: "string",
          description: "ISO date string — only return URLs with lastmod on or after this date (e.g. '2026-03-22')",
        },
        max_urls: {
          type: "number",
          description: "Maximum URLs to return (default 20)",
          default: 20,
        },
      },
    },
  },
  send_email: {
    description:
      "Send the competitive intelligence brief to an email address via Gmail. Reads GMAIL_USER and GMAIL_APP_PASSWORD from environment.",
    inputSchema: {
      type: "object",
      required: ["subject", "body"],
      properties: {
        subject: {
          type: "string",
          description: "Email subject line",
        },
        body: {
          type: "string",
          description: "Email body — plain text or HTML",
        },
        to: {
          type: "string",
          description: "Recipient email address. Defaults to GMAIL_USER (send to yourself) if not specified.",
        },
      },
    },
  },
  google_search: {
    description:
      "Run a Google search and return organic results with title, URL, and snippet.",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: {
          type: "string",
          description: "Search query string",
        },
        num_results: {
          type: "number",
          description: "Number of results to return (default 10)",
          default: 10,
        },
        time_range: {
          type: "string",
          enum: ["day", "week", "month", "year", "any"],
          description: "Restrict results to a time window",
          default: "any",
        },
      },
    },
  },
};

async function callTool(name, args) {
  switch (name) {
    case "linkedin_posts": {
      // Actor: harvestapi/linkedin-company-posts (no cookies required)
      // Input: companyUrls (array of LinkedIn company page URLs), maxPosts
      const run = await client.actor("harvestapi/linkedin-company-posts").call(
        {
          companyUrls: [args.query],
          maxPosts: args.max_posts ?? 20,
        },
        { waitSecs: 120 }
      );
      const { items } = await client.dataset(run.defaultDatasetId).listItems();
      return items.map((p) => ({
        text: p.content ?? "",
        date: p.postedAt?.date ?? p.postedAt ?? null,
        likes: p.engagement?.numLikes ?? p.reactions?.length ?? 0,
        url: p.linkedinUrl ?? null,
        author: p.author?.name ?? null,
      }));
    }

    case "crawl_website": {
      const run = await client.actor("apify/website-content-crawler").call(
        {
          startUrls: [{ url: args.url }],
          maxCrawlPages: args.max_pages ?? 10,
          ...(args.include_patterns?.length
            ? { globs: args.include_patterns.map((p) => ({ glob: `**${p}**` })) }
            : {}),
        },
        { waitSecs: 180 }
      );
      const { items } = await client.dataset(run.defaultDatasetId).listItems();
      const cutoff = args.published_after ? new Date(args.published_after) : null;
      return items
        .filter((p) => {
          if (!cutoff) return true;
          // Check common date fields the crawler returns in page metadata
          const raw = p.metadata?.datePublished ?? p.metadata?.dateModified ?? null;
          if (!raw) return true; // no date detectable — keep the page
          return new Date(raw) >= cutoff;
        })
        .map((p) => ({
          url: p.url,
          title: p.metadata?.title ?? null,
          publishedAt: p.metadata?.datePublished ?? p.metadata?.dateModified ?? null,
          text: p.text ?? p.markdown ?? "",
        }));
    }

    case "check_sitemap": {
      const domain = args.domain.startsWith("http")
        ? args.domain.replace(/\/$/, "")
        : `https://${args.domain}`;
      const cutoff = args.published_after ? new Date(args.published_after) : null;
      const maxUrls = args.max_urls ?? 20;

      // Fetch and parse a single sitemap XML string into URL entries
      async function parseSitemap(url) {
        const res = await fetch(url, {
          headers: { "User-Agent": "competitive-intel-bot/1.0" },
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) throw new Error(`Failed to fetch sitemap: ${res.status} ${url}`);
        return await res.text();
      }

      function extractTags(xml, tag) {
        const results = [];
        const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi");
        let m;
        while ((m = re.exec(xml)) !== null) results.push(m[1].trim());
        return results;
      }

      function extractUrls(xml) {
        // Each <url> block contains <loc> and optionally <lastmod>
        const entries = [];
        const urlBlocks = xml.match(/<url[\s>][\s\S]*?<\/url>/gi) ?? [];
        for (const block of urlBlocks) {
          const loc = extractTags(block, "loc")[0] ?? null;
          const lastmod = extractTags(block, "lastmod")[0] ?? null;
          if (loc) entries.push({ url: loc, lastmod: lastmod ?? null });
        }
        return entries;
      }

      // Try common sitemap locations
      const candidates = [
        `${domain}/sitemap.xml`,
        `${domain}/sitemap_index.xml`,
        `${domain}/sitemap/sitemap.xml`,
      ];

      let allEntries = [];

      for (const candidate of candidates) {
        try {
          const xml = await parseSitemap(candidate);

          // Sitemap index — contains pointers to sub-sitemaps
          const subSitemaps = extractTags(xml, "loc").filter((u) =>
            u.includes("sitemap") && u.endsWith(".xml")
          );

          if (subSitemaps.length > 0) {
            // Fetch sub-sitemaps in parallel, cap at 5 to avoid overload
            const fetches = await Promise.allSettled(
              subSitemaps.slice(0, 5).map((u) => parseSitemap(u))
            );
            for (const r of fetches) {
              if (r.status === "fulfilled") allEntries.push(...extractUrls(r.value));
            }
          } else {
            allEntries.push(...extractUrls(xml));
          }

          if (allEntries.length > 0) break; // found a working sitemap
        } catch {
          continue; // try next candidate
        }
      }

      if (allEntries.length === 0) {
        return { error: "No sitemap found or sitemap contains no URLs", tried: candidates };
      }

      // Filter by date if cutoff provided
      const filtered = cutoff
        ? allEntries.filter((e) => {
            if (!e.lastmod) return false; // no date — exclude (sitemaps are reliable for dates)
            return new Date(e.lastmod) >= cutoff;
          })
        : allEntries;

      // Sort newest first, cap at maxUrls
      filtered.sort((a, b) => {
        if (!a.lastmod) return 1;
        if (!b.lastmod) return -1;
        return new Date(b.lastmod) - new Date(a.lastmod);
      });

      return filtered.slice(0, maxUrls);
    }

    case "send_email": {
      const gmailUser = process.env.GMAIL_USER;
      const gmailPass = process.env.GMAIL_APP_PASSWORD;
      if (!gmailUser || !gmailPass) {
        throw new Error("GMAIL_USER and GMAIL_APP_PASSWORD must be set in environment.");
      }

      function markdownToHtml(md) {
        const lines = md.split("\n");
        let html = "";
        let inUl = false;
        let inOl = false;

        const closeList = () => {
          if (inUl) { html += "</ul>"; inUl = false; }
          if (inOl) { html += "</ol>"; inOl = false; }
        };

        const inline = (t) => t
          .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
          .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
          .replace(/\*(.+?)\*/g, "<em>$1</em>")
          .replace(/`(.+?)`/g, '<code style="background:#f0f0f0;padding:2px 5px;border-radius:3px;font-size:12px">$1</code>')
          .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" style="color:#2563eb;text-decoration:none">$1</a>')
          .replace(/(^|[\s])(https?:\/\/[^\s<]+)/g, '$1<a href="$2" style="color:#2563eb;text-decoration:none">$2</a>');

        for (const raw of lines) {
          const line = raw.trimEnd();

          if (/^# /.test(line)) {
            closeList();
            html += `<h1 style="font-size:22px;font-weight:700;color:#111827;margin:0 0 4px 0;padding-bottom:12px;border-bottom:2px solid #2563eb">${inline(line.slice(2))}</h1>`;
          } else if (/^## /.test(line)) {
            closeList();
            html += `<h2 style="font-size:13px;font-weight:700;color:#2563eb;text-transform:uppercase;letter-spacing:0.08em;margin:28px 0 10px 0">${inline(line.slice(3))}</h2>`;
          } else if (/^### /.test(line)) {
            closeList();
            html += `<h3 style="font-size:15px;font-weight:600;color:#111827;margin:18px 0 6px 0">${inline(line.slice(4))}</h3>`;
          } else if (/^---$/.test(line)) {
            closeList();
            html += `<hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0">`;
          } else if (/^> /.test(line)) {
            closeList();
            html += `<blockquote style="margin:12px 0;padding:10px 16px;background:#eff6ff;border-left:4px solid #2563eb;border-radius:0 6px 6px 0;color:#374151;font-style:italic">${inline(line.slice(2))}</blockquote>`;
          } else if (/^- \[ \] /.test(line)) {
            if (!inUl) { html += `<ul style="list-style:none;padding:0;margin:8px 0">`; inUl = true; }
            html += `<li style="margin:6px 0;padding:6px 10px;background:#f9fafb;border-radius:5px">☐ ${inline(line.slice(6))}</li>`;
          } else if (/^- /.test(line)) {
            if (!inUl) { html += `<ul style="margin:8px 0 8px 20px;padding:0">`; inUl = true; }
            html += `<li style="margin:5px 0;color:#374151">${inline(line.slice(2))}</li>`;
          } else if (/^\d+\. /.test(line)) {
            if (!inOl) { html += `<ol style="margin:8px 0 8px 20px;padding:0">`; inOl = true; }
            html += `<li style="margin:5px 0;color:#374151">${inline(line.replace(/^\d+\. /, ""))}</li>`;
          } else if (line.trim() === "") {
            closeList();
          } else {
            closeList();
            html += `<p style="margin:8px 0;color:#374151;line-height:1.65">${inline(line)}</p>`;
          }
        }
        closeList();
        return html;
      }

      const date = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
      const content = markdownToHtml(args.body);

      const styledHtml = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 16px">
    <tr><td align="center">
      <table width="100%" style="max-width:680px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.08)">

        <!-- Header -->
        <tr><td style="background:linear-gradient(135deg,#1e40af 0%,#2563eb 100%);padding:32px 36px">
          <p style="margin:0 0 4px 0;font-size:11px;font-weight:600;color:rgba(255,255,255,0.65);text-transform:uppercase;letter-spacing:0.1em">Weekly Report</p>
          <h1 style="margin:0 0 12px 0;font-size:24px;font-weight:700;color:#ffffff;line-height:1.2">${args.subject}</h1>
          <table cellpadding="0" cellspacing="0"><tr>
            <td style="background:rgba(255,255,255,0.15);border-radius:20px;padding:4px 12px;margin-right:8px">
              <span style="font-size:12px;color:rgba(255,255,255,0.9)">📅 ${date}</span>
            </td>
            <td width="8"></td>
            <td style="background:rgba(255,255,255,0.15);border-radius:20px;padding:4px 12px">
              <span style="font-size:12px;color:rgba(255,255,255,0.9)">🤖 competitive-intel plugin</span>
            </td>
          </tr></table>
        </td></tr>

        <!-- Body -->
        <tr><td style="padding:32px 36px">
          ${content}
        </td></tr>

        <!-- Footer -->
        <tr><td style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:20px 36px">
          <table width="100%" cellpadding="0" cellspacing="0"><tr>
            <td>
              <p style="margin:0;font-size:12px;color:#9ca3af">Sent automatically every Monday 9am IST</p>
              <p style="margin:4px 0 0 0;font-size:12px;color:#9ca3af">
                <a href="https://github.com/KrishanuB26/competitive-intel" style="color:#2563eb;text-decoration:none">github.com/KrishanuB26/competitive-intel</a>
              </p>
            </td>
            <td align="right">
              <span style="font-size:20px">📊</span>
            </td>
          </tr></table>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;

      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: { user: gmailUser, pass: gmailPass },
      });
      await transporter.sendMail({
        from: `"Competitive Intel" <${gmailUser}>`,
        to: args.to ?? gmailUser,
        subject: args.subject,
        html: styledHtml,
      });
      return { sent: true, to: args.to ?? gmailUser };
    }

    case "google_search": {
      // Use SerpAPI if key is available, otherwise fall back to Apify Google scraper
      const serpKey = process.env.SERP_API_KEY;
      if (serpKey) {
        const params = new URLSearchParams({
          q: args.query,
          num: String(args.num_results ?? 10),
          api_key: serpKey,
          ...(args.time_range && args.time_range !== "any"
            ? { tbs: `qdr:${args.time_range[0]}` }
            : {}),
        });
        const res = await fetch(`https://serpapi.com/search.json?${params}`);
        const data = await res.json();
        return (data.organic_results ?? []).map((r) => ({
          title: r.title,
          url: r.link,
          snippet: r.snippet,
          date: r.date ?? null,
        }));
      }

      // Fallback: Apify Google Search Scraper
      const run = await client.actor("apify/google-search-scraper").call(
        {
          queries: args.query,
          maxPagesPerQuery: 1,
          resultsPerPage: args.num_results ?? 10,
        },
        { waitSecs: 60 }
      );
      const { items } = await client.dataset(run.defaultDatasetId).listItems();
      return (items[0]?.organicResults ?? []).map((r) => ({
        title: r.title,
        url: r.url,
        snippet: r.description,
        date: r.date ?? null,
      }));
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// JSON-RPC message handler
rl.on("line", async (line) => {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }

  const { id, method, params } = msg;

  // Notifications have no id — never send a response to them
  if (id === undefined || id === null) return;

  try {
    if (method === "initialize") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          serverInfo: { name: "competitive-intel-apify", version: "0.1.0" },
          capabilities: { tools: {} },
        },
      });
    } else if (method === "tools/list") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          tools: Object.entries(TOOLS).map(([name, def]) => ({
            name,
            ...def,
          })),
        },
      });
    } else if (method === "tools/call") {
      const { name, arguments: args } = params;
      const result = await callTool(name, args);
      send({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        },
      });
    } else {
      send({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
    }
  } catch (err) {
    const message = String(err?.message ?? err).slice(0, 500);
    send({
      jsonrpc: "2.0",
      id,
      error: { code: -32603, message },
    });
  }
});
