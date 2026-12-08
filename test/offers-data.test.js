import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  ASSET_SPECS,
  NETWORK_SPECS,
  encodeBech32m,
  encodeInvite,
  sha256,
  toChecksumAddress,
} from "../js/invite-codec.js";
import {
  EXPIRE_AFTER_MS,
  LIVENESS_ONLINE_MS,
  LIVENESS_RECENT_MS,
  MAX_FUTURE_SKEW_MS,
  MAX_OFFERS_BYTES,
  OFFERS_SNAPSHOT_URL,
  STALE_AFTER_MS,
  computeLivenessBucket,
  formatPubkeyShort,
  getCurrentOffersSnapshot,
  loadSameOriginOffersSnapshot,
  onOffersSnapshotChange,
  parseOffersSnapshot,
  setCurrentOffersSnapshot,
} from "../js/offers-data.js";
import { parseMarketSnapshot } from "../js/market-data.js";
import { mountMarketStrip } from "../js/market-ui.js";
import { mountBoardWidgets, resolveOfferForDisplay } from "../js/board-ui.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const OFFERS_JSON_PATH = path.resolve(ROOT_DIR, "data", "offers.json");

const BASE_NOW_MS = Date.parse("2026-11-26T20:30:00Z");

function makeTestNoidAddr(seed) {
  const bytes = new Uint8Array(32);
  bytes[0] = 0x42;
  for (let i = 1; i < 32; i++) bytes[i] = (seed * 29 + i * 7) & 0xff;
  return encodeBech32m(bytes, "o");
}

function makeTestEthAddr(seed) {
  const hex = seed.toString(16).padStart(4, "0");
  return toChecksumAddress(`0x110000000000000000000000000000000000${hex}`);
}

function makeValidInviteCode({
  network = "mainnet",
  noidAmount = "100",
  ethAmount = "0.02",
  seed = 1,
  contract = undefined,
  contractVersion = 1,
} = {}) {
  const enc = encodeInvite({
    network,
    noidAmount,
    ethAmount,
    bobNoid: makeTestNoidAddr(seed),
    bobEth: makeTestEthAddr(seed),
    ...(contract ? { contract } : {}),
    contractVersion,
  });
  assert.equal(enc.ok, true, `encodeInvite failed: ${enc.error}`);
  return enc.canonicalCode;
}

function makePowEventId(fillChar, zeroNibbles = 5) {
  return "0".repeat(zeroNibbles) + fillChar.repeat(64 - zeroNibbles);
}

function makeRawOffer(overrides = {}) {
  const code = overrides.code || makeValidInviteCode();
  return {
    event_id: makePowEventId("a"),
    d: "1".repeat(32),
    pubkey: "b".repeat(64),
    created_at: "2026-11-26T20:25:00Z",
    expires_at: "2026-11-26T22:25:00Z",
    pow_bits: 16,
    code,
    note: "Small test offer",
    liveness: {
      status: "online",
      last_seen_at: "2026-11-26T20:28:00Z",
      has_heartbeat: true,
    },
    flags: {
      duplicate_payload: false,
      is_earliest_payload: true,
      earliest_pubkey: "b".repeat(64),
      repeated_bob_address: false,
    },
    relays: ["wss://relay.example.org"],
    ...overrides,
  };
}

function makeRawSnapshot(overrides = {}) {
  return {
    v: 1,
    sample: false,
    generated_at: "2026-11-26T20:29:00Z",
    min_pow_bits: 16,
    relays: [
      {
        url: "wss://relay.example.org",
        ok: true,
        events_received: 2,
        events_accepted: 1,
      },
    ],
    offers: [makeRawOffer()],
    ...overrides,
  };
}

test("offers snapshot accepts an optional boolean truncated per relay and drops relay entries with a non-boolean one", () => {
  const base = { url: "wss://relay.example.org", ok: true, events_received: 2, events_accepted: 1 };
  const parse = (relays) => parseOffersSnapshot(makeRawSnapshot({ relays }), BASE_NOW_MS);
  assert.equal(parse([base]).relays[0].truncated, false);
  assert.equal(parse([{ ...base, truncated: true }]).relays[0].truncated, true);
  assert.equal(parse([{ ...base, truncated: false }]).relays[0].truncated, false);
  assert.equal(parse([{ ...base, truncated: "true" }]).relays.length, 0);
  assert.equal(parse([{ ...base, truncated: 1 }]).relays.length, 0);
});

test("default data/offers.json is clearly sample-labelled, <= 1 MB, has zero fake mainnet offers, and sample snapshots never render as live", () => {
  const raw = fs.readFileSync(OFFERS_JSON_PATH, "utf8");
  assert.ok(Buffer.byteLength(raw, "utf8") <= MAX_OFFERS_BYTES);

  const snap = parseOffersSnapshot(raw, BASE_NOW_MS);
  assert.equal(snap.ok, true);
  assert.equal(snap.isSample, true);
  assert.equal(snap.offersVisible, false);
  assert.equal(snap.offers.length, 0);

  // Even if a sample:true snapshot contains valid mainnet offers, it MUST NOT expose them as live
  const sampleWithOffers = parseOffersSnapshot(
    makeRawSnapshot({ sample: true, offers: [makeRawOffer()] }),
    BASE_NOW_MS,
  );
  assert.equal(sampleWithOffers.ok, true);
  assert.equal(sampleWithOffers.isSample, true);
  assert.equal(sampleWithOffers.offersVisible, false);
  assert.equal(sampleWithOffers.offers.length, 0);
  assert.equal(sampleWithOffers.droppedCount, 1);
});

test("parseOffersSnapshot enforces fail-closed limits, BOM, schema version, and age thresholds (<=30m fresh, >30m stale, >6h hidden)", () => {
  // Invalid payloads fail closed
  const invalidPayloads = [
    null,
    "not-json",
    "\ufeff" + JSON.stringify(makeRawSnapshot()),
    " ".repeat(MAX_OFFERS_BYTES + 1),
    makeRawSnapshot({ v: 2 }),
    makeRawSnapshot({ generated_at: "2026-02-31T00:00:00Z" }),
    makeRawSnapshot({ generated_at: "2026-11-26T20:35:01Z" }), // > 5 min future
    makeRawSnapshot({ offers: "not-an-array" }),
    makeRawSnapshot({ min_pow_bits: -1 }),
    makeRawSnapshot({ min_pow_bits: 300 }),
    makeRawSnapshot({ sample: "yes" }),
  ];
  for (const bad of invalidPayloads) {
    const res = parseOffersSnapshot(bad, BASE_NOW_MS);
    assert.equal(res.ok, false);
    assert.equal(res.offersVisible, false);
    assert.equal(res.offers.length, 0);
  }

  // <= 30 min: fresh
  const genMs = Date.parse("2026-11-26T20:00:00Z");
  const snapObj = makeRawSnapshot({
    generated_at: "2026-11-26T20:00:00Z",
    offers: [
      makeRawOffer({
        created_at: "2026-11-26T19:55:00Z",
        expires_at: "2026-11-27T05:00:00Z",
        liveness: { status: "online", last_seen_at: "2026-11-26T19:58:00Z", has_heartbeat: true },
      }),
    ],
  });
  const fresh = parseOffersSnapshot(snapObj, genMs + STALE_AFTER_MS);
  assert.equal(fresh.ok, true);
  assert.equal(fresh.freshness, "fresh");
  assert.equal(fresh.isStale, false);
  assert.equal(fresh.offersVisible, true);
  assert.equal(fresh.offers.length, 1);

  // 31 min: stale (still visible, marked stale, and liveness degrades independently!)
  const stale = parseOffersSnapshot(snapObj, genMs + STALE_AFTER_MS + 60_000);
  assert.equal(stale.ok, true);
  assert.equal(stale.freshness, "stale");
  assert.equal(stale.isStale, true);
  assert.equal(stale.offersVisible, true);
  assert.equal(stale.offers.length, 1);
  // 33 min since last_seen_at -> "recent", even though raw JSON claimed "online"
  assert.equal(stale.offers[0].liveness.status, "recent");

  // > 6 h: expired (offers hidden fail-closed)
  const expired = parseOffersSnapshot(snapObj, genMs + EXPIRE_AFTER_MS + 60_000);
  assert.equal(expired.ok, true);
  assert.equal(expired.freshness, "expired");
  assert.equal(expired.isExpired, true);
  assert.equal(expired.offersVisible, false);
  assert.equal(expired.offers.length, 0);
});

test("parseOffersSnapshot defense-in-depth: refuses unpinned contracts, expired offers, raw JSON codes, bad PoW, and ignores tampered metadata", () => {
  const unpinnedCode = makeValidInviteCode({
    network: "mainnet",
    contract: toChecksumAddress("0xdead00000000000000000000000000000000beef"),
    seed: 9,
  });
  const validMainnetCode = makeValidInviteCode({
    network: "mainnet",
    noidAmount: "500",
    ethAmount: "0.1",
    seed: 2,
  });

  // Construct tampered offer with misleading top-level fields (must be completely ignored)
  const tamperedValid = makeRawOffer({
    event_id: makePowEventId("c"),
    d: "2".repeat(32),
    pubkey: "d".repeat(64),
    code: validMainnetCode,
    eth_amount: "999.0",
    noid_amount: "1",
    network: "sepolia",
    bob_eth: "0x0000000000000000000000000000000000000001",
    uri: "javascript:alert(1)",
    note: "Clean\u202E\u200B\u3164 note\u0301\u0302\u0303\u0304",
  });

  // Raw JSON invitation (no `no1dinv1:` prefix) must be refused
  const rawJsonCode = JSON.stringify({
    kind: "no1d-swap-invitation",
    v: 1,
    network: "mainnet",
    contract: NETWORK_SPECS.mainnet.pinnedContract,
    contract_version: 1,
    noid_micronoid: "100000000",
    eth_wei: "20000000000000000",
    bob_noid: makeTestNoidAddr(5),
    bob_eth: makeTestEthAddr(5),
  });

  const snap = parseOffersSnapshot(
    makeRawSnapshot({
      min_pow_bits: 16,
      offers: [
        tamperedValid,
        // Unpinned contract -> dropped
        makeRawOffer({ event_id: makePowEventId("1"), d: "a".repeat(32), code: unpinnedCode }),
        // Raw JSON instead of no1dinv1: -> dropped
        makeRawOffer({ event_id: makePowEventId("2"), d: "b".repeat(32), code: rawJsonCode }),
        // Expired offer -> dropped
        makeRawOffer({
          event_id: makePowEventId("3"),
          d: "c".repeat(32),
          created_at: "2026-11-26T18:00:00Z",
          expires_at: "2026-11-26T20:00:00Z",
        }),
        // Future created_at (> 5 min) -> dropped
        makeRawOffer({
          event_id: makePowEventId("4"),
          d: "d".repeat(32),
          created_at: "2026-11-26T20:36:00Z",
          expires_at: "2026-11-26T22:00:00Z",
        }),
        // Below min_pow_bits -> dropped
        makeRawOffer({ event_id: makePowEventId("5"), d: "e".repeat(32), pow_bits: 12 }),
        // Tampered checksum -> dropped
        makeRawOffer({
          event_id: makePowEventId("6"),
          d: "f".repeat(32),
          code: validMainnetCode.slice(0, -1) + (validMainnetCode.endsWith("A") ? "B" : "A"),
        }),
        // Inflated pow_bits (claims 32 bits on 0-bit event_id) -> dropped by browser leading-zero check
        makeRawOffer({
          event_id: "f".repeat(64),
          d: "7".repeat(32),
          pow_bits: 32,
          code: validMainnetCode,
        }),
        // Claims 17 bits on 16-bit event_id (0x00008...) -> dropped
        makeRawOffer({
          event_id: "00008" + "a".repeat(59),
          d: "8".repeat(32),
          pow_bits: 17,
          code: validMainnetCode,
        }),
      ],
    }),
    BASE_NOW_MS,
  );

  assert.equal(snap.ok, true);
  assert.equal(snap.offers.length, 1);
  assert.equal(snap.droppedCount, 8);

  const kept = snap.offers[0];
  assert.equal(kept.decoded.fields.network, "mainnet");
  assert.equal(kept.decoded.fields.eth_amount, "0.1");
  assert.equal(kept.decoded.fields.noid_amount, "500");
  assert.equal(kept.decoded.fields.bob_eth, makeTestEthAddr(2));
  assert.equal(kept.note, "Clean note\u0301\u0302");
  assert.equal(kept.pubkeyShort, formatPubkeyShort("d".repeat(64)));
});

test("parseOffersSnapshot independently recomputes copied/duplicate offers across pubkeys, repeated Bob addresses, and liveness buckets", () => {
  const sharedCode = makeValidInviteCode({ network: "mainnet", noidAmount: "200", ethAmount: "0.04", seed: 10 });
  const sameBobDifferentTerms = encodeInvite({
    network: "mainnet",
    noidAmount: "300",
    ethAmount: "0.06",
    bobNoid: makeTestNoidAddr(10), // repeated bob_noid
    bobEth: makeTestEthAddr(11),
  }).canonicalCode;

  const id1 = makePowEventId("1");
  const id2 = makePowEventId("2");
  const id3 = makePowEventId("3");

  const snap = parseOffersSnapshot(
    makeRawSnapshot({
      offers: [
        // Earliest poster of sharedCode (pubkey 1)
        makeRawOffer({
          event_id: id1,
          d: "1".repeat(32),
          pubkey: "a".repeat(64),
          created_at: "2026-11-26T20:10:00Z",
          code: sharedCode,
          liveness: { status: "stale", last_seen_at: "2026-11-26T20:25:00Z", has_heartbeat: true },
          // Tampered flags claiming NOT duplicate — browser must ignore and recompute!
          flags: { duplicate_payload: false, is_earliest_payload: false, repeated_bob_address: false },
        }),
        // Copycat poster of identical sharedCode (pubkey 2, later timestamp)
        makeRawOffer({
          event_id: id2,
          d: "2".repeat(32),
          pubkey: "b".repeat(64),
          created_at: "2026-11-26T20:20:00Z",
          code: sharedCode,
          liveness: { status: "online", last_seen_at: "2026-11-26T17:00:00Z", has_heartbeat: false },
          flags: { duplicate_payload: false, is_earliest_payload: true, repeated_bob_address: false },
        }),
        // Distinct offer reusing Bob's NOID address
        makeRawOffer({
          event_id: id3,
          d: "3".repeat(32),
          pubkey: "c".repeat(64),
          created_at: "2026-11-26T20:22:00Z",
          code: sameBobDifferentTerms,
          liveness: { status: "online", last_seen_at: "2026-11-26T19:45:00Z", has_heartbeat: false },
        }),
      ],
    }),
    BASE_NOW_MS,
  );

  assert.equal(snap.ok, true);
  assert.equal(snap.offers.length, 3);

  const byId = new Map(snap.offers.map((o) => [o.eventId, o]));
  const original = byId.get(id1);
  const copy = byId.get(id2);
  const repeatedBob = byId.get(id3);

  // Neutral duplicate flags recomputed independently (never trusts self-declared created_at to assign blame)
  assert.equal(original.flags.duplicatePayload, true);
  assert.equal(original.flags.duplicateCount, 2);
  assert.equal(original.flags.distinctPubkeys, 2);
  assert.equal(original.flags.duplicateAcrossPubkeys, true);
  assert.equal(original.flags.repeatedBobAddress, true);
  assert.equal(original.liveness.status, "online"); // 5 min old WITH signed heartbeat
  assert.equal(original.liveness.hasHeartbeat, true);

  assert.equal(copy.flags.duplicatePayload, true);
  assert.equal(copy.flags.duplicateCount, 2);
  assert.equal(copy.flags.distinctPubkeys, 2);
  assert.equal(copy.flags.duplicateAcrossPubkeys, true);
  // Without a signed heartbeat, a 10-min-old offer MUST NOT be "online" (stays "recent")
  assert.equal(copy.liveness.hasHeartbeat, false);
  assert.equal(copy.liveness.status, "recent");

  assert.equal(repeatedBob.flags.duplicatePayload, false);
  assert.equal(repeatedBob.flags.repeatedBobAddress, true);
  assert.equal(repeatedBob.liveness.hasHeartbeat, false);
  assert.equal(repeatedBob.liveness.status, "recent");
  assert.equal(computeLivenessBucket(BASE_NOW_MS - LIVENESS_ONLINE_MS, BASE_NOW_MS), "online");
  assert.equal(computeLivenessBucket(BASE_NOW_MS - LIVENESS_ONLINE_MS - 1000, BASE_NOW_MS), "recent");
  assert.equal(computeLivenessBucket(BASE_NOW_MS - LIVENESS_RECENT_MS - 1000, BASE_NOW_MS), "stale");
});

test("loadSameOriginOffersSnapshot blocks external URLs, enforces 1 MB cap, and sets strict fetch options", async () => {
  let called = false;
  const spyFetch = async () => {
    called = true;
    throw new Error("should not be called");
  };

  for (const badUrl of [
    "https://relay.example.org/offers.json",
    "http://127.0.0.1:8080/data/offers.json",
    "//evil.example/offers.json",
    "../offers.json",
    "./data/offers.json?x=1",
  ]) {
    const res = await loadSameOriginOffersSnapshot(badUrl, spyFetch, BASE_NOW_MS);
    assert.equal(res.ok, false);
    assert.equal(called, false);
  }

  // Content-Length > 1 MB
  const bigHeader = await loadSameOriginOffersSnapshot(
    OFFERS_SNAPSHOT_URL,
    async () => ({
      ok: true,
      headers: new Headers({ "content-length": String(MAX_OFFERS_BYTES + 1) }),
      text: async () => "{}",
    }),
    BASE_NOW_MS,
  );
  assert.equal(bigHeader.ok, false);

  // Streamed body > 1 MB
  const bigStream = await loadSameOriginOffersSnapshot(
    OFFERS_SNAPSHOT_URL,
    async () => ({
      ok: true,
      headers: new Headers(),
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(600_000).fill(0x20));
          controller.enqueue(new Uint8Array(600_000).fill(0x20));
          controller.close();
        },
      }),
    }),
    BASE_NOW_MS,
  );
  assert.equal(bigStream.ok, false);

  // Happy path loads shipped data/offers.json with strict fetch options
  let captured = null;
  const raw = fs.readFileSync(OFFERS_JSON_PATH, "utf8");
  const okRes = await loadSameOriginOffersSnapshot(
    OFFERS_SNAPSHOT_URL,
    async (url, opts) => {
      captured = { url, opts };
      return {
        ok: true,
        headers: new Headers({ "content-length": String(Buffer.byteLength(raw, "utf8")) }),
        text: async () => raw,
      };
    },
    BASE_NOW_MS,
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.isSample, true);
  assert.equal(captured.url, "./data/offers.json");
  assert.equal(captured.opts.credentials, "omit");
  assert.equal(captured.opts.redirect, "error");
  assert.equal(captured.opts.referrerPolicy, "no-referrer");
  assert.equal(captured.opts.cache, "no-store");

  // Pub/sub store
  const seen = [];
  const unsub = onOffersSnapshotChange((s) => seen.push(s));
  setCurrentOffersSnapshot(okRes);
  assert.equal(getCurrentOffersSnapshot(), okRes);
  assert.equal(seen.length, 1);
  unsub();
  setCurrentOffersSnapshot(null);
  assert.equal(seen.length, 1);
});

test("DOM-free security audit: zero HTML-string sinks in JS, resolveOfferForDisplay fails closed, and UI widgets render safely", async () => {
  // 1. Static source check: zero HTML-string sinks across all browser modules
  for (const rel of ["js/offers-data.js", "js/board-ui.js", "js/market-ui.js", "js/market-data.js"]) {
    const src = fs.readFileSync(path.resolve(ROOT_DIR, rel), "utf8");
    assert.doesNotMatch(src, /\.innerHTML\s*=/);
    assert.doesNotMatch(src, /\.outerHTML\s*=/);
    assert.doesNotMatch(src, /insertAdjacentHTML\s*\(/);
    assert.doesNotMatch(src, /document\.write\s*\(/);
  }

  // 2. resolveOfferForDisplay refuses unpinned contracts and ignores untrusted fields
  const unpinnedCode = makeValidInviteCode({
    network: "mainnet",
    contract: toChecksumAddress("0xdead00000000000000000000000000000000beef"),
    seed: 99,
  });
  assert.equal(resolveOfferForDisplay({ code: unpinnedCode }), null);
  assert.equal(resolveOfferForDisplay({ code: "not-a-code" }), null);

  // 3. Minimal mock DOM check for market-ui.js Unconfirmed copy polish & board-ui.js live offer badges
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
    focus() {}
    scrollIntoView() {}
  }

  const elementsById = new Map();
  const marketRoot = new MockNode("div");
  marketRoot.setAttribute("id", "market-strip-root");
  elementsById.set("market-strip-root", marketRoot);

  const boardRoot = new MockNode("div");
  boardRoot.setAttribute("id", "bulletin-board-root");
  elementsById.set("bulletin-board-root", boardRoot);

  const prevDoc = globalThis.document;
  globalThis.document = {
    readyState: "complete",
    body: new MockNode("body"),
    createElement: (tag) => new MockNode(tag),
    createTextNode: (txt) => {
      const n = new MockNode("#text");
      n._text = String(txt);
      return n;
    },
    getElementById: (id) => elementsById.get(id) || null,
    querySelector: () => null,
    addEventListener: () => {},
  };

  try {
    // Check market-ui.js when top_producer_share_pct is null ("Unconfirmed"):
    // b2185ed keeps STATIC_PRODUCER_WARNING (Measured on 2026-11-27, about 82 %) right next to "Unconfirmed"
    const unconfirmedSnap = parseMarketSnapshot(
      {
        v: 1,
        generated_at: "2026-11-26T20:25:00Z",
        sources: { eth_usd: "CoinGecko + Kraken", noid_usd: "Noidium" },
        eth_usd: 3200,
        noid_usd: 0.64,
        noid_usd_venue: "SafeTrade NOID/USDT",
        noid_volume_24h_usd: 15000,
        noid_price_ts: "2026-11-26T20:25:00Z",
        noid_price_stale: false,
        parano1d: {
          top_producer_share_pct: null,
          window_blocks: 144,
          measured_at: "2026-11-26T20:25:00Z",
        },
        eth_gas_gwei: null,
      },
      BASE_NOW_MS,
    );
    await mountMarketStrip({ snapshot: unconfirmedSnap });
    const marketText = marketRoot.textContent;
    assert.match(marketText, /Unconfirmed/);
    assert.match(marketText, /about 82 ?%/);
    assert.match(marketText, /2026-11-27/);
    assert.match(marketText, /only warns about the mining share/);
    assert.doesNotMatch(marketText, /65%/);

    // Check board-ui.js renders live Nostr offers with pubkey, PoW, liveness, copied offer warning, and repeated Bob warning
    const sharedCode = makeValidInviteCode({ network: "mainnet", noidAmount: "500", ethAmount: "0.1", seed: 20 });
    const offersSnap = parseOffersSnapshot(
      makeRawSnapshot({
        offers: [
          makeRawOffer({
            event_id: makePowEventId("1"),
            d: "1".repeat(32),
            pubkey: "a".repeat(64),
            created_at: "2026-11-26T20:15:00Z",
            pow_bits: 18,
            code: sharedCode,
            liveness: { status: "online", last_seen_at: "2026-11-26T20:28:00Z", has_heartbeat: true },
          }),
          makeRawOffer({
            event_id: makePowEventId("2"),
            d: "2".repeat(32),
            pubkey: "b".repeat(64),
            created_at: "2026-11-26T20:20:00Z",
            pow_bits: 16,
            code: sharedCode,
            liveness: { status: "recent", last_seen_at: "2026-11-26T20:20:00Z", has_heartbeat: false },
          }),
        ],
      }),
      BASE_NOW_MS,
    );

    mountBoardWidgets({ offersSnapshot: offersSnap, nowMs: BASE_NOW_MS });
    const boardText = boardRoot.textContent;
    assert.match(boardText, /Live Nostr offer \(untrusted\)/);
    assert.match(boardText, /PoW 18b/);
    assert.match(boardText, /Maker online/);
    assert.match(boardText, /Maker recent/);
    assert.match(boardText, /Same code from 2 keys/);
    assert.match(boardText, /times are self-declared/);
    assert.doesNotMatch(boardText, /Copied offer warning/);
    assert.match(boardText, /Repeated Bob address/);
    assert.match(boardText, /aaaaaaaa…aaaaaaaa/);
    assert.match(boardText, /bbbbbbbb…bbbbbbbb/);
    assert.match(boardText, /at reference/); // 500 NOID / 0.1 ETH = 5000 NOID/ETH == 3200 / 0.64

    // Verify "Maker online" badge uses neutral styling (never badge-safe green)
    const findNodes = (node, pred, out = []) => {
      if (pred(node)) out.push(node);
      for (const c of node.children || []) findNodes(c, pred, out);
      return out;
    };
    const onlineBadges = findNodes(boardRoot, (n) => n.textContent === "Maker online");
    assert.equal(onlineBadges.length, 1);
    assert.equal(onlineBadges[0].className, "badge badge-neutral");

    // Verify a sample:true snapshot with offers NEVER renders as live in board-ui.js
    const sampleSnapWithOffer = parseOffersSnapshot(
      makeRawSnapshot({
        sample: true,
        offers: [
          makeRawOffer({
            event_id: makePowEventId("9"),
            d: "9".repeat(32),
            pubkey: "e".repeat(64),
            code: sharedCode,
          }),
        ],
      }),
      BASE_NOW_MS,
    );
    mountBoardWidgets({ offersSnapshot: sampleSnapWithOffer, nowMs: BASE_NOW_MS });
    assert.doesNotMatch(boardRoot.textContent, /Live Nostr offer \(untrusted\)/);
    assert.doesNotMatch(boardRoot.textContent, /eeeeeeee…eeeeeeee/);

    // A relay reported as truncated shows one short neutral notice; none otherwise
    const CUT_NOTICE = "Some relay answers were cut short (possibly spam), so offers may be missing.";
    assert.doesNotMatch(boardRoot.textContent, /cut short/);
    const truncSnap = parseOffersSnapshot(
      makeRawSnapshot({
        relays: [{ url: "wss://relay.example.org", ok: true, events_received: 2, events_accepted: 1, truncated: true }],
      }),
      BASE_NOW_MS,
    );
    assert.equal(truncSnap.relays[0].truncated, true);
    mountBoardWidgets({ offersSnapshot: truncSnap, nowMs: BASE_NOW_MS });
    assert.ok(boardRoot.textContent.includes(CUT_NOTICE));

    // 4. Browser defense-in-depth rejects bob_eth === contract and bob_eth === 0x0000...0000
    const makeRawCode = (bobEth) => {
      const payload = Buffer.from(
        JSON.stringify({
          kind: "no1d-swap-invitation",
          v: 1,
          network: "mainnet",
          contract: NETWORK_SPECS.mainnet.pinnedContract,
          contract_version: 1,
          noid_micronoid: "100000000",
          eth_wei: "20000000000000000",
          bob_noid: makeTestNoidAddr(50),
          bob_eth: bobEth,
        }),
        "utf8",
      );
      const csum = Buffer.from(sha256(payload).subarray(0, 4));
      return `no1dinv1:${Buffer.concat([payload, csum]).toString("base64url")}`;
    };
    const badBobSnap = parseOffersSnapshot(
      makeRawSnapshot({
        offers: [
          makeRawOffer({
            event_id: makePowEventId("9"),
            d: "9".repeat(32),
            code: makeRawCode(NETWORK_SPECS.mainnet.pinnedContract),
          }),
          makeRawOffer({
            event_id: makePowEventId("8"),
            d: "8".repeat(32),
            code: makeRawCode("0x0000000000000000000000000000000000000000"),
          }),
        ],
      }),
      BASE_NOW_MS,
    );
    assert.equal(badBobSnap.ok, true);
    assert.equal(badBobSnap.offers.length, 0);
    assert.equal(badBobSnap.droppedCount, 2);

    // 5. An expired snapshot shows the expired/unavailable message instead of generic empty text.
    //    The board lists Ethereum mainnet only, so there is no network filter to click.
    const expiredSnap = parseOffersSnapshot(
      makeRawSnapshot({ generated_at: "2026-11-26T12:00:00Z" }),
      BASE_NOW_MS,
    );
    assert.equal(expiredSnap.isExpired, true);
    mountBoardWidgets({ offersSnapshot: expiredSnap, nowMs: BASE_NOW_MS });
    assert.match(boardRoot.textContent, /older than 6 h \(expired\)/i);
  } finally {
    globalThis.document = prevDoc;
  }
});

test("parseOffersSnapshot defense-in-depth for ERC-20 v: 2: keeps pinned Mainnet USDT/USDC, drops Sepolia and unpinned/wrong-contract/hostile v: 2 entries", () => {
  const encodeRaw = (obj) => {
    const payload = Buffer.from(JSON.stringify(obj), "utf8");
    const csum = Buffer.from(sha256(payload).subarray(0, 4));
    return `no1dinv1:${Buffer.concat([payload, csum]).toString("base64url")}`;
  };

  const PINNED_MAINNET_ERC20 = "0x921f6A054D99cAf681D74Ca1508476B914F98507";
  assert.equal(ASSET_SPECS.mainnet.USDT.pinnedContract, PINNED_MAINNET_ERC20);
  assert.equal(ASSET_SPECS.mainnet.USDC.pinnedContract, PINNED_MAINNET_ERC20);

  const mainUsdtPinned = encodeInvite({
    network: "mainnet",
    asset: "USDT",
    noidAmount: "100",
    tokenAmount: "64",
    bobNoid: makeTestNoidAddr(59),
    bobEth: makeTestEthAddr(59),
  }).canonicalCode;
  const mainUsdcPinned = encodeInvite({
    network: "mainnet",
    asset: "USDC",
    noidAmount: "20000",
    tokenAmount: "2500",
    bobNoid: makeTestNoidAddr(60),
    bobEth: makeTestEthAddr(60),
  }).canonicalCode;
  const sepUsdtCode = encodeInvite({
    network: "sepolia",
    asset: "USDT",
    noidAmount: "10",
    tokenAmount: "6.4",
    bobNoid: makeTestNoidAddr(61),
    bobEth: makeTestEthAddr(61),
  }).canonicalCode;
  const sepUsdcCode = encodeInvite({
    network: "sepolia",
    asset: "USDC",
    noidAmount: "20",
    tokenAmount: "25",
    bobNoid: makeTestNoidAddr(62),
    bobEth: makeTestEthAddr(62),
  }).canonicalCode;

  const mainUsdtUnpinned = encodeRaw({
    kind: "no1d-swap-invitation",
    v: 2,
    network: "mainnet",
    asset: "USDT",
    token: ASSET_SPECS.mainnet.USDT.token,
    contract: toChecksumAddress("0x8888000000000000000000000000000000008888"),
    contract_version: 1,
    noid_micronoid: "100000000",
    token_amount: "64000000",
    bob_noid: makeTestNoidAddr(63),
    bob_eth: makeTestEthAddr(63),
  });
  const mainUsdtNativeHtlc = encodeRaw({
    kind: "no1d-swap-invitation",
    v: 2,
    network: "mainnet",
    asset: "USDT",
    token: ASSET_SPECS.mainnet.USDT.token,
    contract: NETWORK_SPECS.mainnet.pinnedContract, // native ETH HTLC 0x4e364c...
    contract_version: 1,
    noid_micronoid: "100000000",
    token_amount: "64000000",
    bob_noid: makeTestNoidAddr(67),
    bob_eth: makeTestEthAddr(67),
  });
  const mainUsdcSepoliaHtlc = encodeRaw({
    kind: "no1d-swap-invitation",
    v: 2,
    network: "mainnet",
    asset: "USDC",
    token: ASSET_SPECS.mainnet.USDC.token,
    contract: ASSET_SPECS.sepolia.USDC.pinnedContract, // Sepolia ERC-20 HTLC 0xDD5e29...
    contract_version: 1,
    noid_micronoid: "100000000",
    token_amount: "64000000",
    bob_noid: makeTestNoidAddr(68),
    bob_eth: makeTestEthAddr(68),
  });
  const mainUsdtOverCap = encodeRaw({
    kind: "no1d-swap-invitation",
    v: 2,
    network: "mainnet",
    asset: "USDT",
    token: ASSET_SPECS.mainnet.USDT.token,
    contract: PINNED_MAINNET_ERC20,
    contract_version: 1,
    noid_micronoid: "100000000",
    token_amount: "2500000001", // > 2,500 USDT
    bob_noid: makeTestNoidAddr(69),
    bob_eth: makeTestEthAddr(69),
  });
  const mainUsdtWithEthWei = encodeRaw({
    kind: "no1d-swap-invitation",
    v: 2,
    network: "mainnet",
    asset: "USDT",
    token: ASSET_SPECS.mainnet.USDT.token,
    contract: PINNED_MAINNET_ERC20,
    contract_version: 1,
    noid_micronoid: "100000000",
    token_amount: "64000000",
    eth_wei: "1000000000000000",
    bob_noid: makeTestNoidAddr(70),
    bob_eth: makeTestEthAddr(70),
  });
  const overCapSepUsdt = encodeRaw({
    kind: "no1d-swap-invitation",
    v: 2,
    network: "sepolia",
    asset: "USDT",
    token: ASSET_SPECS.sepolia.USDT.token,
    contract: ASSET_SPECS.sepolia.USDT.pinnedContract,
    contract_version: 1,
    noid_micronoid: "10000000",
    token_amount: "25000001",
    bob_noid: makeTestNoidAddr(64),
    bob_eth: makeTestEthAddr(64),
  });
  const badTokenSepUsdt = encodeRaw({
    kind: "no1d-swap-invitation",
    v: 2,
    network: "sepolia",
    asset: "USDT",
    token: ASSET_SPECS.mainnet.USDT.token,
    contract: ASSET_SPECS.sepolia.USDT.pinnedContract,
    contract_version: 1,
    noid_micronoid: "10000000",
    token_amount: "6400000",
    bob_noid: makeTestNoidAddr(65),
    bob_eth: makeTestEthAddr(65),
  });
  const bobEqToken = encodeRaw({
    kind: "no1d-swap-invitation",
    v: 2,
    network: "sepolia",
    asset: "USDC",
    token: ASSET_SPECS.sepolia.USDC.token,
    contract: ASSET_SPECS.sepolia.USDC.pinnedContract,
    contract_version: 1,
    noid_micronoid: "10000000",
    token_amount: "6400000",
    bob_noid: makeTestNoidAddr(66),
    bob_eth: ASSET_SPECS.sepolia.USDC.token,
  });

  const snap = parseOffersSnapshot(
    makeRawSnapshot({
      offers: [
        makeRawOffer({ event_id: makePowEventId("1"), d: "01".repeat(16), pubkey: "01".repeat(32), code: mainUsdtPinned }),
        makeRawOffer({ event_id: makePowEventId("2"), d: "02".repeat(16), pubkey: "02".repeat(32), code: mainUsdcPinned }),
        makeRawOffer({ event_id: makePowEventId("3"), d: "a".repeat(32), pubkey: "1".repeat(64), code: sepUsdtCode }),
        makeRawOffer({ event_id: makePowEventId("4"), d: "b".repeat(32), pubkey: "2".repeat(64), code: sepUsdcCode }),
        makeRawOffer({ event_id: makePowEventId("5"), d: "c".repeat(32), pubkey: "3".repeat(64), code: mainUsdtUnpinned }),
        makeRawOffer({ event_id: makePowEventId("6"), d: "d".repeat(32), pubkey: "4".repeat(64), code: mainUsdtNativeHtlc }),
        makeRawOffer({ event_id: makePowEventId("7"), d: "e".repeat(32), pubkey: "5".repeat(64), code: mainUsdcSepoliaHtlc }),
        makeRawOffer({ event_id: makePowEventId("8"), d: "f".repeat(32), pubkey: "6".repeat(64), code: mainUsdtOverCap }),
        makeRawOffer({ event_id: makePowEventId("9"), d: "10".repeat(16), pubkey: "7".repeat(64), code: mainUsdtWithEthWei }),
        makeRawOffer({ event_id: makePowEventId("a"), d: "11".repeat(16), pubkey: "8".repeat(64), code: overCapSepUsdt }),
        makeRawOffer({ event_id: makePowEventId("b"), d: "12".repeat(16), pubkey: "9".repeat(64), code: badTokenSepUsdt }),
        makeRawOffer({ event_id: makePowEventId("c"), d: "13".repeat(16), pubkey: "a".repeat(64), code: bobEqToken }),
      ],
    }),
    BASE_NOW_MS,
  );

  assert.equal(snap.ok, true);
  assert.equal(snap.offers.length, 2);
  assert.equal(snap.droppedCount, 10); // the two valid Sepolia offers are dropped too: the board lists mainnet only
  const pairNets = snap.offers.map((o) => `${o.decoded.fields.network}:${o.decoded.fields.asset}`).sort();
  assert.deepEqual(pairNets, ["mainnet:USDC", "mainnet:USDT"]);
  for (const o of snap.offers) {
    assert.equal(o.decoded.fields.contract, PINNED_MAINNET_ERC20);
  }
});

// ---------------------------------------------------------------------------
// Solana devnet (v: 3) and Bitcoin signet (v: 4) test-network offers
// ---------------------------------------------------------------------------

import { encodeChainInvite } from "../js/invite-codec.js";
import { CHAIN_FIXTURES } from "./chain-fixtures.mjs";

function chainEnvelopeCode(obj) {
  const payload = Buffer.from(JSON.stringify(obj), "utf8");
  const csum = Buffer.from(sha256(payload).subarray(0, 4));
  return `no1dinv1:${Buffer.concat([payload, csum]).toString("base64url")}`;
}

function chainRawOffer(n, code, overrides = {}) {
  const fill = "0123456789abcdef"[n % 16];
  return makeRawOffer({
    code,
    event_id: makePowEventId(fill),
    d: String(n % 10).repeat(32),
    pubkey: fill.repeat(64),
    ...overrides,
  });
}

const SOL_PINNED = "28uXQfRZ6XRRMDbet4XCPKvikuigLwxyz4uKLNucL1TW";
const solMainnetCode = () => chainEnvelopeCode({ ...CHAIN_FIXTURES.solDevnetSol.invite, network: "mainnet", program: SOL_PINNED });

test("offers snapshot lists mainnet Ethereum and Solana offers; Bitcoin and every test-network offer is dropped", () => {
  const sepoliaCode = makeValidInviteCode({ network: "sepolia", noidAmount: "10", ethAmount: "0.005", seed: 5 });
  const snap = parseOffersSnapshot(
    makeRawSnapshot({
      offers: [
        chainRawOffer(1, CHAIN_FIXTURES.solDevnetSol.code),
        chainRawOffer(2, CHAIN_FIXTURES.solDevnetUsdc.code),
        chainRawOffer(3, CHAIN_FIXTURES.btcSignet.code),
        chainRawOffer(4, makeValidInviteCode({ network: "mainnet", seed: 4 })),
        chainRawOffer(5, sepoliaCode),
        chainRawOffer(6, solMainnetCode()),
      ],
    }),
    BASE_NOW_MS,
  );
  assert.equal(snap.ok, true);
  assert.equal(snap.offersVisible, true);
  assert.equal(snap.offers.length, 2);
  assert.equal(snap.droppedCount, 4);
  const byKey = Object.fromEntries(snap.offers.map((o) => [`${o.decoded.fields.chain || "ethereum"}:${o.decoded.fields.asset}`, o]));
  assert.deepEqual(Object.keys(byKey).sort(), ["ethereum:ETH", "solana:SOL"]);
  assert.equal(byKey["ethereum:ETH"].decoded.fields.network, "mainnet");
  assert.equal(byKey["solana:SOL"].decoded.fields.network, "mainnet");
  assert.equal(byKey["solana:SOL"].decoded.fields.program, SOL_PINNED);
  assert.equal(byKey["solana:SOL"].decoded.uri, null); // a Solana offer never gets a launch link
  for (const o of snap.offers) assert.equal(o.code, o.decoded.canonicalCode);
});

test("a Solana mainnet offer with an unpinned program is dropped", () => {
  const unpinned = chainEnvelopeCode({ ...CHAIN_FIXTURES.solDevnetSol.invite, network: "mainnet" });
  const snap = parseOffersSnapshot(makeRawSnapshot({ offers: [chainRawOffer(1, unpinned)] }), BASE_NOW_MS);
  assert.equal(snap.offers.length, 0);
  assert.equal(snap.droppedCount, 1);
});

test("offers snapshot accepts Bitcoin Mainnet offers and drops localnet, regtest, signet, unpinned Solana, aliases, over-cap, tampered, and raw JSON offers", () => {
  const mainnetBtc = chainEnvelopeCode({ ...CHAIN_FIXTURES.btcSignet.invite, network: "mainnet" });
  const goodSnap = parseOffersSnapshot(makeRawSnapshot({ offers: [chainRawOffer(1, mainnetBtc)] }), BASE_NOW_MS);
  assert.equal(goodSnap.ok, true);
  assert.equal(goodSnap.offers.length, 1);
  assert.equal(goodSnap.droppedCount, 0);
  assert.equal(goodSnap.offers[0].decoded.fields.chain, "bitcoin");
  assert.equal(goodSnap.offers[0].decoded.fields.network, "mainnet");
  assert.equal(goodSnap.offers[0].decoded.fields.asset, "BTC");
  assert.equal(goodSnap.offers[0].decoded.uri, null);

  const unpinnedSol = chainEnvelopeCode({ ...CHAIN_FIXTURES.solDevnetSol.invite, network: "mainnet" });
  const mainnetBtcAlias = chainEnvelopeCode({ ...CHAIN_FIXTURES.btcSignet.invite, network: "btc-mainnet" });
  const overCapMainBtc = chainEnvelopeCode({ ...CHAIN_FIXTURES.btcSignet.invite, network: "mainnet", btc_sats: "25000001" });
  const badPubkeyMainBtc = chainEnvelopeCode({ ...CHAIN_FIXTURES.btcSignet.invite, network: "mainnet", bob_btc_pubkey: "04" + "11".repeat(32) });
  const overCap = chainEnvelopeCode({ ...CHAIN_FIXTURES.btcSignet.invite, btc_sats: "2000001" });
  const wrongKeys = chainEnvelopeCode({ ...CHAIN_FIXTURES.btcSignet.invite, bob_sol: "x" });
  const flipped = CHAIN_FIXTURES.btcSignet.code.slice(0, -1) + (CHAIN_FIXTURES.btcSignet.code.endsWith("A") ? "B" : "A");
  const codes = [
    CHAIN_FIXTURES.solLocalnetSol.code,
    CHAIN_FIXTURES.btcRegtest.code,
    CHAIN_FIXTURES.btcSignet.code,
    unpinnedSol,
    mainnetBtcAlias,
    overCapMainBtc,
    badPubkeyMainBtc,
    overCap,
    wrongKeys,
    flipped,
    JSON.stringify(CHAIN_FIXTURES.btcSignet.invite), // raw JSON is never a wire code
  ];
  const snap = parseOffersSnapshot(
    makeRawSnapshot({ offers: codes.map((c, i) => chainRawOffer(i + 1, c)) }),
    BASE_NOW_MS,
  );
  assert.equal(snap.ok, true);
  assert.equal(snap.offers.length, 0);
  assert.equal(snap.droppedCount, codes.length);
});

test("offers snapshot ignores forged metadata and derives every field from the code", () => {
  const code = makeValidInviteCode({ network: "mainnet", seed: 7 });
  const forged = chainRawOffer(1, code, {
    network: "sepolia",
    eth_amount: "99999999999",
    uri: "no1d-invite://invite?code=x",
    chain: "bitcoin",
  });
  const snap = parseOffersSnapshot(makeRawSnapshot({ offers: [forged] }), BASE_NOW_MS);
  assert.equal(snap.offers.length, 1);
  const f = snap.offers[0].decoded.fields;
  assert.equal(f.network, "mainnet");
  assert.equal(f.eth_amount, "0.02");
  assert.ok(snap.offers[0].decoded.uri.includes(encodeURIComponent(code)));
  assert.ok(!snap.offers[0].decoded.uri.includes("code=x"));
});

test("a forged Bitcoin-signet entry with mainnet-looking metadata is still dropped", () => {
  const forged = chainRawOffer(1, CHAIN_FIXTURES.btcSignet.code, {
    network: "mainnet",
    chain: "ethereum",
  });
  const snap = parseOffersSnapshot(makeRawSnapshot({ offers: [forged] }), BASE_NOW_MS);
  assert.equal(snap.offers.length, 0);
  assert.equal(snap.droppedCount, 1);
});

test("offers snapshot still flags repeated Bob addresses and duplicate payloads on mainnet offers", () => {
  const a = makeValidInviteCode({ network: "mainnet", seed: 3, noidAmount: "100" });
  const b = makeValidInviteCode({ network: "mainnet", seed: 3, noidAmount: "200" });
  const snap = parseOffersSnapshot(
    makeRawSnapshot({
      offers: [
        chainRawOffer(1, a),
        chainRawOffer(2, b),
        chainRawOffer(3, makeValidInviteCode({ network: "mainnet", seed: 9 })),
        chainRawOffer(4, makeValidInviteCode({ network: "mainnet", seed: 9 })),
      ],
    }),
    BASE_NOW_MS,
  );
  assert.equal(snap.offers.length, 4);
  const sameBob = snap.offers.filter((o) => o.decoded.fields.noid_amount !== "100" || o.flags.repeatedBobAddress);
  assert.ok(sameBob.some((o) => o.flags.repeatedBobAddress === true));
  const dup = snap.offers.filter((o) => o.flags.duplicatePayload);
  assert.equal(dup.length, 2);
  for (const o of dup) {
    assert.equal(o.flags.duplicateCount, 2);
    assert.equal(o.flags.distinctPubkeys, 2);
  }
});

test("resolveOfferForDisplay accepts Ethereum and pinned Solana mainnet codes and refuses Bitcoin, test-network, local and invalid ones", () => {
  const good = makeValidInviteCode({ network: "mainnet", seed: 11 });
  const entry = resolveOfferForDisplay({ code: good, live: true });
  assert.ok(entry);
  assert.equal(entry.decoded.canonicalCode, good);
  const sol = resolveOfferForDisplay({ code: solMainnetCode(), live: true });
  assert.ok(sol);
  assert.equal(sol.decoded.fields.chain, "solana");
  for (const code of [
    CHAIN_FIXTURES.solDevnetSol.code,
    CHAIN_FIXTURES.solDevnetUsdc.code,
    chainEnvelopeCode({ ...CHAIN_FIXTURES.solDevnetSol.invite, network: "mainnet" }), // unpinned program
    CHAIN_FIXTURES.btcSignet.code,
    CHAIN_FIXTURES.solLocalnetSol.code,
    CHAIN_FIXTURES.btcRegtest.code,
    makeValidInviteCode({ network: "sepolia", noidAmount: "10", ethAmount: "0.005", seed: 12 }),
    "no1dinv1:AAAA",
  ]) {
    assert.equal(resolveOfferForDisplay({ code }), null);
  }
});

test("v0.5.0 offers-data accepts all 5 new EVM mainnets (including 18-dec BSC USDT/USDC) and drops Base USDT & unpinned/testnet codes", () => {
  const bobNoid = encodeBech32m(new Uint8Array(32).fill(0x62), "o");
  const bobEth = toChecksumAddress("0x6200000000000000000000000000000000000062");
  const baseUsdc = encodeInvite({ network: "base", asset: "USDC", noidAmount: "100", tokenAmount: "25", bobNoid, bobEth }).canonicalCode;
  const polyPol = encodeInvite({ network: "polygon", asset: "POL", noidAmount: "200", quoteAmount: "1000", bobNoid, bobEth }).canonicalCode;
  const bscUsdt = encodeInvite({ network: "bsc", asset: "USDT", noidAmount: "300", tokenAmount: "150", bobNoid, bobEth }).canonicalCode;
  const arbEth = encodeInvite({ network: "arbitrum", asset: "ETH", noidAmount: "400", quoteAmount: "0.2", bobNoid, bobEth }).canonicalCode;
  const optUsdt = encodeInvite({ network: "optimism", asset: "USDT", noidAmount: "100", tokenAmount: "50", bobNoid, bobEth }).canonicalCode;
  const unpinnedBsc = encodeInvite({
    network: "bsc",
    asset: "BNB",
    contract: "0x4e364cC86EdBF307CC6F336F3a72e1a24d284D70",
    noidAmount: "100",
    quoteAmount: "1",
    bobNoid,
    bobEth,
  }).canonicalCode;

  const snap = parseOffersSnapshot(
    makeRawSnapshot({
      offers: [
        chainRawOffer(1, baseUsdc),
        chainRawOffer(2, polyPol),
        chainRawOffer(3, bscUsdt),
        chainRawOffer(4, arbEth),
        chainRawOffer(5, optUsdt),
        chainRawOffer(6, unpinnedBsc),
        chainRawOffer(7, makeValidInviteCode({ network: "sepolia", noidAmount: "10", ethAmount: "0.005", seed: 14 })),
      ],
    }),
    BASE_NOW_MS,
  );
  assert.equal(snap.ok, true);
  assert.equal(snap.offers.length, 5);
  assert.equal(snap.droppedCount, 2);
  const bscOffer = snap.offers.find((o) => o.decoded.fields.network === "bsc");
  assert.ok(bscOffer);
  assert.equal(bscOffer.decoded.fields.quote_decimals, 18);
  assert.equal(bscOffer.decoded.fields.quote_amount, "150");
  assert.equal(bscOffer.decoded.fields.issuer, "Binance-Peg");
});
