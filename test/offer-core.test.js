import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import * as core from "../js/offer-core.js";
import {
  CARD_TAG,
  CARD_VERSION,
  CLOCK_SKEW_S,
  MAX_EXPIRY_S,
  MAX_INPUT_BYTES,
  MAX_PAYLOAD_BYTES,
  NETWORKS,
  NOID_DECIMALS,
  OFFER_URL_PREFIX,
  REASONS,
  SIDES,
  formatOfferCard,
  parseOfferCard,
  previewOfferCard,
  remainingState,
} from "../js/offer-core.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = JSON.parse(readFileSync(path.join(ROOT, "test/fixtures/offer-parity-vectors.json"), "utf8"));
const NOW = fixture.meta.NOW;

const D = "0123456789abcdef0123456789abcdef";
const ID = "ab".repeat(32);
const BASE = { side: "buy-noid", chain: "eth", network: "sepolia", asset: "ETH", noid_micro: "5000000", quote_units: "1000000000000000", expiration: NOW + 3600, d: D };

// Independent writer of the canonical form, so the tests do not lean on the code under test.
const canonical = (o = {}) => {
  const t = { ...BASE, ...o };
  return `{"v":1,"t":"no1d-offer-card","side":"${t.side}","chain":"${t.chain}","network":"${t.network}","asset":"${t.asset}","noid_micro":"${t.noid_micro}","quote_units":"${t.quote_units}","expiration":${t.expiration},"d":"${t.d}"${t.id ? `,"id":"${t.id}"` : ""}}`;
};
const enc = (s) => Buffer.from(s, "latin1").toString("base64url");
const card = (o) => {
  const r = formatOfferCard({ ...BASE, ...o }, { now: NOW });
  assert.ok(r.ok, JSON.stringify(r));
  return r;
};
const parse = (input, opts) => parseOfferCard(input, { now: NOW, ...opts });
const refused = (input, code, opts) => {
  const r = parse(input, opts);
  assert.equal(r.ok, false, `expected a refusal (${code}) but it was accepted`);
  assert.equal(r.code, code, JSON.stringify(r));
  assert.equal(r.reason, REASONS[code]);
  return r;
};

const reviveBigInt = (v) => JSON.parse(JSON.stringify(v), (k, x) => x);
const fromJson = (v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x && typeof x === "object" && "__bigint" in x ? BigInt(x.__bigint) : fromJson(x)])) : v);

// ---------------------------------------------------------------------------
// Parity with the desktop program's offer-card module
// ---------------------------------------------------------------------------

test("parity: constants, refusal sentences and the board's network table equal the desktop module's", () => {
  const m = fixture.meta;
  assert.equal(OFFER_URL_PREFIX, "https://no1dswap.github.io/offer.html#");
  assert.equal(OFFER_URL_PREFIX, m.OFFER_URL_PREFIX);
  assert.equal(CARD_VERSION, m.CARD_VERSION);
  assert.equal(CARD_TAG, m.CARD_TAG);
  assert.equal(MAX_INPUT_BYTES, m.MAX_INPUT_BYTES);
  assert.equal(MAX_PAYLOAD_BYTES, m.MAX_PAYLOAD_BYTES);
  assert.equal(MAX_EXPIRY_S, m.MAX_EXPIRY_S);
  assert.equal(CLOCK_SKEW_S, m.CLOCK_SKEW_S);
  assert.equal(NOID_DECIMALS, m.NOID_DECIMALS);
  assert.deepEqual([...SIDES], m.SIDES);
  assert.deepEqual({ ...REASONS }, m.REASONS);
  const nets = Object.fromEntries(
    Object.entries(NETWORKS).map(([k, n]) => [k, { chain: n.chain, network: n.network, label: n.label, enabled: n.enabled, testnet: n.testnet, noidMin: n.noidMin.toString(), noidMax: n.noidMax.toString(), assets: Object.fromEntries(Object.entries(n.assets).map(([a, s]) => [a, { decimals: s.decimals, min: s.min.toString(), max: s.max.toString() }])) }]),
  );
  assert.deepEqual(nets, m.NETWORKS);
});

test(`parity: ${fixture.parse.length} shared parse vectors give the identical accept/reject, code, field, terms, link and review`, () => {
  let accepted = 0;
  let refusedCount = 0;
  for (const v of fixture.parse) {
    const got = parseOfferCard(v.input, { now: NOW, ...(v.opts || {}) });
    assert.deepEqual(JSON.parse(JSON.stringify(got)), v.parse, `vector ${v.name}`);
    const preview = previewOfferCard(v.input, { now: NOW, ...(v.opts || {}) });
    assert.deepEqual(JSON.parse(JSON.stringify(preview)), v.parse.ok ? { ok: true, review: v.parse.review, source: v.parse.source } : v.parse, `preview of ${v.name}`);
    if (v.parse.ok) accepted++;
    else refusedCount++;
  }
  assert.ok(accepted >= 90 && refusedCount >= 100, `${accepted} accepted, ${refusedCount} refused`);
  // every refusal code of the desktop module that a card can reach is exercised
  const codes = new Set(fixture.parse.map((v) => v.parse.code).filter(Boolean));
  for (const code of ["bad-encoding", "bad-field", "bad-json", "bad-options", "bad-url", "control-chars", "empty", "expired", "expiry-too-far", "forbidden-key", "missing-field", "multiple-payloads", "network-mismatch", "not-canonical", "not-found", "payload-too-large", "text-mismatch", "too-large", "unknown-field", "unsupported-asset", "unsupported-network", "unsupported-url", "unsupported-version", "amount-out-of-range"]) {
    assert.ok(codes.has(code), `vector set covers ${code}`);
  }
});

test("parity: non-string input is refused the same way", () => {
  const values = { "nonstring-null": null, "nonstring-5": 5, "nonstring-[object Object]": {}, "nonstring-": [], "nonstring-true": true };
  for (const v of fixture.nonString) {
    const input = v.name in values ? values[v.name] : undefined;
    assert.deepEqual(JSON.parse(JSON.stringify(parseOfferCard(input, { now: NOW }))), v.parse, v.name);
  }
  assert.equal(parseOfferCard(undefined, { now: NOW }).code, "bad-input");
});

test("parity: formatOfferCard writes the identical card, link and refusals for the board's views", () => {
  for (const v of fixture.format) {
    const offer = fromJson(v.offer);
    const got = JSON.parse(JSON.stringify(formatOfferCard(offer, { now: NOW })));
    assert.deepEqual(got, v.res, `format vector ${v.name}`);
  }
});

test("parity: an optional live cross-check against the desktop module when NOID_OFFERCARD_MODULE points at it", (t) => {
  const modulePath = process.env.NOID_OFFERCARD_MODULE;
  if (!modulePath) return t.skip("set NOID_OFFERCARD_MODULE to the desktop offercard.js to run the live cross-check");
  const desktop = createRequire(import.meta.url)(path.resolve(modulePath));
  const inputs = fixture.parse.map((v) => ({ input: v.input, opts: v.opts || {} }));
  for (let i = 0; i < 2000; i++) {
    const p = parse(inputs[i % inputs.length].input).ok ? card({ expiration: NOW + 600 + i }).payload : "";
    inputs.push({ input: mutate(p || card().payload, i), opts: {} });
  }
  for (const { input, opts } of inputs) {
    const a = JSON.stringify(parseOfferCard(input, { now: NOW, ...opts }));
    const b = JSON.stringify(desktop.parseOfferCard(input, { now: NOW, ...opts }));
    assert.equal(a, b);
  }
});

function mutate(str, seed) {
  const chars = [...str];
  let s = seed * 2654435761 + 1;
  const next = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const n = 1 + Math.floor(next() * 3);
  for (let k = 0; k < n; k++) {
    const i = Math.floor(next() * (chars.length + 1));
    const alphabet = "AZaz09-_=+/ \n\t#:.\u0000‮";
    const roll = next();
    if (roll < 0.4) chars.splice(i, 1);
    else if (roll < 0.8) chars.splice(i, 0, alphabet[Math.floor(next() * alphabet.length)]);
    else chars[i] = alphabet[Math.floor(next() * alphabet.length)];
  }
  return chars.join("");
}

// ---------------------------------------------------------------------------
// Round trip and formatting
// ---------------------------------------------------------------------------

test("round trip: every enabled network, asset and side writes a card that reads back to the same terms", () => {
  let n = 0;
  for (const net of Object.values(NETWORKS)) {
    for (const spec of Object.values(net.assets)) {
      for (const side of SIDES) {
        for (const id of [undefined, ID]) {
          const offer = { side, chain: net.chain, network: net.network, asset: spec.asset, noid_micro: "10000", quote_units: spec.min.toString(), expiration: NOW + 900, d: D, id };
          const w = formatOfferCard(offer, { now: NOW });
          if (!net.enabled) {
            assert.equal(w.ok, false);
            assert.equal(w.code, "network-disabled");
            continue;
          }
          assert.ok(w.ok, `${net.chain}/${net.network} ${spec.asset}: ${JSON.stringify(w)}`);
          assert.ok(w.url.startsWith(OFFER_URL_PREFIX));
          for (const text of [w.payload, w.url, `#${w.payload}`, w.text]) {
            const r = parse(text);
            assert.ok(r.ok, JSON.stringify(r));
            assert.equal(r.offer.side, side);
            assert.equal(r.offer.asset, spec.asset);
            assert.equal(r.offer.id, id === undefined ? null : id);
            assert.equal(r.payload, w.payload);
            assert.equal(r.url, w.url);
          }
          n++;
        }
      }
    }
  }
  assert.ok(n >= 24);
});

test("format: the card text, rate and amounts are exact (BigInt, no float)", () => {
  const r = card({ noid_micro: "5000000", quote_units: "1000000000000000" });
  assert.equal(
    r.text,
    [
      "No1d Swap offer card",
      "Side: Buy NOID",
      "Asset: ETH",
      "NOID amount: 5 NOID",
      "Quote amount: 0.001 ETH",
      "Rate: 0.0002 ETH per NOID",
      "Network: Ethereum Sepolia (testnet)",
      `Expires: ${new Date((NOW + 3600) * 1000).toISOString().slice(0, 19).replace("T", " ")} UTC`,
      `Offer ID: ${D}`,
      "Unsigned card: it proves nothing and moves no funds. Check the offer in the No1d Swap app.",
      `Review: ${OFFER_URL_PREFIX}${r.payload}`,
    ].join("\n"),
  );
  const tiny = parse(card({ noid_micro: "20000000", quote_units: "1" }).payload);
  assert.ok(tiny.ok);
  assert.match(tiny.review.lines.find((l) => l.k === "Rate").v, /^0\.0000000000000000?\d* ETH per NOID$|^less than /);
  // an 18-decimal amount stays exact beyond 2^53
  const big = parse(card({ network: "mainnet", quote_units: "999999999999999999", noid_micro: "20000000000" }).payload);
  assert.ok(big.ok);
  assert.equal(big.review.lines.find((l) => l.k === "Quote amount").v, "0.999999999999999999 ETH");
});

test("format: fields outside the public terms never reach a card", () => {
  const r = formatOfferCard({ ...BASE, invitation: "no1dinv1:secret", note: "SECRET-NOTE", address: "0xSECRET", key: "SECRET-KEY" }, { now: NOW });
  assert.ok(r.ok);
  assert.doesNotMatch(JSON.stringify(r), /SECRET|invitation|no1dinv1/);
  assert.doesNotMatch(Buffer.from(r.payload, "base64url").toString("latin1"), /SECRET|invitation/);
});

// ---------------------------------------------------------------------------
// Adversarial reading
// ---------------------------------------------------------------------------

test("input: control, bidi, zero-width, separator, private-use, surrogate and NEL characters are refused; LF and CRLF are fine", () => {
  const p = card().payload;
  for (const ch of ["\u0000", "\t", "\r", "\u001b", "\u007f", "\u0085", "​", "‍", "⁠", "﻿", "‪", "‮", "⁦", "⁩", " ", " ", "", "\ud800", "\udfff", "­", "\u{e0041}"]) {
    refused(p + ch, "control-chars");
    refused(ch + p, "control-chars");
    refused(card().text.replace("Side:", `Side:${ch}`), "control-chars");
  }
  assert.ok(parse(card().text.replace(/\n/g, "\r\n")).ok);
  assert.ok(parse(`\n\n  ${p}  \n`).ok);
  // a lone CR is a control character, not a line end
  refused(`${p}\r`, "control-chars");
});

test("input: the 4096-byte cap counts UTF-8 bytes, not characters", () => {
  refused("a".repeat(MAX_INPUT_BYTES + 1), "too-large");
  refused("é".repeat(MAX_INPUT_BYTES / 2 + 1), "too-large");
  refused("😀".repeat(MAX_INPUT_BYTES / 4 + 1), "too-large");
  assert.notEqual(parse("é".repeat(MAX_INPUT_BYTES / 2)).code, "too-large");
  // 4096 bytes exactly of a valid-shape payload is still refused for size of the payload, not the input
  refused("A".repeat(MAX_INPUT_BYTES), "payload-too-large");
});

test("input: only the one offer link is accepted; every other scheme, host, path, query and a second link is refused", () => {
  const p = card().payload;
  const base = `${OFFER_URL_PREFIX}${p}`;
  assert.ok(parse(base).ok);
  for (const bad of [
    `http://no1dswap.github.io/offer.html#${p}`,
    `https://no1dswap.github.io/explorer.html#${p}`,
    `https://no1dswap.github.io/offer.html?x=1#${p}`,
    `https://no1dswap.github.io.evil.example/offer.html#${p}`,
    `https://evil.example/offer.html#${p}`,
    `https://no1dswap.github.io@evil.example/offer.html#${p}`,
    `https://NO1DSWAP.github.io/offer.html#${p}`,
    `javascript:alert(1)`,
    `data:text/html,x`,
    `ftp://x/y`,
    `file:///etc/passwd`,
  ]) {
    refused(bad, "unsupported-url");
  }
  refused(`${base} ${base}`, "multiple-payloads");
  refused(`${card().text}\nhttps://example.org`, "unsupported-url");
  refused(`${base}!`, "bad-url");
  refused("just some words with no card", "not-found");
});

test("the private desktop scheme is never accepted: refused as an unsupported link", () => {
  const p = card().payload;
  const scheme = ["no1d", "//"].join(":");
  for (const bad of [`${scheme}offer#${p}`, `${scheme}offer?card=${p}`, `${scheme}${p}`, `see ${scheme}offer#${p}`]) {
    refused(bad, "unsupported-url");
  }
});

test("base64url: strict alphabet, no padding, no stray bits, no wrong length, printable ASCII only", () => {
  const p = card().payload;
  refused(`${p}=`, "not-found"); // padding is not part of the alphabet: no payload is found
  for (const bad of [p.replace(/-/g, "+") + "A", `${p.slice(0, 10)}+${p.slice(11)}`, `${p.slice(0, 10)}/${p.slice(11)}`, `${p}A`, p.slice(0, -2), "A", "-----", "_"]) {
    const r = parse(bad);
    assert.equal(r.ok, false, bad);
  }
  // a payload that is the right alphabet and length but has stray trailing bits
  const last = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const tail = p.at(-1);
  let strayCount = 0;
  for (const c of last) {
    if (c === tail) continue;
    if (Buffer.from(p.slice(0, -1) + c, "base64url").toString("base64url") !== p.slice(0, -1) + c) {
      assert.equal(parse(p.slice(0, -1) + c).code, "bad-encoding");
      strayCount++;
    }
  }
  assert.ok(strayCount >= 1, "found at least one stray-bits variant");
  // non-ASCII and control bytes behind valid base64url are refused
  refused(Buffer.from(canonical().replace("buy-noid", "buy-noï"), "utf8").toString("base64url"), "bad-encoding");
  refused(enc(canonical().replace("buy", "bu\u0001")), "bad-encoding");
  refused(enc(canonical().replace("buy", "bu\u007f")), "bad-encoding");
  refused("A".repeat(700), "payload-too-large");
});

test("JSON: only the exact canonical bytes are accepted (duplicates, order, spacing, escapes, numbers, extras)", () => {
  const cj = canonical();
  assert.ok(parse(enc(cj)).ok);
  const cases = {
    "duplicate key": [cj.replace('"v":1,', '"v":1,"v":1,'), "not-canonical"],
    "reordered keys": [`{"t":"no1d-offer-card","v":1,${cj.slice(cj.indexOf('"side"'))}`, "not-canonical"],
    "whitespace": [cj.replace(/,/g, ", "), "not-canonical"],
    "unicode escape": [cj.replace("buy-noid", "buy\\u002dnoid"), "not-canonical"],
    "float expiration": [cj.replace(/"expiration":\d+/, `"expiration":${NOW + 3600}.0`), "not-canonical"],
    "exponent expiration": [cj.replace(/"expiration":\d+/, '"expiration":1.8000036e9'), "not-canonical"],
    "string expiration": [cj.replace(/"expiration":(\d+)/, '"expiration":"$1"'), "bad-field"],
    "unknown field": [`${cj.slice(0, -1)},"x":"1"}`, "unknown-field"],
    "invitation field": [`${cj.slice(0, -1)},"invitation":"no1dinv1:abc"}`, "unknown-field"],
    "missing field": [cj.replace(/,"d":"[0-9a-f]+"/, ""), "missing-field"],
    "version 2": [cj.replace('"v":1', '"v":2'), "unsupported-version"],
    "version string": [cj.replace('"v":1', '"v":"1"'), "unsupported-version"],
    "wrong tag": [cj.replace("no1d-offer-card", "other"), "bad-field"],
    "__proto__": [`${cj.slice(0, -1)},"__proto__":{"a":1}}`, "forbidden-key"],
    "constructor": [`${cj.slice(0, -1)},"constructor":"x"}`, "forbidden-key"],
    "prototype": [`${cj.slice(0, -1)},"prototype":"x"}`, "forbidden-key"],
    "not json": ["{nope", "bad-json"],
    "array": ["[1,2]", "bad-json"],
    "null": ["null", "bad-json"],
    "string": ['"x"', "bad-json"],
    "number": ["1", "bad-json"],
    "empty object": ["{}", "missing-field"],
  };
  for (const [name, [json, code]] of Object.entries(cases)) {
    const r = parse(enc(json));
    assert.equal(r.ok, false, name);
    assert.equal(r.code, code, `${name}: ${JSON.stringify(r)}`);
  }
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal({}.a, undefined, "a __proto__ key in a card never reaches Object.prototype");
});

test("fields: every term is checked against the board's lists and limits", () => {
  const bad = (o, code) => refused(enc(canonical(o)), code);
  bad({ side: "swap" }, "bad-field");
  bad({ chain: "ETH" }, "bad-field");
  bad({ network: "Sepolia" }, "bad-field");
  bad({ asset: "eth" }, "bad-field");
  bad({ noid_micro: "05000000" }, "bad-field");
  bad({ noid_micro: "0" }, "bad-field");
  bad({ noid_micro: "-1" }, "bad-field");
  bad({ quote_units: "1e9" }, "bad-field");
  bad({ quote_units: "1.5" }, "bad-field");
  bad({ quote_units: "1".repeat(31) }, "bad-field");
  bad({ d: "ABCDEF0123456789abcdef0123456789" }, "bad-field");
  bad({ d: "abc" }, "bad-field");
  bad({ id: "zz".repeat(32) }, "bad-field");
  bad({ id: "AB".repeat(32) }, "bad-field");
  bad({ network: "goerli" }, "unsupported-network");
  bad({ chain: "xyz" }, "unsupported-network");
  bad({ asset: "DAI" }, "unsupported-asset");
  bad({ asset: "SOL" }, "unsupported-asset");
  assert.ok(parse(enc(canonical({ chain: "sol", network: "mainnet", asset: "SOL", quote_units: "890880" }))).ok);
  bad({ chain: "sol", network: "mainnet", asset: "SOL", quote_units: "890879" }, "amount-out-of-range");
  bad({ chain: "sol", network: "mainnet", asset: "SOL", quote_units: "25000000001" }, "amount-out-of-range");
  bad({ chain: "sol", network: "mainnet", asset: "SOL", noid_micro: "500000001", quote_units: "890880" }, "amount-out-of-range");
  assert.ok(parse(enc(canonical({ chain: "btc", network: "mainnet", asset: "BTC", quote_units: "10000" }))).ok);
  bad({ chain: "btc", network: "mainnet", asset: "BTC", quote_units: "9999" }, "amount-out-of-range");
  bad({ chain: "btc", network: "mainnet", asset: "BTC", quote_units: "25000001" }, "amount-out-of-range");
  bad({ chain: "btc", network: "mainnet", asset: "BTC", noid_micro: "500000001", quote_units: "10000" }, "amount-out-of-range");
  bad({ noid_micro: "9999" }, "amount-out-of-range");
  bad({ noid_micro: "20000001" }, "amount-out-of-range");
  bad({ quote_units: "10000000000000001" }, "amount-out-of-range");
  bad({ network: "mainnet", noid_micro: "20000000001" }, "amount-out-of-range");
  bad({ asset: "USDC", quote_units: "25000001" }, "amount-out-of-range");
  bad({ chain: "sol", network: "devnet", asset: "SOL", quote_units: "890879" }, "amount-out-of-range");
  assert.ok(parse(enc(canonical({ network: "mainnet", noid_micro: "20000000000", quote_units: "1000000000000000000" }))).ok);
});

test("expiry: the exact boundaries of the board's window (now exclusive, 24 h plus 5 min skew inclusive)", () => {
  const at = (e, now = NOW) => parse(enc(canonical({ expiration: e })), { now });
  assert.equal(at(NOW).code, "expired");
  assert.equal(at(NOW - 1).code, "expired");
  assert.equal(at(1).code, "expired");
  assert.ok(at(NOW + 1).ok);
  assert.ok(at(NOW + MAX_EXPIRY_S + CLOCK_SKEW_S).ok);
  assert.equal(at(NOW + MAX_EXPIRY_S + CLOCK_SKEW_S + 1).code, "expiry-too-far");
  assert.equal(at(9_999_999_999).code, "expiry-too-far");
  assert.equal(parse(enc(canonical({ expiration: 10_000_000_000 }))).code, "bad-field");
  assert.equal(parse(enc(canonical({ expiration: 0 }))).code, "bad-field");
});

test("text: every term line of a pasted card must say what the payload says; decoration is ignored", () => {
  const r = card({ id: ID });
  for (const [from, to] of [["Side: Buy NOID", "Side: Sell NOID"], ["Asset: ETH", "Asset: USDT"], ["NOID amount: 5 NOID", "NOID amount: 6 NOID"], [`Offer ID: ${D}`, `Offer ID: ${"f".repeat(32)}`], ["Network: Ethereum Sepolia (testnet)", "Network: Ethereum Mainnet"], [`Offer hash: ${ID}`, `Offer hash: ${"c".repeat(64)}`], ["Rate: 0.0002", "Rate: 1"], ["Quote amount: 0.001 ETH", "Quote amount: 9 ETH"]]) {
    assert.equal(r.text.includes(from), true, from);
    refused(r.text.replace(from, to), "text-mismatch");
  }
  assert.ok(parse(r.text.replace("Side: Buy NOID", "  side:   Buy    NOID  ")).ok);
  assert.ok(parse(r.text.replace("Rate:", "RATE:")).ok);
  assert.ok(parse(r.text.replace("Unsigned card", "Anything else here")).ok);
  assert.ok(parse(`Hello!\n${r.text}\nthanks`).ok);
  // a decorated card never changes what is shown: the review comes from the payload
  const shown = parse(r.text.replace("No1d Swap offer card", "Free money, act now"));
  assert.equal(shown.review.lines[0].v, "Buy NOID");
});

test("the card's own link wins nothing: a link inside a card whose terms differ is a text mismatch, and two cards are refused", () => {
  const a = card({ asset: "USDT", quote_units: "25000000" });
  const b = card({});
  refused(`${b.text.split("\n").slice(0, -1).join("\n")}\nReview: ${a.url}`, "text-mismatch");
  refused(`${a.text}\n${b.text}`, "multiple-payloads");
});

// ---------------------------------------------------------------------------
// Results: frozen, read-only, no function, never an echo of the input
// ---------------------------------------------------------------------------

function everyValue(value, visit, seen = new Set()) {
  visit(value);
  if (value !== null && typeof value === "object" && !seen.has(value)) {
    seen.add(value);
    for (const k of Reflect.ownKeys(value)) everyValue(value[k], visit, seen);
  }
}

test("results: frozen all the way down, plain data only, nothing to act on", () => {
  const r = parse(card({ id: ID }).text);
  assert.ok(r.ok);
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.offer) && Object.isFrozen(r.review) && Object.isFrozen(r.review.lines) && Object.isFrozen(r.review.warnings));
  for (const line of r.review.lines) assert.ok(Object.isFrozen(line));
  everyValue(r, (x) => assert.notEqual(typeof x, "function"));
  assert.equal(r.review.readOnly, true);
  assert.equal(r.review.verified, false);
  assert.match(r.review.title, /unverified, read-only/);
  assert.match(r.review.notice, /Nothing was started, signed, locked or sent/);
  assert.throws(() => {
    r.review.verified = true;
  }, TypeError);
  assert.throws(() => {
    r.review.lines.push({ k: "x", v: "y" });
  }, TypeError);
  assert.equal(r.review.verified, false);
  const refusal = parse("");
  assert.ok(Object.isFrozen(refusal));
  const preview = previewOfferCard(card().text, { now: NOW });
  assert.ok(Object.isFrozen(preview) && Object.keys(preview).sort().join() === "ok,review,source");
});

test("review: unsigned warning always, mainnet vs testnet wording, under-5-minutes warning", () => {
  const test1 = parse(card().payload).review;
  assert.equal(test1.testnet, true);
  assert.match(test1.warnings[0], /not signed: anyone can write one/);
  assert.ok(test1.warnings.includes("This offer is on a test network: no real funds."));
  assert.equal(test1.warnings.some((w) => /under 5 minutes/.test(w)), false);
  const main = parse(enc(canonical({ network: "mainnet" }))).review;
  assert.equal(main.testnet, false);
  assert.ok(main.warnings.includes("This offer is on a mainnet: real funds."));
  const soon = parse(enc(canonical({ expiration: NOW + 299 }))).review;
  assert.ok(soon.warnings.includes("This offer expires in under 5 minutes."));
  assert.equal(parse(enc(canonical({ expiration: NOW + 300 }))).review.warnings.some((w) => /under 5 minutes/.test(w)), false);
  assert.equal(soon.expiresInS, 299);
  assert.match(soon.summary, /^Buy 5 NOID for 0\.001 ETH on Ethereum Sepolia \(testnet\)$/);
});

test("refusals: fixed sentences that never repeat the input, and nothing throws", () => {
  const marker = "ZZ-MARKER-9f3a";
  const inputs = [marker, `${marker}\u0000`, `https://evil.example/${marker}`, `#${marker}`, enc(`{"${marker}":1}`), enc(canonical({ asset: marker })), `${OFFER_URL_PREFIX}${marker}!`, card().text.replace("Side: Buy NOID", `Side: ${marker}`), `no1dinv1:${marker}`];
  for (const input of inputs) {
    const r = parse(input);
    assert.equal(r.ok, false);
    assert.equal(JSON.stringify(r).includes(marker), false, `echoed in ${JSON.stringify(r)}`);
    assert.equal(r.reason, REASONS[r.code]);
  }
});

test("robustness: a deterministic fuzz of 6000 mutated and random inputs never throws and never accepts a non-canonical card", () => {
  const good = card({ id: ID });
  const seeds = [good.payload, good.url, good.text, `#${good.payload}`];
  let s = 12345;
  const next = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (let i = 0; i < 6000; i++) {
    let input;
    if (i % 3 === 0) input = Array.from({ length: Math.floor(next() * 80) }, () => String.fromCharCode(Math.floor(next() * 0x250))).join("");
    else input = mutate(seeds[i % seeds.length], i);
    const r = parse(input);
    assert.equal(typeof r.ok, "boolean");
    if (r.ok) {
      // whatever got through is exactly a canonical card: its link rebuilds from its own terms
      assert.equal(r.url, formatOfferCard(r.offer, { now: NOW }).url);
      assert.equal(enc(canonical({ ...r.offer })), r.payload);
    }
  }
  for (const v of [null, undefined, 1, true, {}, [], () => {}, Symbol("x"), 10n]) assert.equal(parseOfferCard(v, { now: NOW }).ok, false);
});

test("robustness: long adversarial inputs finish quickly (no backtracking blow-up)", () => {
  const t0 = process.hrtime.bigint();
  for (const input of [" ".repeat(4000), `${" ".repeat(2000)}x${" ".repeat(2000)}`, "\n".repeat(4000), "a:".repeat(2000), `${OFFER_URL_PREFIX}${"A".repeat(4000)}`, "A ".repeat(2000), "Side:".repeat(800)]) {
    assert.equal(parse(input).ok, false);
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(ms < 1500, `took ${ms} ms`);
});

test("options: a bad clock or expectation is refused, the app's network can be required, and the clock option is honoured", () => {
  const p = card().payload;
  for (const now of [-1, 1.5, "5", NaN, 10_000_000_000]) assert.equal(parseOfferCard(p, { now }).code, "bad-options");
  for (const expect of [{}, [], { chain: "ETH" }, { network: "x".repeat(11) }, "eth", 5]) assert.equal(parseOfferCard(p, { now: NOW, expect }).code, "bad-options");
  assert.ok(parse(p, { expect: { chain: "eth", network: "sepolia" } }).ok);
  assert.equal(parse(p, { expect: { chain: "eth", network: "mainnet" } }).code, "network-mismatch");
  assert.equal(parse(p, { expect: { chain: "sol" } }).code, "network-mismatch");
  assert.ok(parseOfferCard(p, { now: () => NOW + 10 }).ok);
  assert.equal(parseOfferCard(p, { now: () => NOW + 3600 }).code, "expired");
  assert.equal(formatOfferCard(BASE, { now: -5 }).code, "bad-options");
});

test("remainingState: whole seconds, the 5-minute threshold, never negative", () => {
  assert.deepEqual({ ...remainingState(100, 100) }, { remainingS: 0, state: "expired", text: "Expired" });
  assert.equal(remainingState(100, 5000).state, "expired");
  assert.equal(remainingState(100, 5000).remainingS, 0);
  assert.deepEqual({ ...remainingState(NOW + 59, NOW) }, { remainingS: 59, state: "soon", text: "59 s left" });
  assert.equal(remainingState(NOW + 299, NOW).state, "soon");
  assert.equal(remainingState(NOW + 300, NOW).state, "open");
  assert.equal(remainingState(NOW + 3725, NOW).text, "1 h 02 min 05 s left");
  assert.equal(remainingState(NOW + 125, NOW).text, "2 min 05 s left");
  assert.equal(remainingState(NaN, NOW).state, "expired");
  assert.equal(remainingState(1.5, NOW).state, "expired");
  assert.ok(Object.isFrozen(remainingState(NOW + 5, NOW)));
});

// ---------------------------------------------------------------------------
// The core is pure
// ---------------------------------------------------------------------------

test("offer-core.js is pure: no DOM, network, storage, environment, require or private scheme; exports only plain data and pure functions", () => {
  const src = readFileSync(path.join(ROOT, "js/offer-core.js"), "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(code, /\b(?:document|window|self|globalThis|navigator|location|localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|WebSocket|sendBeacon|require|process|Buffer|crypto|eval)\b/);
  assert.doesNotMatch(code, /\bnew\s+Function\b|\.innerHTML|import\s*\(/);
  assert.doesNotMatch(src, new RegExp(["no1d", "//"].join(":")));
  assert.doesNotMatch(src, new RegExp(["/Us", "ers/", "|/ho", "me/", "|\\.cla", "ude"].join("")));
  assert.deepEqual(Object.keys(core).sort(), ["CARD_TAG", "CARD_VERSION", "CLOCK_SKEW_S", "MAX_EXPIRY_S", "MAX_INPUT_BYTES", "MAX_PAYLOAD_BYTES", "NETWORKS", "NOID_DECIMALS", "OFFER_URL_PREFIX", "REASONS", "SIDES", "SOON_SECONDS", "formatOfferCard", "parseOfferCard", "previewOfferCard", "remainingState"]);
  assert.ok(Object.isFrozen(REASONS) && Object.isFrozen(NETWORKS) && Object.isFrozen(SIDES));
  assert.ok(Object.isFrozen(NETWORKS["eth/sepolia"].assets));
});

test("v0.5.0 multi-EVM mainnets: Base, Optimism, Arbitrum One, Polygon PoS, BSC (18-dec USDT/USDC + Binance-Peg warning); Base USDT and all testnets refused", () => {
  const validCases = [
    { chain: "base", network: "mainnet", asset: "ETH", noid_micro: "5000000", quote_units: "100000000000000000" },
    { chain: "base", network: "mainnet", asset: "USDC", noid_micro: "10000000", quote_units: "5000000" },
    { chain: "optimism", network: "mainnet", asset: "USDT", noid_micro: "10000000", quote_units: "5000000" },
    { chain: "arbitrum", network: "mainnet", asset: "USDC", noid_micro: "10000000", quote_units: "5000000" },
    { chain: "polygon", network: "mainnet", asset: "POL", noid_micro: "10000000", quote_units: "5000000000000000000000" },
    { chain: "bsc", network: "mainnet", asset: "BNB", noid_micro: "10000000", quote_units: "5000000000000000000" },
    { chain: "bsc", network: "mainnet", asset: "USDT", noid_micro: "10000000", quote_units: "2500000000000000000000" },
    { chain: "bsc", network: "mainnet", asset: "USDC", noid_micro: "10000000", quote_units: "12500000000000000000" },
  ];
  for (const c of validCases) {
    const built = formatOfferCard({ ...BASE, ...c }, { now: NOW });
    assert.equal(built.ok, true, `${c.chain}/${c.asset}: ${built.reason || ""}`);
    const parsed = parseOfferCard(built.text, { now: NOW });
    assert.equal(parsed.ok, true, `${c.chain}/${c.asset}: ${parsed.reason || ""}`);
    assert.equal(parsed.offer.chain, c.chain);
    assert.equal(parsed.offer.asset, c.asset);
    assert.equal(parsed.review.testnet, false);
    if (c.chain === "bsc" && (c.asset === "USDT" || c.asset === "USDC")) {
      assert.ok(parsed.review.warnings.some((w) => /Binance-Peg/i.test(w) && /bridge/i.test(w) && /depeg/i.test(w)));
    }
  }
  // Base USDT must fail closed
  const baseUsdt = formatOfferCard({ ...BASE, chain: "base", network: "mainnet", asset: "USDT", quote_units: "1000000" }, { now: NOW });
  assert.equal(baseUsdt.ok, false);
  assert.equal(baseUsdt.code, "unsupported-asset");

  // Polygon > 5,000 POL, BSC > 5 BNB, BSC > 2,500 18-dec USDT must fail closed
  assert.equal(formatOfferCard({ ...BASE, chain: "polygon", network: "mainnet", asset: "POL", quote_units: "5000000000000000000001" }, { now: NOW }).code, "amount-out-of-range");
  assert.equal(formatOfferCard({ ...BASE, chain: "bsc", network: "mainnet", asset: "BNB", quote_units: "5000000000000000001" }, { now: NOW }).code, "amount-out-of-range");
  assert.equal(formatOfferCard({ ...BASE, chain: "bsc", network: "mainnet", asset: "USDT", quote_units: "2500000000000000000001" }, { now: NOW }).code, "amount-out-of-range");

  // New EVM testnets are completely absent (unsupported-network)
  for (const [chain, network] of [
    ["base", "sepolia"],
    ["optimism", "sepolia"],
    ["arbitrum", "sepolia"],
    ["polygon", "amoy"],
    ["bsc", "testnet"],
  ]) {
    const r = formatOfferCard({ ...BASE, chain, network, asset: "ETH" }, { now: NOW });
    assert.equal(r.ok, false);
    assert.equal(r.code, "unsupported-network");
  }
});
