import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  ASSET_SPECS,
  ERC20_HTLC_CODE_HASH,
  NETWORK_SPECS,
  decodeInvite,
  encodeBech32m,
  encodeInvite,
  sha256,
  toChecksumAddress,
} from "../js/invite-codec.js";
import {
  computeOfferReferenceDiffText,
  mountBoardWidgets,
  resolveOfferForDisplay,
} from "../js/board-ui.js";
import { parseMarketSnapshot, setCurrentSnapshot } from "../js/market-data.js";
import { mountMarketStrip } from "../js/market-ui.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const src = readFileSync(new URL("../js/board-ui.js", import.meta.url), "utf8");

// The site is several pages. SITE_PAGES are the ones built from the shared header and footer.
const SITE_PAGES = ["index.html", "how-it-works.html", "post-an-offer.html", "rates.html", "limits.html", "download.html"];
const readPage = (name) => readFileSync(path.join(ROOT_DIR, name), "utf8");
const allPagesHtml = () => SITE_PAGES.map(readPage).join("\n");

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
  assert.doesNotMatch(allPagesHtml(), /copied code or no1d-invite URI/);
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

  const html = allPagesHtml();
  assert.doesNotMatch(html, /about hourly/i);
  assert.match(html, /every 10 minutes/i);
  const releaseTagMatches = html.match(/releases\/tag\/v0\.3\.1/g) || [];
  const wiredLinks = html.match(/data-release-link/g) || [];
  assert.ok(releaseTagMatches.length >= 4);
  assert.equal(wiredLinks.length, releaseTagMatches.length);

  const siteJs = readFileSync(new URL("../js/site.js", import.meta.url), "utf8");
  assert.match(siteJs, /a\[data-release-link\]/);
  assert.match(siteJs, /\[data-release-cta\]/);
});

class MockNode {
  constructor(tag, ns = null) {
    this.tagName = ns ? tag : tag.toUpperCase();
    this.namespaceURI = ns;
    this.className = "";
    this.attrs = new Map();
    this.children = [];
    this.parentNode = null;
    this._text = "";
    this.dataset = {};
    this.hidden = false;
    this.disabled = false;
    this.value = "";
    this.type = "";
    this.listeners = new Map();
    this.classList = {
      add: (cls) => {
        this.className = `${this.className} ${cls}`.trim();
      },
      remove: (cls) => {
        this.className = this.className
          .split(/\s+/)
          .filter((c) => c && c !== cls)
          .join(" ");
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
  get firstElementChild() {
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
  removeAttribute(k) {
    this.attrs.delete(k);
  }
  addEventListener(ev, fn) {
    const list = this.listeners.get(ev) || [];
    list.push(fn);
    this.listeners.set(ev, list);
  }
  dispatch(ev, eventObj = {}) {
    for (const fn of this.listeners.get(ev) || []) {
      fn({ preventDefault() {}, target: this, ...eventObj });
    }
  }
  focus() {}
  scrollIntoView() {}
}

function findNodes(node, pred, out = []) {
  if (pred(node)) out.push(node);
  for (const c of node.children || []) findNodes(c, pred, out);
  return out;
}

function findOne(node, pred) {
  return findNodes(node, pred)[0] || null;
}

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

  for (const name of [...SITE_PAGES, "explorer.html", "offer.html"]) {
    assert.doesNotMatch(readPage(name), /\sstyle\s*=/i, `${name} must not contain inline style attributes`);
  }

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

test("v0.3.0 ERC-20 UI: zero HTML sinks/inline styles, pair filter (USDT before USDC), card details, Inspector, Handoff, and Sepolia v2 builder", async () => {
  const elementsById = new Map();
  const boardRoot = new MockNode("div");
  boardRoot.setAttribute("id", "bulletin-board-root");
  elementsById.set("bulletin-board-root", boardRoot);

  const toolRoot = new MockNode("div");
  toolRoot.setAttribute("id", "invite-tool-root");
  elementsById.set("invite-tool-root", toolRoot);

  const marketRoot = new MockNode("div");
  marketRoot.setAttribute("id", "market-strip-root");
  elementsById.set("market-strip-root", marketRoot);

  const body = new MockNode("body");
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.window = {
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  globalThis.document = {
    readyState: "complete",
    body,
    activeElement: null,
    createElement: (tag) => new MockNode(tag),
    createElementNS: (ns, tag) => new MockNode(tag, ns),
    createTextNode: (txt) => {
      const n = new MockNode("#text");
      n._text = String(txt);
      return n;
    },
    getElementById: (id) => {
      if (elementsById.has(id)) return elementsById.get(id);
      return findOne(body, (n) => n.id === id);
    },
    querySelector: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  try {
    const nowMs = Date.parse("2026-11-26T20:30:00Z");
    const nonSampleNoid = encodeBech32m(new Uint8Array(32).fill(0x71), "o");
    const nonSampleEth = toChecksumAddress("0x7100000000000000000000000000000000000071");

    // Mount market strip with eth_usd: null to verify USDT calculator works without ETH quote
    const noEthSnap = parseMarketSnapshot(
      {
        v: 1,
        generated_at: "2026-11-26T20:25:00Z",
        sources: { eth_usd: null, noid_usd: "Noidium" },
        eth_usd: null,
        noid_usd: 0.64,
        noid_usd_venue: "SafeTrade NOID USDT",
        noid_volume_24h_usd: 15000,
        noid_price_ts: "2026-11-26T20:25:00Z",
        noid_price_stale: false,
        parano1d: { top_producer_share_pct: null, window_blocks: 144, measured_at: "2026-11-26T20:25:00Z" },
        eth_gas_gwei: null,
      },
      nowMs,
    );
    await mountMarketStrip({ snapshot: noEthSnap });
    const calcUsdtBtn = findOne(marketRoot, (n) => n.tagName === "BUTTON" && n.textContent === "NOID / USDT");
    assert.ok(calcUsdtBtn);
    calcUsdtBtn.dispatch("click");
    assert.match(marketRoot.textContent, /100 NOID ≈ 64 USDT/);
    assert.match(marketRoot.textContent, /\$1 peg assumed/);

    // Mount board + workbench with empty sample snapshot (shows built-in Sepolia ETH + USDT + USDC samples)
    mountBoardWidgets({
      offersSnapshot: {
        ok: true,
        isSample: true,
        offersVisible: false,
        offers: [],
        relays: [],
      },
      nowMs,
    });

    // 1. Pair filter buttons exist and list USDT before USDC
    const pairGroup = findOne(
      boardRoot,
      (n) => n.getAttribute("aria-labelledby") === "board-pair-filter-label",
    );
    assert.ok(pairGroup);
    const pairLabels = pairGroup.children.map((b) => b.textContent);
    assert.deepEqual(pairLabels, [
      "All",
      "NOID / ETH",
      "NOID / USDT",
      "NOID / USDC",
      "NOID / SOL",
      "NOID / BTC",
    ]);

    // 2. All cards include ETH, USDT, and USDC samples with proper badges, token contract & Tether/Circle notes
    const fullBoardText = boardRoot.textContent;
    assert.match(fullBoardText, /Real NOID · Test ETH/);
    assert.match(fullBoardText, /Real NOID · Test USDT/);
    assert.match(fullBoardText, /Real NOID · Test USDC/);
    assert.match(fullBoardText, new RegExp(ASSET_SPECS.sepolia.USDT.token));
    assert.match(fullBoardText, new RegExp(ASSET_SPECS.sepolia.USDC.token));
    assert.match(fullBoardText, /Issuer risk \(Tether\)/);
    assert.match(fullBoardText, /Issuer risk \(Circle\)/);
    assert.match(fullBoardText, /freeze addresses on-chain/);

    // 3. Pair filter interactively restricts rendered cards
    const usdtFilterBtn = pairGroup.children[2];
    usdtFilterBtn.dispatch("click");
    assert.match(boardRoot.textContent, /Real NOID · Test USDT/);
    assert.doesNotMatch(boardRoot.textContent, /Real NOID · Test USDC/);
    assert.doesNotMatch(boardRoot.textContent, /Real NOID · Test ETH/);

    const usdcFilterBtn = pairGroup.children[3];
    usdcFilterBtn.dispatch("click");
    assert.match(boardRoot.textContent, /Real NOID · Test USDC/);
    assert.doesNotMatch(boardRoot.textContent, /Real NOID · Test USDT/);

    // Reset filter to All
    pairGroup.children[0].dispatch("click");

    // 4. Create Sepolia Test Code tab supports ETH, USDT, USDC (USDT before USDC) and generates valid v: 2 code
    const assetSelect = findOne(toolRoot, (n) => n.id === "create-asset");
    assert.ok(assetSelect);
    const optionValues = assetSelect.children.map((o) => o.value);
    assert.deepEqual(optionValues, ["ETH", "USDT", "USDC"]);

    assetSelect.value = "USDT";
    assetSelect.dispatch("change");

    const quoteInput = findOne(toolRoot, (n) => n.id === "create-eth");
    const noidInput = findOne(toolRoot, (n) => n.id === "create-noid");
    const bobNoidInput = findOne(toolRoot, (n) => n.id === "create-bob-noid");
    const bobEthInput = findOne(toolRoot, (n) => n.id === "create-bob-eth");
    const createForm = findOne(toolRoot, (n) => n.tagName === "FORM");
    quoteInput.value = "12.5";
    noidInput.value = "15";
    bobNoidInput.value = nonSampleNoid;
    bobEthInput.value = nonSampleEth;
    createForm.dispatch("submit");

    const generatedCodeNode = findOne(toolRoot, (n) => n.className === "code-output");
    assert.ok(generatedCodeNode);
    const genUsdtCode = generatedCodeNode.textContent;
    assert.ok(genUsdtCode.startsWith("no1dinv1:"));
    assert.equal(decodeInvite(genUsdtCode).fields.asset, "USDT");
    assert.match(toolRoot.textContent, /Requires No1d Swap v0\.3\.0\+/);

    // Also verify USDC code generation in the Sepolia test builder
    assetSelect.value = "USDC";
    assetSelect.dispatch("change");
    quoteInput.value = "10";
    noidInput.value = "12";
    createForm.dispatch("submit");
    const genUsdcCode = findOne(toolRoot, (n) => n.className === "code-output").textContent;
    assert.equal(decodeInvite(genUsdcCode).fields.asset, "USDC");
    assert.equal(decodeInvite(genUsdcCode).fields.token, ASSET_SPECS.sepolia.USDC.token);

    // 5. Inspect generated Sepolia USDT v: 2 code -> shows v0.3.0+ notice, token contract, Tether issuer risk, and Handoff modal
    const inspectTextarea = findOne(toolRoot, (n) => n.id === "inspect-code-input");
    inspectTextarea.value = genUsdtCode;
    inspectTextarea.dispatch("input");
    const inspectRegion = findOne(toolRoot, (n) => n.id === "inspect-result-region");
    assert.match(inspectRegion.textContent, /Requires No1d Swap v0\.3\.0\+/);
    assert.match(inspectRegion.textContent, new RegExp(ASSET_SPECS.sepolia.USDT.token));
    assert.match(inspectRegion.textContent, /Issuer risk \(Tether\)/);

    const openDesktopBtn = findOne(
      inspectRegion,
      (n) => n.tagName === "BUTTON" && n.textContent === "Open in Desktop",
    );
    assert.ok(openDesktopBtn);
    openDesktopBtn.dispatch("click");
    // Handoff modal renders v0.3.0+ notice, token contract, Tether risk, and STILL has no launchLink
    assert.match(body.textContent, /Requires No1d Swap v0\.3\.0\+/);
    assert.match(body.textContent, new RegExp(ASSET_SPECS.sepolia.USDT.token));
    assert.match(body.textContent, /Issuer risk \(Tether\)/);
    assert.equal(findOne(body, (n) => n.tagName === "A" && n.textContent.includes("Launch")), null);

    // 6a. Valid pinned Mainnet v: 2 USDT and USDC codes inspect & pass resolveOfferForDisplay
    const mainUsdtPinned = encodeInvite({
      network: "mainnet",
      asset: "USDT",
      noidAmount: "100",
      tokenAmount: "64",
      bobNoid: nonSampleNoid,
      bobEth: nonSampleEth,
    });
    assert.equal(mainUsdtPinned.ok, true);
    assert.equal(mainUsdtPinned.raw.contract, "0x921f6A054D99cAf681D74Ca1508476B914F98507");
    assert.equal(mainUsdtPinned.contractPinned, true);
    assert.notEqual(resolveOfferForDisplay({ code: mainUsdtPinned.canonicalCode }), null);

    inspectTextarea.value = mainUsdtPinned.canonicalCode;
    inspectTextarea.dispatch("input");
    assert.match(inspectRegion.textContent, /Requires No1d Swap v0\.3\.0\+/);
    assert.match(inspectRegion.textContent, new RegExp(ASSET_SPECS.mainnet.USDT.token));
    assert.match(inspectRegion.textContent, /0x921f6A054D99cAf681D74Ca1508476B914F98507/);
    assert.match(inspectRegion.textContent, /Issuer risk \(Tether\)/);
    assert.ok(findOne(inspectRegion, (n) => n.tagName === "BUTTON" && n.textContent.includes("Copy")));

    const mainUsdcPinned = encodeInvite({
      network: "mainnet",
      asset: "USDC",
      noidAmount: "20000",
      tokenAmount: "2500",
      bobNoid: nonSampleNoid,
      bobEth: nonSampleEth,
    });
    assert.equal(mainUsdcPinned.ok, true);
    assert.equal(mainUsdcPinned.raw.contract, "0x921f6A054D99cAf681D74Ca1508476B914F98507");
    assert.notEqual(resolveOfferForDisplay({ code: mainUsdcPinned.canonicalCode }), null);

    inspectTextarea.value = mainUsdcPinned.canonicalCode;
    inspectTextarea.dispatch("input");
    assert.match(inspectRegion.textContent, /Requires No1d Swap v0\.3\.0\+/);
    assert.match(inspectRegion.textContent, new RegExp(ASSET_SPECS.mainnet.USDC.token));
    assert.match(inspectRegion.textContent, /0x921f6A054D99cAf681D74Ca1508476B914F98507/);
    assert.match(inspectRegion.textContent, /Issuer risk \(Circle\)/);

    // 6b. Unpinned/wrong Mainnet v: 2 contracts STILL fail closed in Inspector and resolveOfferForDisplay
    for (const wrongContract of [
      toChecksumAddress("0x8888000000000000000000000000000000008888"),
      NETWORK_SPECS.mainnet.pinnedContract, // native ETH HTLC 0x4e364c...
      ASSET_SPECS.sepolia.USDT.pinnedContract, // Sepolia ERC-20 HTLC 0xDD5e29...
    ]) {
      const badMainPayload = Buffer.from(
        JSON.stringify({
          kind: "no1d-swap-invitation",
          v: 2,
          network: "mainnet",
          asset: "USDT",
          token: ASSET_SPECS.mainnet.USDT.token,
          contract: wrongContract,
          contract_version: 1,
          noid_micronoid: "100000000",
          token_amount: "64000000",
          bob_noid: nonSampleNoid,
          bob_eth: nonSampleEth,
        }),
        "utf8",
      );
      const badMainCsum = Buffer.from(sha256(badMainPayload).subarray(0, 4));
      const badMainCode = `no1dinv1:${Buffer.concat([badMainPayload, badMainCsum]).toString("base64url")}`;
      assert.equal(resolveOfferForDisplay({ code: badMainCode }), null);

      inspectTextarea.value = badMainCode;
      inspectTextarea.dispatch("input");
      assert.doesNotMatch(inspectRegion.textContent, /ERC-20 mainnet HTLC not yet deployed/i);
      assert.equal(
        findOne(inspectRegion, (n) => n.tagName === "BUTTON" && n.textContent.includes("Copy")),
        null,
      );
    }

    // 6c. Empty Mainnet USDT/USDC board filter shows pinned-contract empty copy (not "not yet deployed")
    const mainnetFilterBtn = findOne(
      boardRoot,
      (n) => n.tagName === "BUTTON" && n.textContent === "Mainnet",
    );
    assert.ok(mainnetFilterBtn);
    mainnetFilterBtn.dispatch("click");
    usdtFilterBtn.dispatch("click");
    assert.match(
      boardRoot.textContent,
      /No active mainnet NOID \/ USDT offers are currently listed \(built-in samples are Sepolia-only\)\. Paste a mainnet code into the Inspector below to check its format\./,
    );
    assert.doesNotMatch(boardRoot.textContent, /not yet deployed/i);
    usdcFilterBtn.dispatch("click");
    assert.match(
      boardRoot.textContent,
      /No active mainnet NOID \/ USDC offers are currently listed \(built-in samples are Sepolia-only\)\. Paste a mainnet code into the Inspector below to check its format\./,
    );
    assert.doesNotMatch(boardRoot.textContent, /not yet deployed/i);
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test("A1/A2/A3 market-ui.js DOM render: SVG sparkline, SafeTrade book depth, Parano1d reorgs, and clean degradation", async () => {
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

test("H-6: USDT/USDC offer-ref-diff compares NOID/<ASSET> against 1/noidUsd matching ETH sign and magnitude", async () => {
  const elementsById = new Map();
  const boardRoot = new MockNode("div");
  boardRoot.setAttribute("id", "bulletin-board-root");
  elementsById.set("bulletin-board-root", boardRoot);

  const marketRoot = new MockNode("div");
  marketRoot.setAttribute("id", "market-strip-root");
  elementsById.set("market-strip-root", marketRoot);

  const body = new MockNode("body");
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.window = {
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  globalThis.document = {
    readyState: "complete",
    body,
    activeElement: null,
    createElement: (tag) => new MockNode(tag),
    createElementNS: (ns, tag) => new MockNode(tag, ns),
    createTextNode: (txt) => {
      const n = new MockNode("#text");
      n._text = String(txt);
      return n;
    },
    getElementById: (id) => {
      if (elementsById.has(id)) return elementsById.get(id);
      return findOne(body, (n) => n.id === id);
    },
    querySelector: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  try {
    const nowMs = Date.parse("2026-11-26T20:30:00Z");
    // noid_usd = $0.50 -> reference is 2 NOID / USDT and 6,400 NOID / ETH (at $3,200 ETH)
    const snap = parseMarketSnapshot(
      {
        v: 1,
        generated_at: "2026-11-26T20:25:00Z",
        sources: { eth_usd: "CoinGecko + Kraken", noid_usd: "Noidium" },
        eth_usd: 3200,
        noid_usd: 0.5,
        noid_usd_venue: "SafeTrade NOID USDT",
        noid_volume_24h_usd: 15000,
        noid_price_ts: "2026-11-26T20:25:00Z",
        noid_price_stale: false,
        parano1d: { top_producer_share_pct: null, window_blocks: 144, measured_at: "2026-11-26T20:25:00Z" },
        eth_gas_gwei: null,
      },
      nowMs,
    );
    assert.equal(snap.ok, true);
    assert.equal(snap.impliedNoidPerEth, 6400);

    await mountMarketStrip({ snapshot: snap });

    // Real mainnet ETH offer at 9,600 NOID / ETH (50% above 6,400 NOID / ETH reference)
    const nonSampleNoid = encodeBech32m(new Uint8Array(32).fill(0x72), "o");
    const nonSampleEth = toChecksumAddress("0x7200000000000000000000000000000000000072");
    const mainEthEncoded = encodeInvite({
      network: "mainnet",
      ethAmount: "1",
      noidAmount: "9600",
      bobNoid: nonSampleNoid,
      bobEth: nonSampleEth,
    });
    assert.equal(mainEthEncoded.ok, true);

    mountBoardWidgets({
      extraOffers: [
        {
          id: "mainnet-eth-9600",
          code: mainEthEncoded.canonicalCode,
          postedAtUtc: "2026-11-26T20:26:00Z",
        },
      ],
      offersSnapshot: {
        ok: true,
        isSample: true,
        offersVisible: false,
        offers: [],
        relays: [],
      },
      nowMs,
    });

    // Rendered DOM card for 9,600 NOID / ETH displays "50% above reference"
    const diffNodes = findNodes(boardRoot, (n) => n.className === "offer-ref-diff");
    assert.equal(diffNodes.length, 1);
    assert.equal(diffNodes[0].textContent, "50% above reference");

    // Equivalent mainnet-shaped 3 NOID / USDT (and USDC) offer: 300 NOID for 100 USDT
    // Must produce "50% above reference ($1 peg assumed)" — matching ETH's sign and magnitude!
    const usdtAbove = computeOfferReferenceDiffText(
      {
        network: "mainnet",
        asset: "USDT",
        quote_amount: "100",
        noid_amount: "300",
      },
      snap,
    );
    assert.equal(usdtAbove, "50% above reference ($1 peg assumed)");

    const usdcAbove = computeOfferReferenceDiffText(
      {
        network: "mainnet",
        asset: "USDC",
        quote_amount: "100",
        noid_amount: "300",
      },
      snap,
    );
    assert.equal(usdcAbove, "50% above reference ($1 peg assumed)");

    // Below-reference and at-reference parity checks
    assert.equal(
      computeOfferReferenceDiffText(
        { network: "mainnet", asset: "USDT", quote_amount: "100", noid_amount: "100" },
        snap,
      ),
      "50% below reference ($1 peg assumed)",
    );
    assert.equal(
      computeOfferReferenceDiffText(
        { network: "mainnet", asset: "ETH", eth_amount: "1", noid_amount: "3200" },
        snap,
      ),
      "50% below reference",
    );
    assert.equal(
      computeOfferReferenceDiffText(
        { network: "mainnet", asset: "USDT", quote_amount: "100", noid_amount: "200" },
        snap,
      ),
      "at reference ($1 peg assumed)",
    );

    // Works even when eth_usd === null, and stays hidden on Sepolia
    const noEthSnap = parseMarketSnapshot(
      {
        v: 1,
        generated_at: "2026-11-26T20:25:00Z",
        sources: { eth_usd: null, noid_usd: "Noidium" },
        eth_usd: null,
        noid_usd: 0.5,
        noid_usd_venue: "SafeTrade NOID USDT",
        noid_volume_24h_usd: 15000,
        noid_price_ts: "2026-11-26T20:25:00Z",
        noid_price_stale: false,
        parano1d: { top_producer_share_pct: null, window_blocks: 144, measured_at: "2026-11-26T20:25:00Z" },
        eth_gas_gwei: null,
      },
      nowMs,
    );
    assert.equal(
      computeOfferReferenceDiffText(
        { network: "mainnet", asset: "USDT", quote_amount: "100", noid_amount: "300" },
        noEthSnap,
      ),
      "50% above reference ($1 peg assumed)",
    );
    assert.equal(
      computeOfferReferenceDiffText(
        { network: "sepolia", asset: "USDT", quote_amount: "10", noid_amount: "30" },
        noEthSnap,
      ),
      null,
    );
  } finally {
    setCurrentSnapshot(null);
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test("M-11: calculator clears and disables ethUsdInput in USDT/USDC mode and restores it on return to ETH", async () => {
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
    const nowMs = Date.parse("2026-11-26T20:30:00Z");
    const makePayload = (ethUsd) =>
      JSON.stringify({
        v: 1,
        generated_at: "2026-11-26T20:25:00Z",
        sources: { eth_usd: "CoinGecko + Kraken", noid_usd: "Noidium" },
        eth_usd: ethUsd,
        noid_usd: 0.5,
        noid_usd_venue: "SafeTrade NOID USDT",
        noid_volume_24h_usd: 15000,
        noid_price_ts: "2026-11-26T20:25:00Z",
        noid_price_stale: false,
        parano1d: { top_producer_share_pct: null, window_blocks: 144, measured_at: "2026-11-26T20:25:00Z" },
        eth_gas_gwei: null,
      });

    let fetchCount = 0;
    const ethPrices = [3200, 3500];
    const fetchImpl = async () => {
      const bodyStr = makePayload(ethPrices[Math.min(fetchCount++, ethPrices.length - 1)]);
      return {
        ok: true,
        status: 200,
        headers: { get: () => String(Buffer.byteLength(bodyStr, "utf8")) },
        text: async () => bodyStr,
      };
    };

    await mountMarketStrip({ fetchImpl, nowMs });

    const ethUsdInput = findOne(marketRoot, (n) => n.id === "calc-eth-usd");
    const ethBtn = findOne(marketRoot, (n) => n.tagName === "BUTTON" && n.textContent === "NOID / ETH");
    const usdtBtn = findOne(marketRoot, (n) => n.tagName === "BUTTON" && n.textContent === "NOID / USDT");
    const usdcBtn = findOne(marketRoot, (n) => n.tagName === "BUTTON" && n.textContent === "NOID / USDC");
    const refreshBtn = findOne(marketRoot, (n) => n.tagName === "BUTTON" && n.textContent === "Refresh snapshot");
    assert.ok(ethUsdInput && ethBtn && usdtBtn && usdcBtn && refreshBtn);

    // 1. Initial ETH mode populated from live snapshot
    assert.equal(ethUsdInput.value, "3200");
    assert.equal(ethUsdInput.disabled, false);

    // 2. Switching ETH -> USDT stashes "3200", clears input so placeholder shows, and disables input
    usdtBtn.dispatch("click");
    assert.equal(ethUsdInput.value, "");
    assert.equal(ethUsdInput.disabled, true);
    assert.equal(ethUsdInput.getAttribute("placeholder"), "$1 peg assumed (ETH price unused)");

    // 3. Switching USDT -> USDC does NOT overwrite stashed "3200" with ""
    usdcBtn.dispatch("click");
    assert.equal(ethUsdInput.value, "");
    assert.equal(ethUsdInput.disabled, true);

    // 4. Switching USDC -> ETH restores "3200" and re-enables input
    ethBtn.dispatch("click");
    assert.equal(ethUsdInput.value, "3200");
    assert.equal(ethUsdInput.disabled, false);
    assert.equal(ethUsdInput.getAttribute("placeholder"), "Reference ETH USD");

    // 5. User-edited custom value survives ETH -> USDT -> ETH
    ethUsdInput.value = "4000";
    ethUsdInput.dispatch("input");
    usdtBtn.dispatch("click");
    assert.equal(ethUsdInput.value, "");
    assert.equal(ethUsdInput.disabled, true);
    ethBtn.dispatch("click");
    assert.equal(ethUsdInput.value, "4000");
    assert.equal(ethUsdInput.disabled, false);

    // 6. Snapshot refresh while in USDT mode does NOT populate disabled ethUsdInput,
    //    but updates the stashed live quote so returning to ETH restores "3500"
    usdtBtn.dispatch("click");
    assert.equal(ethUsdInput.value, "");
    refreshBtn.dispatch("click");
    await new Promise((r) => setImmediate(r));
    assert.equal(ethUsdInput.value, "");
    assert.equal(ethUsdInput.disabled, true);
    ethBtn.dispatch("click");
    assert.equal(ethUsdInput.value, "3500");
    assert.equal(ethUsdInput.disabled, false);
  } finally {
    setCurrentSnapshot(null);
    globalThis.document = prevDoc;
  }
});

test("L-14, L-15, L-16, L-18 & M-11 CSS/HTML/README static audit fixes", () => {
  const mainCss = readFileSync(path.join(ROOT_DIR, "styles", "main.css"), "utf8");
  // L-14: .seg wraps on narrow mobile screens
  assert.match(mainCss, /\.seg\s*\{[^}]*flex-wrap:\s*wrap;[^}]*max-width:\s*100%;/s);
  // M-11: disabled input styling + non-disabled hover selector
  assert.match(mainCss, /\.form-input:not\(:disabled\):hover,/);
  assert.match(
    mainCss,
    /\.form-input:disabled\s*\{\s*opacity:\s*0\.55;\s*cursor:\s*not-allowed;\s*border-color:\s*var\(--rule\);\s*\}/,
  );

  // L-15: explicit ETH demo lookup rather than hardcoded DEMO_OFFERS[0]
  assert.doesNotMatch(src, /const firstSepolia = DEMO_OFFERS\[0\] \|\| null;/);
  assert.match(src, /const firstSepolia =\s*DEMO_OFFERS\.find\(/);

  // L-16: zero double-space or stray-space typos around v0.3.1 in index.html
  const html = allPagesHtml();
  assert.doesNotMatch(html, /v0\.3\.1<\/span>\s+\./);
  assert.doesNotMatch(html, /v0\.3\.1<\/span> {2,}for /);
  // Live signed v0.3.1 release links active
  assert.match(html, /releases\/tag\/v0\.3\.1/);

  // L-18: assets/fonts/README.md matches Inter-OFL.txt copyright verbatim
  const fontsReadme = readFileSync(path.join(ROOT_DIR, "assets", "fonts", "README.md"), "utf8");
  const interOfl = readFileSync(path.join(ROOT_DIR, "assets", "fonts", "Inter-OFL.txt"), "utf8");
  assert.match(interOfl, /^Copyright \(c\) 2016 The Inter Project Authors/);
  assert.match(fontsReadme, /Copyright \(c\) 2016 The Inter Project Authors/);
  assert.doesNotMatch(fontsReadme, /Copyright 2020 The Inter Project Authors/);
});

test("v0.3.0 ERC-20 launch copy: caps, Tether/Circle issuer risks, #contracts Mainnet pins, and zero placeholders/inline styles", () => {
  const html = allPagesHtml();

  // Security invariants: zero inline styles, zero 5E9011 Sepolia placeholders, zero stale undeployed copy, signed v0.3.0 downloads live
  assert.doesNotMatch(html, /\sstyle\s*=/i, "index.html must contain zero inline style attributes");
  assert.doesNotMatch(html, /5e9011/i, "index.html must contain zero Sepolia 5E9011 placeholder strings");
  assert.doesNotMatch(html, /Not yet deployed — fail-closed/i, "index.html must not claim Mainnet HTLCPoseidonERC20 is undeployed");
  assert.doesNotMatch(html, /fail-closed until deployed/i, "index.html hero must not claim Mainnet ERC-20 is undeployed");
  assert.doesNotMatch(html, /releases\/tag\/v0\.2\.1/, "download links must point to signed v0.3.1 release");
  assert.doesNotMatch(html, /releases\/tag\/v0\.3\.0/, "download links must point to signed v0.3.1 release");
  assert.match(html, /releases\/tag\/v0\.3\.1/);

  // USDT listed before USDC in title, hero, caps, stablecoin risks, contracts, and download copy
  assert.match(html, /NOID ↔ ETH, USDT &amp; USDC/);
  assert.match(html, /v0\.3\.1.*NOID.*USDT.*NOID.*USDC/s);

  // Per-swap caps: Mainnet only (20,000 NOID / 1 ETH / 2,500 USDT / 2,500 USDC); the page names no test network
  assert.match(html, /20,000 NOID/);
  assert.match(html, /1 ETH/);
  assert.match(html, /2,500 USDT/);
  assert.match(html, /2,500 USDC/);
  assert.ok(
    html.indexOf("2,500 USDT") < html.indexOf("2,500 USDC"),
    "Mainnet caps must list USDT before USDC",
  );
  assert.doesNotMatch(html, /sepolia|testnet|test network|rehearsal/i, "the site pages are mainnet only: no test network is named");
  assert.doesNotMatch(html, /0\.01 ETH|\b25 USDT|\b25 USDC/, "no test-network caps are listed");

  // limits.html: honest stablecoin issuer & gas risk disclosures
  const limitsHtml = readPage("limits.html");
  const limitsStart = limitsHtml.indexOf('id="limits"');
  const contractsStart = limitsHtml.indexOf('id="contracts"');
  const trackStart = limitsHtml.indexOf('class="track-grid"');
  assert.ok(limitsStart > 0 && contractsStart > limitsStart && trackStart > contractsStart);
  const limitsSection = limitsHtml.slice(limitsStart, contractsStart);

  assert.match(limitsSection, /HTLCPoseidonERC20/);
  assert.match(limitsSection, /no owner,\s*no pause,\s*no upgrade/i);
  assert.match(limitsSection, /Tether\s*\(USDT\)/);
  assert.match(limitsSection, /Circle\s*\(USDC\)/);
  assert.match(limitsSection, /freeze or blacklist/i);
  assert.match(limitsSection, /pause transfers/i);
  assert.match(limitsSection, /upgrade token proxies/i);
  assert.match(limitsSection, /\$1.*depeg/i);
  assert.match(limitsSection, /Alice needs a small amount of ETH for gas/i);
  assert.match(limitsSection, /Bob sweeps ERC-20 before ETH/i);

  // #contracts pinned contracts section: HTLCPoseidonV2 beside pinned Mainnet HTLCPoseidonERC20
  const contractsSection = limitsHtml.slice(contractsStart, trackStart);
  assert.match(contractsSection, /HTLCPoseidonV2/);
  assert.match(contractsSection, /0x4e364cC86EdBF307CC6F336F3a72e1a24d284D70/);
  assert.match(contractsSection, /HTLCPoseidonERC20/);
  assert.equal(ASSET_SPECS.mainnet.USDT.pinnedContract, "0x921f6A054D99cAf681D74Ca1508476B914F98507");
  assert.equal(ASSET_SPECS.mainnet.USDC.pinnedContract, "0x921f6A054D99cAf681D74Ca1508476B914F98507");
  assert.match(contractsSection, new RegExp(ASSET_SPECS.mainnet.USDT.pinnedContract));
  assert.match(contractsSection, new RegExp(ERC20_HTLC_CODE_HASH));
  assert.match(contractsSection, /<span class="chip chip-safe">HTLCPoseidonERC20 · USDT &amp; USDC<\/span>/);
  assert.equal(
    (contractsSection.match(/<span class="badge badge-mainnet">Mainnet · Sourcify exact match<\/span>/g) || []).length,
    2,
    "#contracts must show Mainnet · Sourcify exact match on both HTLCPoseidonV2 and HTLCPoseidonERC20",
  );
  assert.match(contractsSection, /Deployed 2026-12-01 UTC \(block 26,537,894\)/);
  assert.match(contractsSection, new RegExp(ASSET_SPECS.mainnet.USDT.token));
  assert.match(contractsSection, new RegExp(ASSET_SPECS.mainnet.USDC.token));
  assert.match(contractsSection, /Tether.*6 dec/i);
  assert.match(contractsSection, /Circle.*6 dec/i);
  assert.ok(
    contractsSection.indexOf(ASSET_SPECS.mainnet.USDT.token) <
      contractsSection.indexOf(ASSET_SPECS.mainnet.USDC.token),
    "#contracts must list canonical Mainnet USDT before USDC",
  );
  assert.match(contractsSection, /keccak256/i);
  assert.match(contractsSection, /js\/invite-codec\.js/);
  assert.match(contractsSection, /swap-cli\/src\/params\.rs/);
});

test("social preview metadata: self-hosted 1200x630 og-card.png, Open Graph & Twitter tags, and consistent data-release-version", () => {
  const html = readFileSync(path.join(ROOT_DIR, "index.html"), "utf8");
  const ogCardPath = path.join(ROOT_DIR, "assets", "og-card.png");
  assert.equal(existsSync(ogCardPath), true, "assets/og-card.png must exist");

  const png = readFileSync(ogCardPath);
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "og-card.png must be a valid PNG");
  assert.equal(png.subarray(12, 16).toString("ascii"), "IHDR", "og-card.png must start with IHDR chunk");
  assert.equal(png.readUInt32BE(16), 1200, "og-card.png width must be 1200px");
  assert.equal(png.readUInt32BE(20), 630, "og-card.png height must be 630px");

  assert.match(html, /<link rel="canonical" href="https:\/\/no1dswap\.github\.io\/">/);
  assert.match(html, /<meta property="og:type" content="website">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/no1dswap\.github\.io\/">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/no1dswap\.github\.io\/assets\/og-card\.png">/);
  assert.match(html, /<meta property="og:image:width" content="1200">/);
  assert.match(html, /<meta property="og:image:height" content="630">/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, /<meta name="twitter:site" content="@No1dSwap">/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/no1dswap\.github\.io\/assets\/og-card\.png">/);

  const releaseSpans = [...allPagesHtml().matchAll(/<span data-release-version>([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.ok(releaseSpans.length >= 6, "expected data-release-version spans on the site pages");
  for (const ver of releaseSpans) {
    assert.equal(ver, "v0.3.1", `stale static data-release-version span: ${ver}`);
  }
});

// ---------------------------------------------------------------------------
// Solana devnet (v: 3) and Bitcoin signet (v: 4) test-network UI
// ---------------------------------------------------------------------------

import { encodeChainInvite } from "../js/invite-codec.js";
import { parseOffersSnapshot } from "../js/offers-data.js";
import { DEMO_OFFERS } from "../js/sample-offers.js";
import { CHAIN_FIXTURES } from "./chain-fixtures.mjs";

function chainWireCode(obj) {
  const payload = Buffer.from(JSON.stringify(obj), "utf8");
  const csum = Buffer.from(sha256(payload).subarray(0, 4));
  return `no1dinv1:${Buffer.concat([payload, csum]).toString("base64url")}`;
}

function makeChainSnapshot(nowMs) {
  const entry = (n, code) => ({
    event_id: "00000" + "abcdef0123456789"[n].repeat(59),
    d: String(n).repeat(32),
    pubkey: "abcdef0123456789"[n].repeat(64),
    created_at: "2026-11-26T20:25:00Z",
    expires_at: "2026-11-26T22:25:00Z",
    pow_bits: 16,
    code,
    note: "preview",
    liveness: { status: "online", last_seen_at: "2026-11-26T20:28:00Z", has_heartbeat: true },
    relays: ["wss://relay.example.org"],
  });
  return parseOffersSnapshot(
    {
      v: 1,
      sample: false,
      generated_at: "2026-11-26T20:29:00Z",
      min_pow_bits: 16,
      relays: [],
      offers: [
        entry(1, CHAIN_FIXTURES.solDevnetSol.code),
        entry(2, CHAIN_FIXTURES.solDevnetUsdc.code),
        entry(3, CHAIN_FIXTURES.btcSignet.code),
      ],
    },
    nowMs,
  );
}

function withMockDocument(fn) {
  const elementsById = new Map();
  const boardRoot = new MockNode("div");
  boardRoot.setAttribute("id", "bulletin-board-root");
  elementsById.set("bulletin-board-root", boardRoot);
  const toolRoot = new MockNode("div");
  toolRoot.setAttribute("id", "invite-tool-root");
  elementsById.set("invite-tool-root", toolRoot);
  const body = new MockNode("body");
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.window = { setTimeout: () => 1, clearTimeout: () => {} };
  globalThis.document = {
    readyState: "complete",
    body,
    activeElement: null,
    createElement: (tag) => new MockNode(tag),
    createElementNS: (ns, tag) => new MockNode(tag, ns),
    createTextNode: (txt) => {
      const n = new MockNode("#text");
      n._text = String(txt);
      return n;
    },
    getElementById: (id) => elementsById.get(id) || findOne(body, (n) => n.id === id),
    querySelector: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  try {
    return fn({ boardRoot, toolRoot, body });
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
}

test("Solana devnet and Bitcoin signet offers render as labelled test-network cards with devnet/signet filters", () => {
  const nowMs = Date.parse("2026-11-26T20:30:00Z");
  withMockDocument(({ boardRoot, body }) => {
    mountBoardWidgets({ offersSnapshot: makeChainSnapshot(nowMs), nowMs });
    const text = boardRoot.textContent;

    // Clear test-network labelling, never a mainnet badge on these cards.
    assert.match(text, /Solana Devnet \(test network\)/);
    assert.match(text, /Bitcoin Signet \(test network\)/);
    assert.match(text, /Real NOID · Test SOL/);
    assert.match(text, /Real NOID · Test USDC/);
    assert.match(text, /Real NOID · Test BTC/);
    assert.match(text, /Test network only/);
    assert.match(text, /NOID \/ SOL/);
    assert.match(text, /NOID \/ BTC/);
    assert.match(text, /5,000 NOID \/ SOL/);
    assert.match(text, /0\.001/);
    assert.match(text, /Bob's Solana address/);
    assert.match(text, /Bob's Bitcoin public key/);
    assert.match(text, /does not pin devnet programs/);
    assert.match(text, /Issuer risk \(Circle\): USDC is a centralized SPL token/);
    assert.doesNotMatch(text, /not yet deployed/i);
    assert.doesNotMatch(text, /no1d-invite/);
    assert.equal(findOne(boardRoot, (n) => n.tagName === "A" && /no1d-invite/.test(n.getAttribute("href") || "")), null);

    const networkGroup = findOne(boardRoot, (n) => n.getAttribute("aria-labelledby") === "board-network-filter-label");
    assert.deepEqual(
      networkGroup.children.map((b) => b.textContent),
      ["All", "Mainnet", "Sepolia", "Solana devnet (test)", "Bitcoin signet (test)"],
    );
    const pairGroup = findOne(boardRoot, (n) => n.getAttribute("aria-labelledby") === "board-pair-filter-label");
    const [pairAll, , , pairUsdc, pairSol, pairBtc] = pairGroup.children;

    networkGroup.children[3].dispatch("click"); // Solana devnet
    assert.match(boardRoot.textContent, /Solana Devnet \(test network\)/);
    assert.doesNotMatch(boardRoot.textContent, /Bitcoin Signet \(test network\)/);
    assert.doesNotMatch(boardRoot.textContent, /Sample listing \(Sepolia\)/);

    networkGroup.children[4].dispatch("click"); // Bitcoin signet
    assert.match(boardRoot.textContent, /Bitcoin Signet \(test network\)/);
    assert.doesNotMatch(boardRoot.textContent, /Solana Devnet \(test network\)/);
    networkGroup.children[0].dispatch("click");

    pairSol.dispatch("click");
    assert.match(boardRoot.textContent, /Real NOID · Test SOL/);
    assert.doesNotMatch(boardRoot.textContent, /Real NOID · Test BTC/);
    assert.doesNotMatch(boardRoot.textContent, /Real NOID · Test USDC/);
    pairBtc.dispatch("click");
    assert.match(boardRoot.textContent, /Real NOID · Test BTC/);
    assert.doesNotMatch(boardRoot.textContent, /Real NOID · Test SOL/);
    pairUsdc.dispatch("click");
    assert.match(boardRoot.textContent, /Solana Devnet \(test network\)/);
    assert.match(boardRoot.textContent, /Sepolia Testnet|Sepolia/);
    pairAll.dispatch("click");

    // Desktop handoff for a Solana card is copy-only: no link element and no no1d-invite text.
    networkGroup.children[3].dispatch("click");
    const openBtn = findOne(boardRoot, (n) => n.tagName === "BUTTON" && n.textContent === "Open in Desktop");
    assert.ok(openBtn);
    openBtn.dispatch("click");
    assert.match(body.textContent, /Test network invitation: copy the code/);
    assert.match(body.textContent, /no1dinv1:/);
    assert.match(body.textContent, /copy-only handoff/);
    assert.equal(findOne(body, (n) => n.tagName === "A"), null);
    assert.doesNotMatch(body.textContent, /no1d-invite/);
    assert.equal(findOne(body, (n) => n.tagName === "BUTTON" && /Launch/i.test(n.textContent)), null);
    const copyBtn = findOne(body, (n) => n.tagName === "BUTTON" && n.textContent === "Copy no1dinv1: Code");
    assert.ok(copyBtn);
  });
});

test("Inspector reads Solana and Bitcoin test-network codes and refuses mainnet, secrets, and sample Bob addresses", () => {
  const nowMs = Date.parse("2026-11-26T20:30:00Z");
  withMockDocument(({ toolRoot }) => {
    mountBoardWidgets({ offersSnapshot: makeChainSnapshot(nowMs), nowMs });
    const input = findOne(toolRoot, (n) => n.id === "inspect-code-input");
    const region = findOne(toolRoot, (n) => n.id === "inspect-result-region");
    const inspect = (value) => {
      input.value = value;
      input.dispatch("input");
      return region.textContent;
    };
    const hasCopy = () => findOne(region, (n) => n.tagName === "BUTTON" && n.textContent === "Copy no1dinv1:") !== null;
    const hasLink = () => findOne(region, (n) => n.tagName === "A") !== null;

    const solUsdc = inspect(CHAIN_FIXTURES.solDevnetUsdc.code);
    assert.match(solUsdc, /Test network only/);
    assert.match(solUsdc, /Solana Devnet \(test network\)/);
    assert.match(solUsdc, /NOID \/ USDC/);
    assert.match(solUsdc, /10 USDC/);
    assert.match(solUsdc, /\(10000000 base units · 6 dec\)/);
    assert.match(solUsdc, /12\.5 NOID/);
    assert.match(solUsdc, new RegExp(CHAIN_FIXTURES.solDevnetUsdc.invite.program));
    assert.match(solUsdc, /SPL mint \(USDC, pinned\)/);
    assert.match(solUsdc, /Within Solana Devnet \(test network\) caps \(≤ 20 NOID, ≤ 25 USDC\)/);
    assert.match(solUsdc, /freeze token accounts/);
    assert.doesNotMatch(solUsdc, /Pinned contract/);
    assert.equal(hasCopy(), true);
    assert.equal(hasLink(), false);

    const solSol = inspect(CHAIN_FIXTURES.solDevnetSol.code);
    assert.match(solSol, /\(1000000 lamports · 9 dec\)/);
    assert.match(solSol, /Within Solana Devnet \(test network\) caps \(≤ 20 NOID, ≤ 0\.5 SOL\)/);
    assert.doesNotMatch(solSol, /Issuer risk/);

    const btc = inspect(CHAIN_FIXTURES.btcSignet.code);
    assert.match(btc, /Bitcoin Signet \(test network\)/);
    assert.match(btc, /\(100000 sats · 8 dec\)/);
    assert.match(btc, /Bob's Bitcoin public key/);
    assert.match(btc, new RegExp(CHAIN_FIXTURES.btcSignet.invite.bob_btc_pubkey));
    assert.match(btc, /Within Bitcoin Signet \(test network\) caps \(≤ 20 NOID, ≤ 0\.02 BTC\)/);
    assert.equal(hasLink(), false);

    // Local rehearsal networks are readable but labelled.
    assert.match(inspect(CHAIN_FIXTURES.btcRegtest.code), /Bitcoin Regtest \(test network\)/);
    assert.match(inspect(CHAIN_FIXTURES.solLocalnetSol.code), /Solana Localnet \(test network\)/);

    // Raw JSON and URI forms are inspection-only.
    const jsonText = inspect(JSON.stringify(CHAIN_FIXTURES.btcSignet.invite));
    assert.match(jsonText, /inspection only/);
    assert.equal(hasCopy(), false);
    const uriText = inspect(`no1d-invite://invite?code=${encodeURIComponent(CHAIN_FIXTURES.btcSignet.code)}`);
    assert.match(uriText, /inspection only/);
    assert.equal(hasCopy(), false);

    // Bitcoin mainnet is refused fail-closed; Solana mainnet with wrong program is refused with no copy or handoff.
    const btcRefused = inspect(chainWireCode({ ...CHAIN_FIXTURES.btcSignet.invite, network: "mainnet" }));
    assert.match(btcRefused, /Refused — mainnet is disabled for this chain/);
    assert.equal(hasCopy(), false);
    assert.equal(findOne(region, (n) => n.tagName === "BUTTON" && n.textContent === "Open in Desktop"), null);

    const solWrongProg = inspect(chainWireCode({ ...CHAIN_FIXTURES.solDevnetSol.invite, network: "mainnet" }));
    assert.match(solWrongProg, /does not match the pinned mainnet program ID/);
    assert.equal(hasCopy(), false);
    assert.equal(findOne(region, (n) => n.tagName === "BUTTON" && n.textContent === "Open in Desktop"), null);

    const solMainOk = inspect(
      chainWireCode({
        ...CHAIN_FIXTURES.solDevnetSol.invite,
        network: "mainnet",
        program: "28uXQfRZ6XRRMDbet4XCPKvikuigLwxyz4uKLNucL1TW",
      }),
    );
    assert.match(solMainOk, /Solana HTLC program \(mainnet, pinned\)/);
    assert.ok(findOne(region, (n) => n.tagName === "BUTTON" && n.textContent === "Open in Desktop"));
    assert.match(
      inspect(chainWireCode({ ...CHAIN_FIXTURES.btcSignet.invite, seed: "x" })),
      /secret or key material/,
    );

    // A built-in sample Bob NOID address disables copy and handoff.
    const sampleBob = decodeInvite(DEMO_OFFERS[0].code).fields.bob_noid;
    const sampleCode = encodeChainInvite({ ...CHAIN_FIXTURES.btcSignet.invite, bob_noid: sampleBob }).canonicalCode;
    const sampleText = inspect(sampleCode);
    assert.match(sampleText, /Built-in sample Bob address/);
    assert.equal(hasCopy(), false);
    assert.equal(findOne(region, (n) => n.tagName === "BUTTON" && n.textContent === "Open in Desktop"), null);
  });
});

test("Solana and Bitcoin UI code keeps the CSP invariants and no launch link", () => {
  assert.doesNotMatch(src, /Open in Desktop \(no1d-invite:\)/);
  assert.match(src, /function openChainHandoff\(decoded\)/);
  assert.match(src, /const CHAIN_DESKTOP_NOTE =/);
  // The copy-only chain handoff never builds a no1d-invite: URI.
  const chainHandoff = src.slice(src.indexOf("function openChainHandoff"), src.indexOf("return { openHandoff, closeModal };"));
  assert.doesNotMatch(chainHandoff, /buildInviteUri|URI_PREFIX|href|launchLink/);
  const codec = readFileSync(new URL("../js/invite-codec.js", import.meta.url), "utf8");
  for (const [name, text] of [["invite-codec.js", codec], ["board-ui.js", src]]) {
    assert.doesNotMatch(text, /\.innerHTML\b|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function/, name);
    assert.doesNotMatch(text, /https?:\/\//, `${name} must carry no third-party URL`);
  }
});
