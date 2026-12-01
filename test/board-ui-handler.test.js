import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  ASSET_SPECS,
  decodeInvite,
  encodeBech32m,
  sha256,
  toChecksumAddress,
} from "../js/invite-codec.js";
import { mountBoardWidgets, resolveOfferForDisplay } from "../js/board-ui.js";
import { parseMarketSnapshot } from "../js/market-data.js";
import { mountMarketStrip } from "../js/market-ui.js";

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

test("v0.3.0 ERC-20 UI: zero HTML sinks/inline styles, pair filter (USDT before USDC), card details, Inspector, Handoff, and Sepolia v2 builder", async () => {
  // Static check: zero HTML-string sinks and zero inline style assignments across board-ui.js & market-ui.js
  for (const rel of ["../js/board-ui.js", "../js/market-ui.js"]) {
    const code = readFileSync(new URL(rel, import.meta.url), "utf8");
    assert.doesNotMatch(code, /\.innerHTML\s*=/);
    assert.doesNotMatch(code, /\.outerHTML\s*=/);
    assert.doesNotMatch(code, /insertAdjacentHTML\s*\(/);
    assert.doesNotMatch(code, /document\.write\s*\(/);
    assert.doesNotMatch(code, /\.style\.[a-zA-Z]+\s*=/);
    assert.doesNotMatch(code, /setAttribute\(\s*["']style["']/);
  }

  // Minimal mock DOM
  class MockNode {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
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
      this.attrs.set(k, String(v));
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

  const findAll = (node, pred, out = []) => {
    if (pred(node)) out.push(node);
    for (const c of node.children || []) findAll(c, pred, out);
    return out;
  };
  const findOne = (node, pred) => findAll(node, pred)[0] || null;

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
    assert.deepEqual(pairLabels, ["All", "NOID / ETH", "NOID / USDT", "NOID / USDC"]);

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

    // 6. Mainnet v: 2 code (undeployed ERC-20 HTLC) fails closed in Inspector and resolveOfferForDisplay
    const mainUsdtPayload = Buffer.from(
      JSON.stringify({
        kind: "no1d-swap-invitation",
        v: 2,
        network: "mainnet",
        asset: "USDT",
        token: ASSET_SPECS.mainnet.USDT.token,
        contract: toChecksumAddress("0x8888000000000000000000000000000000008888"),
        contract_version: 1,
        noid_micronoid: "100000000",
        token_amount: "64000000",
        bob_noid: nonSampleNoid,
        bob_eth: nonSampleEth,
      }),
      "utf8",
    );
    const mainUsdtCsum = Buffer.from(sha256(mainUsdtPayload).subarray(0, 4));
    const mainUsdtCode = `no1dinv1:${Buffer.concat([mainUsdtPayload, mainUsdtCsum]).toString("base64url")}`;
    assert.equal(resolveOfferForDisplay({ code: mainUsdtCode }), null);

    inspectTextarea.value = mainUsdtCode;
    inspectTextarea.dispatch("input");
    assert.match(inspectRegion.textContent, /ERC-20 mainnet HTLC not yet deployed/i);
    assert.equal(
      findOne(inspectRegion, (n) => n.tagName === "BUTTON" && n.textContent.includes("Copy")),
      null,
    );
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});
