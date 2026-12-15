import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// The site is several plain pages with no build step, so the header, footer and security
// settings are copied into each page. These tests are what keeps the copies the same.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(ROOT, rel), "utf8");

const SITE_PAGES = ["index.html", "how-it-works.html", "post-an-offer.html", "rates.html", "limits.html", "yellowpaper.html", "download.html", "donations.html"];
const OTHER_PAGES = ["explorer.html", "offer.html"];
const ALL_PAGES = [...SITE_PAGES, ...OTHER_PAGES];
const NAV_TARGETS = ["index.html", "how-it-works.html", "post-an-offer.html", "rates.html", "limits.html", "yellowpaper.html", "download.html", "explorer.html", "donations.html"];

const EXPECTED_SCRIPTS = {
  "index.html": ["./js/site.js", "./js/board-ui.js"],
  "how-it-works.html": ["./js/site.js"],
  "post-an-offer.html": ["./js/site.js"],
  "rates.html": ["./js/site.js", "./js/market-ui.js"],
  "limits.html": ["./js/site.js"],
  "yellowpaper.html": ["./js/site.js"],
  "download.html": ["./js/site.js"],
  "donations.html": ["./js/site.js"],
  "explorer.html": ["./js/explorer-ui.js"],
  "offer.html": ["./js/offer-ui.js"],
};

const csp = (html) => html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/)?.[1];
const block = (html, tag) => html.match(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`))?.[0];
// the page you are on is marked in the nav; nothing else may differ between pages
const unmarked = (s) => s.replace(/ is-active/g, "").replace(/ aria-current="page"/g, "");
const ids = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

test("every page keeps the strict security settings: one CSP, no inline script or style, only own scripts", () => {
  const indexCsp = csp(read("index.html"));
  assert.ok(indexCsp && indexCsp.includes("default-src 'none'") && indexCsp.includes("script-src 'self'"));
  for (const name of ALL_PAGES) {
    const html = read(name);
    assert.ok(csp(html), `${name} has a CSP meta tag`);
    if (SITE_PAGES.includes(name)) assert.equal(csp(html), indexCsp, `${name} has the same CSP as the home page`);
    assert.doesNotMatch(html, /\sstyle\s*=/i, `${name}: no inline style attribute`);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, `${name}: no inline event handler`);
    assert.doesNotMatch(html, /<style\b/i, `${name}: no style element`);
    assert.doesNotMatch(html, /<script\b(?![^>]*\bsrc=)/i, `${name}: no inline script`);
    assert.doesNotMatch(html, /javascript:/i, `${name}: no javascript: address`);
    const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(scripts, EXPECTED_SCRIPTS[name], `${name}: the scripts it loads`);
    for (const s of scripts) assert.ok(existsSync(path.join(ROOT, s)), `${name}: ${s} exists`);
    // main.css keeps the page hidden until a script sets data-frame-check, so each page must load one that does
    assert.ok(scripts.some((s) => /site\.js|explorer-ui\.js|offer-ui\.js/.test(s)), `${name}: a frame-check script is loaded`);
  }
});

test("the CSP of the pages that talk to nothing but this site allows no outside host", () => {
  const c = csp(read("index.html"));
  assert.match(c, /connect-src 'self'/);
  assert.doesNotMatch(c, /https?:|\*/);
});

test("the header and the footer are the same on every page except which link is marked", () => {
  const header = unmarked(block(read("index.html"), "header"));
  const footer = block(read("index.html"), "footer");
  assert.ok(header && footer);
  for (const name of SITE_PAGES) {
    const html = read(name);
    assert.equal(unmarked(block(html, "header")), header, `${name}: header`);
    assert.equal(block(html, "footer"), footer, `${name}: footer`);
  }
  // the page you are on is the one link marked in the menu
  for (const name of SITE_PAGES) {
    const marked = [...block(read(name), "header").matchAll(/<a class="nav-link is-active" href="\.\/([^"]+)" aria-current="page">/g)].map((m) => m[1]);
    assert.deepEqual(marked, [name], `${name}: marks itself in the menu`);
  }
});

test("explorer.html and offer.html reach every other page from their menu", () => {
  for (const name of OTHER_PAGES) {
    const html = read(name);
    const nav = html.match(/<nav class="(?:explorer|offer)-nav"[\s\S]*?<\/nav>/)?.[0];
    assert.ok(nav, `${name}: has the menu`);
    const hrefs = [...nav.matchAll(/href="\.\/([^"#]+)"/g)].map((m) => m[1]);
    assert.deepEqual(hrefs, NAV_TARGETS, `${name}: menu order and targets`);
  }
});

test("every page has a title, a description, a canonical address of its own, one h1 and a skip link that lands", () => {
  const titles = new Set();
  for (const name of ALL_PAGES) {
    const html = read(name);
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    assert.ok(title, `${name}: title`);
    assert.ok(!titles.has(title), `${name}: title is not used by another page`);
    titles.add(title);
    assert.match(html, /<meta name="description" content="[^"]{20,}">/, `${name}: description`);
    const want = name === "index.html" ? "https://no1dswap.github.io/" : `https://no1dswap.github.io/${name}`;
    assert.ok(html.includes(`<link rel="canonical" href="${want}">`), `${name}: canonical`);
    assert.equal((html.match(/<h1\b/g) || []).length, 1, `${name}: exactly one h1`);
    assert.ok(html.includes('href="#main-content"') && ids(html).has("main-content"), `${name}: skip link target`);
  }
});

test("every link inside the site goes to a page that exists, and to a place on it that exists", () => {
  const pageIds = Object.fromEntries(ALL_PAGES.map((n) => [n, ids(read(n))]));
  for (const name of ALL_PAGES) {
    const html = read(name);
    for (const m of html.matchAll(/\shref="([^"]+)"/g)) {
      const href = m[1];
      if (/^(https?:|mailto:)/.test(href)) continue;
      if (href.startsWith("#")) {
        assert.ok(pageIds[name].has(href.slice(1)), `${name}: ${href} is on the page`);
        continue;
      }
      const m2 = href.match(/^\.\/([^#]+)(?:#(.*))?$/);
      assert.ok(m2, `${name}: odd link ${href}`);
      if (/\.(css|svg|png|woff2)$/.test(m2[1])) {
        assert.ok(existsSync(path.join(ROOT, m2[1])), `${name}: ${href} exists`);
        continue;
      }
      assert.ok(ALL_PAGES.includes(m2[1]), `${name}: ${href} goes to a page of the site`);
      if (m2[2]) assert.ok(pageIds[m2[1]].has(m2[2]), `${name}: ${href} lands on something`);
    }
  }
});

test("old one-page links such as /#download are sent to the page that now holds that part", () => {
  const js = read("js/site.js").replace(/\r\n/g, "\n");
  const table = js.match(/const MOVED_SECTIONS = Object\.freeze\(\{([\s\S]*?)\}\);/)?.[1];
  assert.ok(table, "the table of moved sections is there");
  const moved = [...table.matchAll(/"#([a-z-]+)":\s*"\.\/([^"#]+)(?:#([^"]+))?"/g)].map((m) => ({ id: m[1], page: m[2], frag: m[3] }));
  assert.deepEqual(moved.map((m) => m.id).sort(), ["contracts", "download", "how-it-works", "limits", "market", "post-an-offer", "why-desktop"]);
  const home = ids(read("index.html"));
  for (const { id, page, frag } of moved) {
    assert.ok(existsSync(path.join(ROOT, page)), `${id}: ${page} exists`);
    assert.ok(ids(read(page)).has(frag || id) || (!frag && ids(read(page)).size > 0), `${id}: lands on ${page}`);
    assert.ok(!home.has(id), `${id} is no longer on the home page, so the redirect hides nothing`);
  }
  // only the home page redirects, and the hash is looked up in the table, never copied
  assert.match(js, /test\(window\.location\.pathname\)\) return;/);
  assert.match(js, /Object\.hasOwn\(MOVED_SECTIONS, window\.location\.hash\)/);
  assert.doesNotMatch(js, /location\.(?:replace|assign)\([^)]*location\.hash/);
});

test("the home page still holds the offers board, because the desktop program tells people to look there", () => {
  const home = read("index.html");
  assert.ok(home.includes('id="bulletin-board"') && home.includes('id="bulletin-board-root"') && home.includes('id="invite-tool-root"'));
  assert.match(read("scripts/offer-alert-bot.mjs"), /BOARD_URL = "https:\/\/no1dswap\.github\.io\/#bulletin-board"/);
});
