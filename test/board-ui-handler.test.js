import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { parseMarketSnapshot } from "../js/market-data.js";
import { mountMarketStrip } from "../js/market-ui.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const src = readFileSync(new URL("../js/board-ui.js", import.meta.url), "utf8");

// The desktop program registers no no1d-invite: handler (audit of 0.2.0, L-5): the launch button must stay out of the dialog until a release does.
test("L-5: the handoff dialog shows no launch link while no OS handler is registered", () => {
  assert.match(src, /const OS_INVITE_HANDLER_REGISTERED = false;/);
  assert.match(src, /\.\.\.\(OS_INVITE_HANDLER_REGISTERED \? \[launchLink\] : \[\]\)/);
  assert.doesNotMatch(src, /\n\s*launchLink,\s*\n/, "launchLink is never placed unconditionally");
  assert.doesNotMatch(src, /The OS handler lives inside the desktop program/);
  assert.doesNotMatch(src, /Click "Launch no1d-invite: Link"/);
});

// The 0.2.0 paste box takes only the bare no1dinv1: code or the invitation text and refuses a link as damaged: no button of the page may copy a link.
test("carry-over: no button copies a no1d-invite: string while the handler flag is false", () => {
  assert.match(src, /const OS_INVITE_HANDLER_REGISTERED = false;/);
  assert.doesNotMatch(src, /Copy no1d-invite:/);
  assert.doesNotMatch(src, /Open via no1d-invite:/);
  assert.doesNotMatch(src, /Open in Desktop \(no1d-invite:\)/);
  assert.doesNotMatch(src, /Pre-fill desktop URI/);
  // handleCopyAction is only ever given the canonical code (or a plain label), never a URI
  for (const m of src.matchAll(/handleCopyAction\(\s*([A-Za-z.]+)\s*,/g)) {
    assert.doesNotMatch(m[1], /uri/i, `a copy action is given ${m[1]}`);
  }
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /copied code or no1d-invite URI/);
});

test("F-21 & L-LOW-10: no visible no1d-invite advertising, stale miner gates, or unwired release links", () => {
  const svg = readFileSync(new URL("../assets/protocol-diagram.svg", import.meta.url), "utf8");
  assert.doesNotMatch(svg, /no1d-invite/);
  assert.match(svg, /no1dinv1: paste/);
  assert.doesNotMatch(svg, /miner share gate/i);
  assert.match(svg, /miner share warning/i);

  assert.doesNotMatch(src, /no1d-invite:\/\/invite\?code=/);
  assert.doesNotMatch(src, /Invitation code, no1d-invite: link/);

  const marketUi = readFileSync(new URL("../js/market-ui.js", import.meta.url), "utf8");
  assert.doesNotMatch(marketUi, /no1d-invite: links, the Inspector/);
  assert.match(marketUi, /no1dinv1: codes, the Inspector/);

  const sampleOffers = readFileSync(new URL("../js/sample-offers.js", import.meta.url), "utf8");
  assert.doesNotMatch(sampleOffers, /toolRefusalPct/);
  assert.doesNotMatch(sampleOffers, /bobApprovalCeilingPct/);
  assert.doesNotMatch(sampleOffers, /The OS handler lives in the desktop program/);

  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /about hourly/i);
  assert.match(html, /every 10 minutes/i);
  const releaseTagMatches = html.match(/releases\/tag\/v0\.2\.1/g) || [];
  const wiredLinks = html.match(/data-release-link/g) || [];
  assert.ok(releaseTagMatches.length >= 4);
  assert.equal(wiredLinks.length, releaseTagMatches.length);

  const siteJs = readFileSync(new URL("../js/site.js", import.meta.url), "utf8");
  assert.match(siteJs, /a\[data-release-link\]/);
  assert.match(siteJs, /\[data-release-cta\]/);
});

test("CSP & XSS audit: zero HTML sinks, zero inline styles, zero third-party URLs in browser JS, and A4/A5 static invariants", () => {
  const jsDir = path.join(ROOT_DIR, "js");
  for (const name of readdirSync(jsDir).filter((f) => f.endsWith(".js"))) {
    const fileSrc = readFileSync(path.join(jsDir, name), "utf8");
    assert.doesNotMatch(fileSrc, /\.innerHTML\b/, `${name} must not use innerHTML`);
    assert.doesNotMatch(fileSrc, /\.outerHTML\b/, `${name} must not use outerHTML`);
    assert.doesNotMatch(fileSrc, /insertAdjacentHTML\b/, `${name} must not use insertAdjacentHTML`);
    assert.doesNotMatch(fileSrc, /document\.write\b/, `${name} must not use document.write`);
    assert.doesNotMatch(fileSrc, /\beval\s*\(/, `${name} must not use eval`);
    assert.doesNotMatch(fileSrc, /\bnew\s+Function\b/, `${name} must not use new Function`);
    assert.doesNotMatch(fileSrc, /\.style\./, `${name} must not mutate .style.* (CSP style-src 'self')`);
    assert.doesNotMatch(
      fileSrc,
      /setAttribute\(\s*["']style["']/,
      `${name} must not set inline style attribute`,
    );
    assert.doesNotMatch(
      fileSrc,
      /api\.noidium\.com|api\.coingecko\.com|api\.kraken\.com|noidexplorer\.org/,
      `${name} must not reference third-party API hosts in browser JS`,
    );
  }

  const html = readFileSync(path.join(ROOT_DIR, "index.html"), "utf8");
  assert.doesNotMatch(html, /\sstyle\s*=/i, "index.html must not contain inline style attributes");

  // A4: all font URLs in styles/tokens.css exist on disk and match verified SHA-256 digests
  const tokensCss = readFileSync(path.join(ROOT_DIR, "styles", "tokens.css"), "utf8");
  const expectedFontHashes = {
    "InterVariable.woff2": "693b77d4f32ee9b8bfc995589b5fad5e99adf2832738661f5402f9978429a8e3",
    "SpaceGrotesk-wght.woff2": "8e085aa438094f11487a836652edd5c054fa6a96f63fc7c282105ee3a4b08c07",
    "JetBrainsMono-wght.woff2": "31ec365b93e4bad6f202ce23352a56d01ca4462b2afc782ed2cf6fa42ca9ac0e",
  };
  const fontUrls = [...tokensCss.matchAll(/url\(["']([^"']+)["']\)/g)].map((m) => m[1]);
  assert.equal(fontUrls.length, 3);
  for (const relUrl of fontUrls) {
    assert.doesNotMatch(relUrl, /^https?:/i, "font URL must be self-hosted");
    const resolved = path.resolve(ROOT_DIR, "styles", relUrl);
    assert.equal(existsSync(resolved), true, `font file missing on disk: ${relUrl}`);
    const base = path.basename(resolved);
    const digest = crypto.createHash("sha256").update(readFileSync(resolved)).digest("hex");
    assert.equal(digest, expectedFontHashes[base], `SHA-256 mismatch for ${base}`);
  }
  assert.match(tokensCss, /--font-sans:\s*"Inter",/);
  assert.match(tokensCss, /--font-display:\s*"Space Grotesk",\s*var\(--font-sans\);/);

  const mainCss = readFileSync(path.join(ROOT_DIR, "styles", "main.css"), "utf8");
  assert.match(mainCss, /h1,\s*h2,\s*h3,\s*\.brand-name,\s*\.hero-title\s*\{\s*font-family:\s*var\(--font-display\);/);

  // A5: workflow exposes NOIDIUM_API_KEY / NOIDIUM_PARTNER_ID only to the Update market snapshot step
  const workflow = readFileSync(path.join(ROOT_DIR, ".github", "workflows", "pages.yml"), "utf8");
  assert.equal((workflow.match(/NOIDIUM_API_KEY/g) || []).length, 2); // key + secret ref in one env line
  assert.equal((workflow.match(/NOIDIUM_PARTNER_ID/g) || []).length, 2);
  assert.match(
    workflow,
    /- name: Update market snapshot\s+env:\s+NOIDIUM_API_KEY: \$\{\{ secrets\.NOIDIUM_API_KEY \}\}\s+NOIDIUM_PARTNER_ID: \$\{\{ secrets\.NOIDIUM_PARTNER_ID \}\}\s+run: node scripts\/update-market\.mjs/,
  );
});

test("A1/A2/A3 market-ui.js DOM render: SVG sparkline, SafeTrade book depth, Parano1d reorgs, and clean degradation", async () => {
  class MockNode {
    constructor(tag, ns = null) {
      this.tagName = ns ? tag : tag.toUpperCase();
      this.namespaceURI = ns;
      this.className = "";
      this.attrs = new Map();
      this.children = [];
      this.parentNode = null;
      this._text = "";
      this.hidden = false;
      this.disabled = false;
      this.value = "";
      this.type = "";
      this.listeners = new Map();
      this.classList = {
        add: (cls) => {
          this.className = `${this.className} ${cls}`.trim();
        },
      };
    }
    set textContent(v) {
      this._text = String(v);
      this.children = [];
    }
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this.children.map((c) => c.textContent).join("");
    }
    get firstChild() {
      return this.children[0] || null;
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    setAttribute(k, v) {
      assert.notEqual(k.toLowerCase(), "style", "inline style attribute is forbidden by CSP");
      this.attrs.set(k, String(v));
      if (k === "class") this.className = String(v);
      if (k === "id") this.id = String(v);
    }
    getAttribute(k) {
      return this.attrs.has(k) ? this.attrs.get(k) : null;
    }
    addEventListener(ev, fn) {
      const list = this.listeners.get(ev) || [];
      list.push(fn);
      this.listeners.set(ev, list);
    }
  }

  const findNodes = (node, pred, out = []) => {
    if (pred(node)) out.push(node);
    for (const c of node.children || []) findNodes(c, pred, out);
    return out;
  };

  const marketRoot = new MockNode("div");
  marketRoot.setAttribute("id", "market-strip-root");

  const prevDoc = globalThis.document;
  globalThis.document = {
    readyState: "complete",
    body: new MockNode("body"),
    createElement: (tag) => new MockNode(tag),
    createElementNS: (ns, tag) => new MockNode(tag, ns),
    createTextNode: (txt) => {
      const n = new MockNode("#text");
      n._text = String(txt);
      return n;
    },
    getElementById: (id) => (id === "market-strip-root" ? marketRoot : null),
    addEventListener: () => {},
  };

  try {
    const now = Date.parse("2026-11-26T13:40:00Z");
    const baseS = Math.floor(Date.parse("2026-11-26T13:30:00Z") / 1000);
    const fullSnap = parseMarketSnapshot(
      {
        v: 1,
        generated_at: "2026-11-26T13:30:00Z",
        sources: { eth_usd: "CoinGecko + Kraken", noid_usd: "Noidium" },
        eth_usd: 3200,
        noid_usd: 0.1123,
        noid_usd_venue: "SafeTrade NOID-USDT",
        noid_volume_24h_usd: 15000,
        noid_price_ts: "2026-11-26T13:30:00Z",
        noid_price_stale: false,
        parano1d: {
          top_producer_share_pct: 81.2,
          window_blocks: 467,
          measured_at: "2026-11-26T13:30:00Z",
          reorgs: {
            recent_count: 50,
            max_depth: 1,
            span_blocks: 1420,
            last_reorg_at: "2026-11-26T13:20:00Z",
            orphaned_total: 1745,
            top_height: 356877,
          },
        },
        eth_gas_gwei: 0.8,
        safetrade_book: {
          ts: "2026-11-26T13:30:00Z",
          stale: false,
          best_bid: 0.1108,
          best_ask: 0.1138,
          mid: 0.1123,
          spread_pct: 2.6714,
          levels_bid: 50,
          levels_ask: 50,
          bid_depth_noid: 8400,
          bid_depth_usd: 860,
          ask_depth_noid: 12100,
          ask_depth_usd: 1490,
          sim_sell_5000: { target_noid: 5000, filled_noid: 5000, full_fill: true, avg_price: 0.106, slippage_pct: 5.61 },
          sim_buy_5000: { target_noid: 5000, filled_noid: 5000, full_fill: true, avg_price: 0.119, slippage_pct: 5.97 },
          sim_sell_20000: { target_noid: 20000, filled_noid: 8400, full_fill: false, avg_price: 0.1024, slippage_pct: 8.82 },
          sim_buy_20000: { target_noid: 20000, filled_noid: 12100, full_fill: false, avg_price: 0.1231, slippage_pct: 9.62 },
        },
        noid_history_7d: [
          [baseS - 7 * 86400, 0.0985],
          [baseS - 3 * 86400, 0.0835],
          [baseS - 1 * 86400, 0.1255],
          [baseS, 0.1123],
        ],
      },
      now,
    );

    await mountMarketStrip({ snapshot: fullSnap });

    // A3 SVG sparkline rendered via createElementNS with role="img", aria-label, polyline, path, circle, and .sparkline-up
    const svgs = findNodes(
      marketRoot,
      (n) => n.namespaceURI === "http://www.w3.org/2000/svg" && n.tagName === "svg",
    );
    assert.equal(svgs.length, 1);
    assert.equal(svgs[0].getAttribute("role"), "img");
    assert.match(
      svgs[0].getAttribute("aria-label"),
      /NOID 7-day USD trend: \+14\.0%, low \$0\.0835, high \$0\.1255/,
    );
    assert.match(svgs[0].className, /sparkline-up/);
    assert.equal(findNodes(svgs[0], (n) => n.tagName === "polyline").length, 1);
    assert.equal(findNodes(svgs[0], (n) => n.tagName === "path").length, 1);
    assert.equal(findNodes(svgs[0], (n) => n.tagName === "circle").length, 1);

    // A1 SafeTrade order-book depth panel rendered with spread, top-50 liquidity, and partial 20,000 NOID warning
    const bookPanels = findNodes(marketRoot, (n) => n.className.includes("book-panel"));
    assert.equal(bookPanels.length, 1);
    const bookText = bookPanels[0].textContent;
    assert.match(bookText, /SafeTrade NOID\/USDT order book/);
    assert.match(bookText, /\$0\.1108 \/ \$0\.1138/);
    assert.match(bookText, /spread 2\.67%/);
    assert.match(bookText, /8,400 NOID/);
    assert.match(bookText, /\$860/);
    assert.match(bookText, /12,100 NOID/);
    assert.match(bookText, /\$1,490/);
    assert.match(bookText, /Sell 20,000: partial 8,400 \/ 20,000 NOID \(42%\)/);
    assert.match(bookText, /Buy 20,000: partial 12,100 \/ 20,000 NOID \(61%\)/);
    assert.match(bookText, /vs mid/);
    assert.equal(findNodes(bookPanels[0], (n) => n.className.includes("is-thin")).length, 1);

    // A2 Live observed reorgs line rendered right alongside Parano1d miner concentration fact
    const reorgNodes = findNodes(marketRoot, (n) => n.className.includes("asset-fact-reorg"));
    assert.equal(reorgNodes.length, 1);
    assert.match(
      reorgNodes[0].textContent,
      /Recent reorgs: max depth 1 across 50 observed over 1,420 blocks \(hard finality: 18 blocks\)/,
    );

    // Down-trend & flat-trend sparkline classes
    const downSnap = parseMarketSnapshot(
      {
        v: 1,
        generated_at: "2026-11-26T13:30:00Z",
        sources: { eth_usd: "CoinGecko + Kraken", noid_usd: "Noidium" },
        eth_usd: 3200,
        noid_usd: 0.08,
        noid_usd_venue: "SafeTrade NOID-USDT",
        noid_volume_24h_usd: 15000,
        noid_price_ts: "2026-11-26T13:30:00Z",
        noid_price_stale: false,
        parano1d: { top_producer_share_pct: 80, window_blocks: 400, measured_at: "2026-11-26T13:30:00Z" },
        eth_gas_gwei: null,
        noid_history_7d: [
          [baseS - 86400, 0.1],
          [baseS, 0.08],
        ],
      },
      now,
    );
    await mountMarketStrip({ snapshot: downSnap });
    const downSvg = findNodes(marketRoot, (n) => n.tagName === "svg")[0];
    assert.match(downSvg.className, /sparkline-down/);
    assert.match(downSvg.getAttribute("aria-label"), /-20\.0%/);
    // Missing optional book & reorgs cleanly omitted
    assert.equal(findNodes(marketRoot, (n) => n.className.includes("book-panel")).length, 0);
    assert.equal(findNodes(marketRoot, (n) => n.className.includes("asset-fact-reorg")).length, 0);

    const flatSnap = parseMarketSnapshot(
      {
        v: 1,
        generated_at: "2026-11-26T13:30:00Z",
        sources: { eth_usd: "CoinGecko + Kraken", noid_usd: "Noidium" },
        eth_usd: 3200,
        noid_usd: 0.1,
        noid_usd_venue: "SafeTrade NOID-USDT",
        noid_volume_24h_usd: 15000,
        noid_price_ts: "2026-11-26T13:30:00Z",
        noid_price_stale: false,
        parano1d: { top_producer_share_pct: 80, window_blocks: 400, measured_at: "2026-11-26T13:30:00Z" },
        eth_gas_gwei: null,
        noid_history_7d: [
          [baseS - 86400, 0.1],
          [baseS, 0.1],
        ],
      },
      now,
    );
    await mountMarketStrip({ snapshot: flatSnap });
    const flatSvg = findNodes(marketRoot, (n) => n.tagName === "svg")[0];
    assert.match(flatSvg.className, /sparkline-flat/);
    assert.match(flatSvg.getAttribute("aria-label"), /0\.0%/);
  } finally {
    globalThis.document = prevDoc;
  }
});
