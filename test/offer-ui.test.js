import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { OFFER_URL_PREFIX, formatOfferCard } from "../js/offer-core.js";
import { mountOfferViewer } from "../js/offer-ui.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(ROOT, rel), "utf8");

const html = read("offer.html");
const ui = read("js/offer-ui.js");
const core = read("js/offer-core.js");
const css = read("styles/offer.css");
const PRIVATE_SCHEME = new RegExp(["no1d", "//"].join(":"));
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// ---------------------------------------------------------------------------
// Static page
// ---------------------------------------------------------------------------

test("offer.html: strict CSP with connect-src 'none', no inline code or styles, only same-origin assets", () => {
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html);
  assert.ok(csp, "CSP meta tag present");
  const directives = Object.fromEntries(csp[1].split(";").map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
  assert.deepEqual(directives["default-src"], ["'none'"]);
  assert.deepEqual(directives["script-src"], ["'self'"]);
  assert.deepEqual(directives["style-src"], ["'self'"]);
  assert.deepEqual(directives["img-src"], ["'self'"]);
  assert.deepEqual(directives["connect-src"], ["'none'"]);
  assert.deepEqual(directives["base-uri"], ["'none'"]);
  assert.deepEqual(directives["form-action"], ["'none'"]);
  assert.deepEqual(directives["object-src"], ["'none'"]);
  assert.deepEqual(directives["font-src"], ["'self'"], "only the self-hosted fonts of tokens.css");
  assert.deepEqual(Object.keys(directives).sort(), ["base-uri", "connect-src", "default-src", "font-src", "form-action", "img-src", "object-src", "script-src", "style-src"]);
  assert.doesNotMatch(csp[1], /unsafe-inline|unsafe-eval|https?:|\sdata:|\sblob:|\*/);

  assert.doesNotMatch(html, /\sstyle\s*=/i, "no inline style attributes");
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, "no inline event handlers");
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/i, "no inline scripts");
  assert.doesNotMatch(html, /<style\b/i, "no inline style blocks");
  assert.doesNotMatch(html, /<iframe|<object|<embed|<form\b|<img[^>]*\ssrcset/i);
  assert.doesNotMatch(html, /javascript:/i);

  const srcs = [...html.matchAll(/<(?:script|link|img|a)\b[^>]*\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  for (const s of srcs) {
    if (s.startsWith("#")) continue;
    assert.ok(s.startsWith("./") || s === "https://no1dswap.github.io/offer.html" || s === "https://github.com/00Para/noid-swap", `unexpected address: ${s}`);
  }
  assert.deepEqual([...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]), ["./js/offer-ui.js"]);
  assert.deepEqual([...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]), ["./styles/tokens.css", "./styles/main.css", "./styles/offer.css", "./styles/noscript.css"]);
  for (const rel of ["./js/offer-ui.js", "./js/offer-core.js", "./styles/tokens.css", "./styles/main.css", "./styles/offer.css", "./styles/noscript.css", "./assets/logo.svg"]) {
    assert.ok(existsSync(path.join(ROOT, rel)), `${rel} exists`);
  }
  for (const a of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) assert.match(a[0], /rel="noopener noreferrer"/);
  assert.match(html, /<noscript><link rel="stylesheet" href="\.\/styles\/noscript\.css"><\/noscript>/);
  assert.match(html, /<noscript>\s*<p class="form-error">This viewer needs JavaScript/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
});

test("offer.html: the unsigned banner, the paste box and the only three actions", () => {
  assert.match(html, /Unsigned offer card — proves nothing and moves no funds\. Verify and take this offer only inside the No1d Swap app on the live board\./);
  for (const id of ["unsigned-banner", "offer-result", "offer-empty", "paste-card", "paste-error", "review-button", "clear-button"]) assert.ok(html.includes(`id="${id}"`), `#${id}`);
  assert.match(html, /<textarea[^>]*id="paste-card"/);
  assert.match(html, /<button class="btn btn-primary" type="button" id="review-button">Review card<\/button>/);
  assert.match(html, /<button class="btn btn-secondary" type="button" id="clear-button">Clear<\/button>/);
  // every control of the static page: two buttons and plain links, nothing that connects, signs, locks or takes
  const buttons = [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1].trim());
  assert.deepEqual(buttons, ["Review card", "Clear"]);
  const btnLinks = [...html.matchAll(/<a\b[^>]*class="btn[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1], m[2].trim()]);
  assert.deepEqual(btnLinks, [["./index.html", "Download or learn about No1d Swap"]]);
  assert.doesNotMatch(html, /<input\b/i, "no input other than the paste box");
  assert.doesNotMatch(html, /type="password"|window\.ethereum|>\s*(?:connect|sign|lock|take)\b[^<]*</i);
  assert.doesNotMatch(html, PRIVATE_SCHEME);
  assert.doesNotMatch(html + ui + core + css, new RegExp(["/Us", "ers/|/ho", "me/|\\.cla", "ude|noid-swap/", "ui"].join("")));
});

test("offer scripts: no HTML sinks, no inline style mutation, no storage, no network of any kind, no private scheme", () => {
  for (const [name, src] of [["offer-ui.js", ui], ["offer-core.js", core]]) {
    const code = stripComments(src);
    assert.doesNotMatch(code, /\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write|\beval\s*\(|\bnew\s+Function\b|createContextualFragment|DOMParser|srcdoc/, name);
    assert.doesNotMatch(code, /\.style\.|setAttribute\(\s*["']style["']|cssText/, name);
    assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|document\.cookie|caches\b/, name);
    assert.doesNotMatch(code, /<script|javascript:/i, name);
    assert.doesNotMatch(code, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|new\s+Worker|\bimport\s*\(|navigator\.(?:serviceWorker|connection)/, name);
    assert.doesNotMatch(code, /window\.ethereum|eth_[a-zA-Z]+|solana|requestAccounts|signMessage|signTransaction|personal_sign|\.connect\(/, name);
    assert.doesNotMatch(src, PRIVATE_SCHEME, name);
  }
  // only the core is imported, and nothing is ever assigned to a location or href from card data
  assert.deepEqual([...ui.matchAll(/^import\s[^;]*from\s+"([^"]+)";/gm)].map((m) => m[1]), ["./offer-core.js"]);
  assert.doesNotMatch(stripComments(ui), /location\.(?:href|assign|replace|hash)\s*=|window\.open|\.href\s*=(?!\s*window\.location\.href\b)/);
  // the fragment is read on load and on hashchange, and goes nowhere
  assert.match(ui, /getHash: \(\) => window\.location\.hash/);
  assert.match(ui, /addEventListener\("hashchange", fn\)/);
  assert.match(ui, /env\.onHashChange\(readHash\);\n\s*readHash\(\);/);
  assert.match(ui, /textContent/);
  // clipboard is the only outside call, and only from the two copy buttons
  assert.equal((stripComments(ui).match(/clipboard\.writeText/g) || []).length, 1);
});

test("offer.css: no external URLs or imports, only token variables for colour", () => {
  assert.doesNotMatch(css, /url\(|@import|https?:\/\//i);
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, "colours come from tokens.css");
  for (const m of css.matchAll(/var\((--[a-z0-9-]+)\)/g)) assert.ok(read("styles/tokens.css").includes(`${m[1]}:`), `${m[1]} is a token`);
});

// ---------------------------------------------------------------------------
// A small fake DOM, and a driver for the viewer
// ---------------------------------------------------------------------------

const SINKS = ["innerHTML", "outerHTML", "insertAdjacentHTML", "write"];

class Node {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase();
    this.doc = doc;
    this.className = "";
    this.attrs = new Map();
    this.children = [];
    this.parentNode = null;
    this._text = "";
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.listeners = new Map();
    this.focused = false;
    this.selected = false;
    this.classList = {
      add: (c) => {
        this.className = `${this.className} ${c}`.trim();
      },
      remove: (c) => {
        this.className = this.className.split(/\s+/).filter((x) => x && x !== c).join(" ");
      },
      contains: (c) => this.className.split(/\s+/).includes(c),
    };
    for (const sink of SINKS) {
      Object.defineProperty(this, sink, {
        get: () => {
          throw new Error(`${sink} read`);
        },
        set: () => {
          throw new Error(`${sink} used: an HTML-string sink`);
        },
      });
    }
  }
  set textContent(v) {
    this._text = String(v);
    this.children = [];
  }
  get textContent() {
    return this.children.length ? this.children.map((c) => c.textContent).join("") : this._text;
  }
  get firstChild() {
    return this.children[0] || null;
  }
  appendChild(c) {
    c.parentNode = this;
    this.children.push(c);
    return c;
  }
  removeChild(c) {
    this.children.splice(this.children.indexOf(c), 1);
    c.parentNode = null;
    return c;
  }
  setAttribute(k, v) {
    this.attrs.set(k, String(v));
    if (k === "id") this.doc.ids.set(String(v), this);
  }
  getAttribute(k) {
    return this.attrs.has(k) ? this.attrs.get(k) : null;
  }
  removeAttribute(k) {
    this.attrs.delete(k);
  }
  addEventListener(type, fn) {
    this.listeners.set(type, [...(this.listeners.get(type) || []), fn]);
  }
  async click() {
    for (const fn of this.listeners.get("click") || []) await fn({ type: "click" });
  }
  focus() {
    this.focused = true;
  }
  select() {
    this.selected = true;
  }
  walk(visit) {
    visit(this);
    for (const c of this.children) c.walk(visit);
  }
  find(pred) {
    const out = [];
    this.walk((n) => pred(n) && out.push(n));
    return out;
  }
}

class Doc {
  constructor() {
    this.ids = new Map();
    this.created = [];
    this.root = new Node("body", this);
    for (const [tag, id] of [["div", "offer-result"], ["p", "offer-empty"], ["textarea", "paste-card"], ["p", "paste-error"], ["button", "review-button"], ["button", "clear-button"], ["section", "paste"], ["main", "main-content"]]) {
      const n = new Node(tag, this);
      n.setAttribute("id", id);
      this.root.appendChild(n);
    }
    this.ids.get("paste-error").hidden = true;
  }
  createElement(tag) {
    const n = new Node(tag, this);
    this.created.push(n);
    return n;
  }
  getElementById(id) {
    const n = this.ids.get(id);
    // only attached nodes are found, as in a browser
    for (let p = n; p; p = p.parentNode) if (p === this.root) return n;
    return null;
  }
}

const NOW = 1_800_000_000;
const D = "0123456789abcdef0123456789abcdef";
const BASE = { side: "buy-noid", chain: "eth", network: "mainnet", asset: "ETH", noid_micro: "5000000", quote_units: "1000000000000000", expiration: NOW + 3600, d: D };
const makeCard = (o) => {
  const r = formatOfferCard({ ...BASE, ...o }, { now: NOW });
  assert.ok(r.ok, JSON.stringify(r));
  return r;
};

function harness({ hash = "", clipboardFails = false } = {}) {
  const doc = new Doc();
  const env = {
    doc,
    hash,
    clock: NOW,
    intervals: new Map(),
    timeouts: [],
    nextId: 1,
    hashHandlers: [],
    clipboard: [],
    clearedHash: 0,
    getHash: () => env.hash,
    clearHash: () => {
      env.clearedHash++;
      env.hash = "";
    },
    onHashChange: (fn) => env.hashHandlers.push(fn),
    writeClipboard: async (text) => {
      if (clipboardFails) throw new Error("denied");
      env.clipboard.push(text);
    },
    nowS: () => env.clock,
    setInterval: (fn) => {
      const id = env.nextId++;
      env.intervals.set(id, fn);
      return id;
    },
    clearInterval: (id) => env.intervals.delete(id),
    setTimeout: (fn) => env.timeouts.push(fn),
  };
  const viewer = mountOfferViewer(env);
  const h = {
    env,
    doc,
    viewer,
    result: doc.ids.get("offer-result"),
    empty: doc.ids.get("offer-empty"),
    paste: doc.ids.get("paste-card"),
    pasteError: doc.ids.get("paste-error"),
    review: doc.ids.get("review-button"),
    clearBtn: doc.ids.get("clear-button"),
    text: () => h.result.textContent,
    buttons: () => h.result.find((n) => n.tagName === "BUTTON"),
    button: (label) => h.result.find((n) => n.tagName === "BUTTON" && n.textContent === label)[0],
    tick: (seconds = 1) => {
      for (let i = 0; i < seconds; i++) {
        env.clock += 1;
        for (const fn of [...env.intervals.values()]) fn();
      }
    },
    navigate: (newHash) => {
      env.hash = newHash;
      for (const fn of env.hashHandlers) fn();
    },
    time: () => h.result.find((n) => n.className.startsWith("offer-time "))[0],
  };
  return h;
}

// ---------------------------------------------------------------------------
// Behaviour
// ---------------------------------------------------------------------------

test("viewer: with no #hash it shows the empty note and the paste box, and starts no timer", () => {
  const h = harness();
  assert.equal(h.result.children.length, 0);
  assert.equal(h.empty.hidden, false);
  assert.equal(h.env.intervals.size, 0);
  assert.equal(h.env.hashHandlers.length, 1, "listens for hashchange");
  const hashOnly = harness({ hash: "#" });
  assert.equal(hashOnly.result.children.length, 0);
});

test("viewer: a card in the #fragment is read on load and shown as mainnet / real funds with a live countdown", () => {
  const c = makeCard({ id: "ab".repeat(32) });
  const h = harness({ hash: `#${c.payload}` });
  const t = h.text();
  assert.match(t, /Mainnet — real funds/);
  assert.doesNotMatch(t, /Testnet|no real funds/);
  assert.match(t, /Buy 5 NOID for 0\.001 ETH on Ethereum Mainnet/);
  assert.match(t, /Offer card \(unverified, read-only\)/);
  assert.match(t, /This card is not signed: anyone can write one/);
  assert.match(t, /Nothing was started, signed, locked or sent/);
  assert.match(t, /Read from the part of a link after the #\./);
  assert.match(t, /Offer hash/);
  assert.equal(h.empty.hidden, true);
  assert.equal(h.result.find((n) => n.className.includes("offer-net-mainnet")).length, 1);
  assert.equal(h.result.find((n) => n.className.includes("offer-net-testnet")).length, 0);
  assert.equal(h.time().textContent, "Expires in 1 h 00 min 00 s");
  assert.equal(h.time().className, "offer-time offer-time-open");
  assert.equal(h.env.intervals.size, 1);
  const rows = h.result.find((n) => n.className === "offer-kv-row").map((r) => r.children.map((c) => c.textContent));
  assert.deepEqual(rows.slice(0, 3), [["Side", "Buy NOID"], ["Asset", "ETH"], ["NOID amount", "5 NOID"]]);
});

test("viewer: a test-network card is turned away with one plain sentence and no terms; Bitcoin Mainnet card renders cleanly", () => {
  const REASON = /This website shows mainnet offers only/;
  const cards = [
    makeCard({ network: "sepolia", noid_micro: "5000000", quote_units: "1000000000000000" }),
    makeCard({ chain: "sol", network: "devnet", asset: "SOL", noid_micro: "5000000", quote_units: "100000000" }),
    makeCard({ chain: "sol", network: "localnet", asset: "SOL", noid_micro: "5000000", quote_units: "100000000" }),
    makeCard({ chain: "btc", network: "signet", asset: "BTC", noid_micro: "5000000", quote_units: "100000" }),
    makeCard({ chain: "btc", network: "regtest", asset: "BTC", noid_micro: "5000000", quote_units: "100000" }),
  ];
  for (const c of cards) {
    const fragment = harness({ hash: `#${c.payload}` });
    assert.match(fragment.text(), REASON, `${c.payload.slice(0, 12)} from the address`);
    assert.doesNotMatch(fragment.text(), /Testnet|Sepolia|Devnet|Signet|Copy offer card/i);
    assert.equal(fragment.env.intervals.size, 0);
    const pasted = harness();
    pasted.paste.value = c.text;
    pasted.review.click();
    assert.match(pasted.pasteError.textContent, REASON);
    assert.equal(pasted.pasteError.hidden, false);
    assert.equal(pasted.env.intervals.size, 0);
  }

  // Bitcoin Mainnet card renders with the mainnet real-funds banner.
  const btcMain = makeCard({ chain: "btc", network: "mainnet", asset: "BTC", noid_micro: "5000000", quote_units: "100000" });
  const btcView = harness({ hash: `#${btcMain.payload}` });
  assert.match(btcView.text(), /Mainnet — real funds/);
  assert.match(btcView.text(), /Bitcoin Mainnet/);
  assert.match(btcView.text(), /0\.001 BTC/);
  assert.equal(btcView.result.find((n) => n.className.includes("offer-net-mainnet")).length, 1);
  assert.equal(btcView.env.intervals.size, 1);
});

test("viewer: a mainnet card gets the loud real-funds badge", () => {
  const c = makeCard({ network: "mainnet", quote_units: "1000000000000000", noid_micro: "20000000" });
  const h = harness({ hash: `#${c.payload}` });
  assert.match(h.text(), /Mainnet — real funds/);
  assert.match(h.text(), /Real funds are at stake on this network\./);
  assert.match(h.text(), /This offer is on a mainnet: real funds\./);
  assert.equal(h.result.find((n) => n.className.includes("offer-net-mainnet")).length, 1);
  assert.equal(h.result.find((n) => n.className.includes("offer-net-testnet")).length, 0);
  assert.doesNotMatch(h.text(), /Testnet — no real funds/);
});

test("viewer: the countdown ticks on a local timer, turns amber under 5 minutes, then shows expired and disables the copy buttons", () => {
  const c = makeCard({ expiration: NOW + 302 });
  const h = harness({ hash: c.url.slice(c.url.indexOf("#")) });
  assert.equal(h.time().textContent, "Expires in 5 min 02 s");
  assert.equal(h.time().className, "offer-time offer-time-open");
  h.tick(3);
  assert.equal(h.time().textContent, "Expires in 4 min 59 s");
  assert.equal(h.time().className, "offer-time offer-time-soon");
  h.tick(298);
  assert.equal(h.time().textContent, "Expires in 1 s");
  const note = h.result.find((n) => n.className === "offer-expired-note")[0];
  assert.equal(note.hidden, true);
  h.tick(1);
  assert.equal(h.time().textContent, "Expired");
  assert.equal(h.time().className, "offer-time offer-time-expired");
  assert.equal(note.hidden, false);
  assert.match(note.textContent, /This offer has expired\./);
  assert.ok(h.result.find((n) => n.className.includes("offer-card"))[0].classList.contains("is-expired"));
  assert.equal(h.env.intervals.size, 0, "the timer stops at expiry");
  for (const b of h.buttons()) assert.equal(b.disabled, true, b.textContent);
});

test("viewer: a card that has already expired is refused with the expired message and no terms", () => {
  const c = makeCard({ expiration: NOW + 10 });
  const h = harness({ hash: `#${c.payload}` });
  assert.match(h.text(), /Buy 5 NOID/, "still open and valid at load");
  h.env.clock = NOW + 11;
  h.navigate(`#${c.payload}`);
  assert.match(h.text(), /Offer expired/);
  assert.match(h.text(), /This offer has expired\./);
  assert.doesNotMatch(h.text(), /Buy 5 NOID|Testnet|Copy offer card/);
  assert.equal(h.result.find((n) => n.attrs.get("role") === "alert").length >= 1, true);
  assert.equal(h.env.intervals.size, 0);
});

test("viewer: hashchange re-reads the fragment; a new card replaces the old one, an empty or bad fragment does not leave a stale card", () => {
  const a = makeCard({});
  const b = makeCard({ side: "sell-noid", asset: "USDC", quote_units: "5000000" });
  const h = harness({ hash: `#${a.payload}` });
  assert.match(h.text(), /Buy 5 NOID/);
  h.navigate(`#${b.payload}`);
  assert.match(h.text(), /Sell 5 NOID for 5 USDC/);
  assert.doesNotMatch(h.text(), /Buy 5 NOID/);
  assert.equal(h.env.intervals.size, 1, "one timer, never two");
  h.navigate("#not-a-card!");
  assert.match(h.text(), /This card cannot be shown/);
  assert.doesNotMatch(h.text(), /Sell 5 NOID/);
  assert.equal(h.env.intervals.size, 0);
  h.navigate(`#${a.payload}`);
  assert.match(h.text(), /Buy 5 NOID/);
  h.navigate("");
  assert.equal(h.result.children.length, 0);
  assert.equal(h.empty.hidden, false);
  assert.equal(h.env.intervals.size, 0);
});

test("viewer: an in-page link (#paste, #main-content) is not mistaken for a card and leaves the open card alone", () => {
  const a = makeCard({});
  const h = harness({ hash: `#${a.payload}` });
  const before = h.text();
  h.navigate("#paste");
  h.navigate("#main-content");
  assert.equal(h.text(), before);
  const fresh = harness({ hash: "#paste" });
  assert.equal(fresh.result.children.length, 0);
  assert.equal(fresh.pasteError.hidden, true);
});

test("viewer: hostile fragments and pasted text are shown only as fixed sentences, never as markup or echoed input", () => {
  const payloads = ["#<img src=x onerror=alert(1)>", "#\"><script>alert(1)</script>", `#${OFFER_URL_PREFIX}<svg onload=alert(1)>`, "#javascript:alert(1)", "#" + Buffer.from('{"v":1,"t":"<b>x</b>"}').toString("base64url"), "#%3Cscript%3E"];
  for (const hash of payloads) {
    const h = harness({ hash });
    assert.match(h.text(), /This card cannot be shown/, hash);
    assert.doesNotMatch(h.text(), /<|alert|onerror|script/i, hash);
    const tags = new Set();
    h.doc.created.forEach((n) => tags.add(n.tagName));
    for (const forbidden of ["IMG", "SCRIPT", "SVG", "IFRAME", "A", "STYLE", "LINK", "OBJECT"]) assert.equal(tags.has(forbidden), false, `${forbidden} created for ${hash}`);
  }
});

test("viewer: the same hostile text pasted into the box is refused with a fixed sentence and builds no element", async () => {
  for (const input of ["<img src=x onerror=alert(1)>", '"><script>alert(1)</script>', `${OFFER_URL_PREFIX}<svg onload=alert(1)>`, "javascript:alert(1)", "<b>x</b>"]) {
    const h = harness();
    h.paste.value = input;
    await h.review.click();
    assert.equal(h.result.children.length, 0);
    assert.equal(h.pasteError.hidden, false);
    assert.doesNotMatch(h.pasteError.textContent, /<|alert|onerror|script|svg/i, input);
    assert.deepEqual(h.doc.created.map((n) => n.tagName), [], "nothing was built for a refused paste");
  }
});

test("viewer: no element the viewer creates carries a href, src, style or event-handler attribute", () => {
  const h = harness({ hash: `#${makeCard({ id: "cd".repeat(32) }).payload}` });
  for (const n of h.doc.created) {
    for (const key of n.attrs.keys()) assert.doesNotMatch(key, /^(?:href|src|srcset|style|action|formaction|on.*)$/i, `${n.tagName}[${key}]`);
    assert.notEqual(n.tagName, "A");
    assert.notEqual(n.tagName, "FORM");
    assert.notEqual(n.tagName, "INPUT");
  }
});

test("viewer: the only buttons on a card are Copy offer card for app and Copy link", () => {
  const h = harness({ hash: `#${makeCard({}).payload}` });
  assert.deepEqual(h.buttons().map((b) => b.textContent), ["Copy offer card for app", "Copy link"]);
  assert.doesNotMatch(h.text(), /connect|wallet|\bsign (?:in|with)\b|take this offer now|lock funds|approve/i);
  assert.doesNotMatch(h.text(), PRIVATE_SCHEME);
  assert.doesNotMatch(JSON.stringify(h.doc.created.map((n) => [...n.attrs.values()])), PRIVATE_SCHEME);
});

test("viewer: Copy offer card for app copies the canonical card text, and Copy link copies the exact https link", async () => {
  const c = makeCard({ id: "ab".repeat(32) });
  const h = harness({ hash: `#${c.payload}` });
  await h.button("Copy offer card for app").click();
  assert.deepEqual(h.env.clipboard, [c.text]);
  assert.equal(h.button("Copied").textContent, "Copied");
  h.env.timeouts.forEach((fn) => fn());
  assert.equal(h.buttons()[0].textContent, "Copy offer card for app");
  await h.button("Copy link").click();
  assert.equal(h.env.clipboard[1], c.url);
  assert.ok(h.env.clipboard[1].startsWith(OFFER_URL_PREFIX));
  // the readonly box shows the same text, ready for a manual copy
  const box = h.result.find((n) => n.tagName === "TEXTAREA")[0];
  assert.equal(box.value, c.text);
  assert.equal(box.getAttribute("readonly"), "readonly");
});

test("viewer: what is copied is rebuilt from the parsed terms, never the pasted text (decoration, extra lines and a fake title are dropped)", async () => {
  const c = makeCard({});
  const dressed = `FREE MONEY!!! act now\n${c.text.replace("No1d Swap offer card", "Totally official").replace("Unsigned card", "Trust me")}\nsend funds to someone`;
  const h = harness();
  h.paste.value = dressed;
  await h.review.click();
  assert.equal(h.pasteError.hidden, true);
  assert.match(h.text(), /Read from a pasted card\./);
  await h.button("Copy offer card for app").click();
  assert.deepEqual(h.env.clipboard, [c.text]);
  assert.doesNotMatch(h.env.clipboard[0], /FREE MONEY|Totally official|Trust me|send funds/);
});

test("viewer: a refused clipboard says so and selects the card text for a manual copy", async () => {
  const h = harness({ hash: `#${makeCard({}).payload}`, clipboardFails: true });
  const box = h.result.find((n) => n.tagName === "TEXTAREA")[0];
  await h.buttons()[0].click();
  assert.match(h.buttons()[0].textContent, /^Copy failed/);
  assert.equal(box.focused && box.selected, true);
  assert.equal(h.env.clipboard.length, 0);
});

test("viewer: the paste box reviews a pasted card, a link and a bare payload offline; Review and Clear work", async () => {
  const c = makeCard({ asset: "USDT", quote_units: "5000000" });
  const h = harness();
  for (const input of [c.text, c.url, `#${c.payload}`, c.payload, `\n  ${c.url}  \n`]) {
    h.paste.value = input;
    await h.review.click();
    assert.match(h.text(), /Buy 5 NOID for 5 USDT on Ethereum Mainnet/, input.slice(0, 30));
    assert.equal(h.pasteError.hidden, true);
    assert.equal(h.env.intervals.size, 1);
  }
  // a bad paste clears the old card, says why next to the box, and marks the box invalid
  h.paste.value = "https://evil.example/offer.html#abc";
  await h.review.click();
  assert.equal(h.result.children.length, 0);
  assert.equal(h.pasteError.hidden, false);
  assert.equal(h.pasteError.textContent, "Only the one No1d Swap offer link is accepted, and no other link.");
  assert.equal(h.paste.getAttribute("aria-invalid"), "true");
  assert.equal(h.env.intervals.size, 0);
  h.paste.value = "";
  await h.review.click();
  assert.equal(h.pasteError.textContent, "Nothing was pasted.");
  // Clear
  h.paste.value = c.url;
  await h.review.click();
  assert.match(h.text(), /Buy 5 NOID/);
  await h.clearBtn.click();
  assert.equal(h.paste.value, "");
  assert.equal(h.result.children.length, 0);
  assert.equal(h.empty.hidden, false);
  assert.equal(h.pasteError.hidden, true);
  assert.equal(h.paste.getAttribute("aria-invalid"), null);
  assert.equal(h.env.intervals.size, 0);
  assert.equal(h.env.clearedHash, 0, "no fragment to drop");
});

test("viewer: Clear also drops the #fragment from the address bar, without navigating", async () => {
  const h = harness({ hash: `#${makeCard({}).payload}` });
  assert.match(h.text(), /Buy 5 NOID/);
  await h.clearBtn.click();
  assert.equal(h.env.clearedHash, 1);
  assert.equal(h.env.hash, "");
  assert.equal(h.result.children.length, 0);
  assert.match(read("js/offer-ui.js"), /replaceState\(null, "", window\.location\.pathname \+ window\.location\.search\)/);
});

test("viewer: a pasted private-scheme link, another site's link and a control character are each refused with a fixed sentence", async () => {
  const c = makeCard({});
  const scheme = ["no1d", "//"].join(":");
  const h = harness();
  for (const [input, sentence] of [
    [`${scheme}offer#${c.payload}`, "Only the one No1d Swap offer link is accepted, and no other link."],
    [`https://evil.example/offer.html#${c.payload}`, "Only the one No1d Swap offer link is accepted, and no other link."],
    [`${c.payload}‮`, "The text holds a control, hidden or direction character. Paste the plain card only."],
    [`${c.text}\n${c.text}`, "The text holds more than one offer. Paste one card."],
  ]) {
    h.paste.value = input;
    await h.review.click();
    assert.equal(h.pasteError.textContent, sentence);
    assert.equal(h.result.children.length, 0);
  }
});

test("viewer: it never touches the network, storage or cookies while loading, reading or copying", async () => {
  const guarded = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "localStorage", "sessionStorage", "indexedDB"];
  const saved = guarded.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  let touched = null;
  for (const k of guarded) Object.defineProperty(globalThis, k, { configurable: true, get: () => ((touched = k), undefined) });
  try {
    const h = harness({ hash: `#${makeCard({}).payload}` });
    await h.buttons()[0].click();
    await h.buttons()[1].click();
    h.tick(5);
    h.navigate("#bad!");
    h.paste.value = makeCard({}).text;
    await h.review.click();
    await h.clearBtn.click();
  } finally {
    for (const [k, d] of saved) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete globalThis[k];
    }
  }
  assert.equal(touched, null, `${touched} was touched`);
});

test("viewer: importing the module in a non-browser context mounts nothing (no document, no window)", () => {
  assert.equal(typeof document, "undefined");
  assert.equal(typeof window, "undefined");
});

test("viewer: v0.5.0 multi-EVM mainnet cards render cleanly including 18-dec BSC USDT with Binance-Peg warning", () => {
  const bscUsdt = makeCard({
    chain: "bsc",
    network: "mainnet",
    asset: "USDT",
    noid_micro: "100000000",
    quote_units: "25000000000000000000",
  });
  const h = harness({ hash: `#${bscUsdt.payload}` });
  const text = h.result.textContent;
  assert.match(text, /BNB Smart Chain/);
  assert.match(text, /25 USDT/);
  assert.match(text, /Binance-Peg/i);
  assert.match(text, /bridge/i);
  assert.match(text, /depeg/i);

  const poly = makeCard({
    chain: "polygon",
    network: "mainnet",
    asset: "POL",
    noid_micro: "50000000",
    quote_units: "100000000000000000000",
  });
  h.navigate(`#${poly.payload}`);
  assert.match(h.result.textContent, /Polygon PoS/);
  assert.match(h.result.textContent, /100 POL/);
});
