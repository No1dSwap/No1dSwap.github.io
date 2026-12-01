import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  ASSET_SPECS,
  CHECKSUM_BYTES,
  CODE_PREFIX,
  ERC20_HTLC_CODE_HASH,
  KEYS,
  KEYS_V2,
  KIND,
  MAX_BYTES,
  MAX_CODE_CHARS,
  NETWORK_SPECS,
  URI_PREFIX,
  URI_SCHEME,
  buildInvitationJson,
  buildInviteUri,
  calculateRate,
  decodeBech32m,
  decodeInvite,
  encodeBech32m,
  encodeInvite,
  ethAddressProblem,
  formatGroupedDecimal,
  getAssetSpec,
  inspectInput,
  isPinnedContract,
  keccak256,
  noidAddressProblem,
  parseCode,
  parseInvitationJson,
  parseInviteUri,
  requirePinnedContract,
  sanitizeDisplayText,
  sha256,
  toChecksumAddress,
  toDecimal,
} from "../js/invite-codec.js";

import { DEMO_OFFERS, PROTOCOL_CONSTANTS } from "../js/sample-offers.js";

const SAMPLE_NOID = encodeBech32m(new Uint8Array(32).fill(0x42), "o");
const SAMPLE_ETH = toChecksumAddress("0x111122223333444455556666777788889999aaaa");
const UNPINNED_CONTRACT = toChecksumAddress("0x9999888877776666555544443333222211110000");

function hexOf(bytes) {
  return Buffer.from(bytes).toString("hex");
}

function makeRawCode(payloadText) {
  const payload = Buffer.from(payloadText, "utf8");
  const csum = crypto.createHash("sha256").update(payload).digest().subarray(0, CHECKSUM_BYTES);
  return CODE_PREFIX + Buffer.concat([payload, csum]).toString("base64url");
}

test("pure-JS sha256 matches Node crypto across empty, short, and multi-block inputs", () => {
  const vectors = [
    "",
    "abc",
    "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
    "a".repeat(1000),
    JSON.stringify({ kind: KIND, v: 1, network: "mainnet" }),
  ];
  for (const input of vectors) {
    const got = hexOf(sha256(input));
    const want = crypto.createHash("sha256").update(input, "utf8").digest("hex");
    assert.equal(got, want);
  }
});

test("keccak256 and EIP-55 address checks match pinned Ethereum contracts", () => {
  assert.equal(
    hexOf(keccak256("")),
    "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470",
  );
  const mainnetContract = "0x4e364cC86EdBF307CC6F336F3a72e1a24d284D70";
  const sepoliaContract = "0x48Ce4D6cf3c175737532017e82B9261b51F8E5eF";
  assert.equal(toChecksumAddress(mainnetContract.toLowerCase()), mainnetContract);
  assert.equal(toChecksumAddress(sepoliaContract.toLowerCase()), sepoliaContract);
  assert.equal(ethAddressProblem(mainnetContract), null);
  assert.equal(ethAddressProblem(mainnetContract.toLowerCase()), null);
  assert.equal(ethAddressProblem(mainnetContract.toUpperCase().replace("0X", "0x")), null);

  // Flip case of one letter to break EIP-55 mixed-case checksum
  const broken = mainnetContract.replace("cC", "Cc");
  assert.notEqual(ethAddressProblem(broken), null);
  assert.notEqual(ethAddressProblem("0x1234"), null);
  assert.notEqual(ethAddressProblem("not-an-address"), null);
});

test("Bech32m Parano1d o1... encode and decode checks", () => {
  const payload = new Uint8Array(32);
  for (let i = 0; i < 32; i++) payload[i] = i;
  const addr = encodeBech32m(payload, "o");
  assert.ok(addr.startsWith("o1"));
  assert.equal(addr.length, 60);

  const decoded = decodeBech32m(addr, "o", 32);
  assert.equal(decoded.ok, true);
  assert.deepEqual(decoded.bytes, payload);
  assert.equal(noidAddressProblem(addr), null);

  // Uppercase, wrong HRP, corrupted character
  assert.notEqual(noidAddressProblem(addr.toUpperCase()), null);
  assert.notEqual(noidAddressProblem("x" + addr.slice(1)), null);
  const mutated = addr.slice(0, -1) + (addr.endsWith("q") ? "p" : "q");
  assert.notEqual(noidAddressProblem(mutated), null);

  // Bidi character in invalid address is sanitized in error reason
  const withBidi = decodeBech32m("o1\u202eabc");
  assert.equal(withBidi.ok, false);
  assert.equal(withBidi.reason.includes("\u202e"), false);
});

test("encodeInvite -> decodeInvite round-trips mainnet and sepolia with exact decimals", () => {
  const main = encodeInvite({
    network: "mainnet",
    noidAmount: "20000",
    ethAmount: "1",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(main.ok, true);
  assert.ok(main.code.startsWith(CODE_PREFIX));
  assert.equal(main.canonicalCode, main.code);
  assert.equal(main.contractPinned, true);
  assert.match(main.code.slice(CODE_PREFIX.length), /^[A-Za-z0-9_-]+$/);

  const decodedMain = decodeInvite(`  ${main.code}\n`);
  assert.equal(decodedMain.ok, true);
  assert.equal(decodedMain.source, "code");
  assert.equal(decodedMain.canonicalCode, main.code);
  assert.equal(decodedMain.contractPinned, true);
  assert.equal(decodedMain.checks.checksumValid, true);
  assert.equal(decodedMain.checks.matchesPinnedContract, true);
  assert.equal(decodedMain.fields.role, "alice");
  assert.equal(decodedMain.fields.profile, "production");
  assert.equal(decodedMain.fields.network, "mainnet");
  assert.equal(decodedMain.fields.contract, NETWORK_SPECS.mainnet.pinnedContract);
  assert.equal(decodedMain.fields.contract_version, "1");
  assert.equal(decodedMain.fields.noid_amount, "20000");
  assert.equal(decodedMain.fields.eth_amount, "1");
  assert.equal(decodedMain.fields.noid_micronoid, "20000000000");
  assert.equal(decodedMain.fields.eth_wei, "1000000000000000000");
  assert.equal(decodedMain.fields.bob_noid, SAMPLE_NOID);
  assert.equal(decodedMain.fields.bob_eth, SAMPLE_ETH);

  // Exact fractional precision (smallest micro-NOID and smallest wei)
  const sep = encodeInvite({
    network: "sepolia",
    noidAmount: "0.000001",
    ethAmount: "0.000000000000000001",
    contractVersion: 2,
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(sep.ok, true);
  const decodedSep = parseCode(sep.code);
  assert.equal(decodedSep.ok, true);
  assert.equal(decodedSep.fields.profile, "sepolia");
  assert.equal(decodedSep.fields.contract_version, "2");
  assert.equal(decodedSep.fields.noid_amount, "0.000001");
  assert.equal(decodedSep.fields.eth_amount, "0.000000000000000001");
  assert.equal(toDecimal("5000000", 6), "5");

  // Raw JSON fallback parity
  const rawRes = decodeInvite(main.json);
  assert.equal(rawRes.ok, true);
  assert.equal(rawRes.source, "json");
  assert.equal(rawRes.canonicalCode, main.code);
  assert.equal(rawRes.checks.checksumValid, null);
  assert.deepEqual(rawRes.raw, decodedMain.raw);
});

test("canonicalCode is invariant across reordered JSON keys and whitespace", () => {
  const canonical = encodeInvite({
    network: "sepolia",
    noidAmount: "5",
    ethAmount: "0.001",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(canonical.ok, true);

  // Reordered keys + extra whitespace inside a valid checksummed no1dinv1: code
  const reorderedJson = `{
    "bob_eth": "${SAMPLE_ETH}",
    "bob_noid": "${SAMPLE_NOID}",
    "eth_wei": "1000000000000000",
    "noid_micronoid": "5000000",
    "contract_version": 1,
    "contract": "${NETWORK_SPECS.sepolia.pinnedContract}",
    "network": "sepolia",
    "v": 1,
    "kind": "${KIND}"
  }`;
  const nonCanonicalCode = makeRawCode(reorderedJson);
  assert.notEqual(nonCanonicalCode, canonical.code);

  const d1 = decodeInvite(nonCanonicalCode);
  const d2 = decodeInvite(reorderedJson);
  assert.equal(d1.ok, true);
  assert.equal(d2.ok, true);
  assert.equal(d1.canonicalCode, canonical.canonicalCode);
  assert.equal(d2.canonicalCode, canonical.canonicalCode);

  // buildInviteUri canonicalizes the emitted URI
  const builtUri = buildInviteUri(nonCanonicalCode);
  assert.equal(builtUri.ok, true);
  assert.equal(builtUri.canonicalCode, canonical.canonicalCode);
  assert.equal(builtUri.uri, `${URI_PREFIX}${encodeURIComponent(canonical.canonicalCode)}`);
});

test("contractPinned and requirePinnedContract refuse unpinned contracts", () => {
  assert.equal(isPinnedContract("mainnet", NETWORK_SPECS.mainnet.pinnedContract), true);
  assert.equal(isPinnedContract("sepolia", NETWORK_SPECS.sepolia.pinnedContract), true);
  assert.equal(isPinnedContract("sepolia", UNPINNED_CONTRACT), false);

  const unpinnedJson = JSON.stringify({
    kind: KIND,
    v: 1,
    network: "sepolia",
    contract: UNPINNED_CONTRACT,
    contract_version: 1,
    noid_micronoid: "5000000",
    eth_wei: "1000000000000000",
    bob_noid: SAMPLE_NOID,
    bob_eth: SAMPLE_ETH,
  });
  const unpinnedCode = makeRawCode(unpinnedJson);
  const decoded = decodeInvite(unpinnedCode);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.contractPinned, false);
  assert.equal(decoded.checks.matchesPinnedContract, false);
  assert.equal(decoded.uri, null);

  const enforced = requirePinnedContract(decoded);
  assert.equal(enforced.ok, false);
  assert.equal(enforced.code, "UNPINNED_CONTRACT");

  const uriAttempt = buildInviteUri(unpinnedCode);
  assert.equal(uriAttempt.ok, false);
  assert.equal(uriAttempt.code, "UNPINNED_CONTRACT");
});

test("sanitizeDisplayText strips bidi, zero-width, invisible fillers, variation selectors, control chars, zalgo marks, and enforces max length", () => {
  const dirty = "Hello\u202Eworld\u200B\uFEFF\u2066test\u2069\u061C\x00\x07\n\t  spacing  ";
  assert.equal(sanitizeDisplayText(dirty, 140), "Helloworldtest spacing");

  // Invisible fillers & variation selectors outside \p{Cf}
  const fillers =
    "A\u034FB\u115FC\u1160D\u3164E\uFFA0F\u2800G\u00ADH\u180EI\uFE00J\uFE0FK\u{E0100}L\u{E01EF}M";
  assert.equal(sanitizeDisplayText(fillers, 140), "ABCDEFGHIJKLM");

  // Combining marks capped to at most 2 per base character; leading/post-space combining marks stripped
  const normalDiacritics = "caf\u0065\u0301 \u0065\u0302\u0323";
  assert.equal(sanitizeDisplayText(normalDiacritics, 140), "cafe\u0301 e\u0302\u0323");

  const zalgo = "\u0301\u0302z" + "\u0301\u0302\u0303\u0304\u0305\u0306" + "a \u0308b\u0300\u0301\u0302\u0303";
  assert.equal(sanitizeDisplayText(zalgo, 140), "z\u0301\u0302a b\u0300\u0301");

  const longText = "a".repeat(200);
  assert.equal(sanitizeDisplayText(longText, 140).length, 140);
  assert.equal(sanitizeDisplayText(longText, 20).length, 20);

  // Surrogate pairs are not split
  const emojis = "\uD83D\uDD12".repeat(10);
  assert.equal([...sanitizeDisplayText(emojis, 3)].length, 3);

  assert.equal(sanitizeDisplayText(null), "");
  assert.equal(sanitizeDisplayText(undefined), "");
});

test("rejects checksum corruption, truncation, non-canonical base64url, BOM, and oversize inputs", () => {
  const valid = encodeInvite({
    network: "sepolia",
    noidAmount: "5",
    ethAmount: "0.001",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(valid.ok, true);
  const body = valid.code.slice(CODE_PREFIX.length);

  // Flip first body character (payload corruption)
  const flippedStart = CODE_PREFIX + (body[0] === "A" ? "B" : "A") + body.slice(1);
  const rStart = decodeInvite(flippedStart);
  assert.equal(rStart.ok, false);
  assert.equal(rStart.code, "CHECKSUM");

  // Flip last character (checksum corruption)
  const flippedEnd = valid.code.slice(0, -1) + (valid.code.endsWith("A") ? "B" : "A");
  const rEnd = decodeInvite(flippedEnd);
  assert.equal(rEnd.ok, false);
  assert.ok(rEnd.code === "CHECKSUM" || rEnd.code === "DAMAGED");

  // Truncated codes
  assert.equal(decodeInvite(valid.code.slice(0, -4)).ok, false);
  assert.equal(decodeInvite(CODE_PREFIX).ok, false);
  assert.equal(decodeInvite(CODE_PREFIX + "AAAA").ok, false);

  // Non-canonical base64url (padded with '=' or invalid chars)
  assert.equal(decodeInvite(valid.code + "=").ok, false);
  assert.equal(decodeInvite(CODE_PREFIX + "!!!invalid!!!").ok, false);

  // Leading UTF-8 BOM on JSON rejected
  assert.equal(decodeInvite("\ufeff" + valid.json).ok, false);

  // Empty & non-string
  assert.equal(decodeInvite("").ok, false);
  assert.equal(decodeInvite("   \n\t ").ok, false);
  assert.equal(decodeInvite(null).ok, false);

  // Oversize code (> MAX_CODE_CHARS)
  const huge = CODE_PREFIX + "A".repeat(MAX_CODE_CHARS);
  const rHuge = decodeInvite(huge);
  assert.equal(rHuge.ok, false);
  assert.equal(rHuge.code, "TOO_LARGE");

  // Oversize JSON payload (> MAX_BYTES) even with valid checksum
  const bigJson = `{"kind":"${KIND}","pad":"${"x".repeat(MAX_BYTES)}"}`;
  const bigCode = makeRawCode(bigJson);
  const rBig = decodeInvite(bigCode);
  assert.equal(rBig.ok, false);
  assert.equal(rBig.code, "TOO_LARGE");
});

test("enforces mainnet and sepolia caps, contract version rules, and address integrity", () => {
  // Over mainnet NOID cap (20,000 NOID)
  const overMainNoid = encodeInvite({
    network: "mainnet",
    noidAmount: "20000.000001",
    ethAmount: "0.1",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(overMainNoid.ok, false);

  // Over mainnet ETH cap (1 ETH)
  const overMainEth = encodeInvite({
    network: "mainnet",
    noidAmount: "100",
    ethAmount: "1.000000000000000001",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(overMainEth.ok, false);

  // Over Sepolia NOID cap (20 NOID)
  const overSepNoid = encodeInvite({
    network: "sepolia",
    noidAmount: "20.000001",
    ethAmount: "0.001",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(overSepNoid.ok, false);

  // Over Sepolia ETH cap (0.01 ETH)
  const overSepEth = encodeInvite({
    network: "sepolia",
    noidAmount: "5",
    ethAmount: "0.010000000000000001",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(overSepEth.ok, false);

  // Over-cap code crafted externally with valid checksum must be rejected by decodeInvite
  const overCapJson = JSON.stringify({
    kind: KIND,
    v: 1,
    network: "mainnet",
    contract: NETWORK_SPECS.mainnet.pinnedContract,
    contract_version: 1,
    noid_micronoid: "20000000001",
    eth_wei: "100000000000000000",
    bob_noid: SAMPLE_NOID,
    bob_eth: SAMPLE_ETH,
  });
  const rOverCap = decodeInvite(makeRawCode(overCapJson));
  assert.equal(rOverCap.ok, false);
  assert.equal(rOverCap.code, "CAPS");

  // Mainnet rejects contract version 2
  const mainV2 = encodeInvite({
    network: "mainnet",
    contractVersion: 2,
    noidAmount: "10",
    ethAmount: "0.01",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(mainV2.ok, false);

  // External mainnet v2 code rejected by decodeInvite
  const mainV2Json = JSON.stringify({
    kind: KIND,
    v: 1,
    network: "mainnet",
    contract: NETWORK_SPECS.mainnet.pinnedContract,
    contract_version: 2,
    noid_micronoid: "10000000",
    eth_wei: "1000000000000000",
    bob_noid: SAMPLE_NOID,
    bob_eth: SAMPLE_ETH,
  });
  const rMainV2 = decodeInvite(makeRawCode(mainV2Json));
  assert.equal(rMainV2.ok, false);
  assert.equal(rMainV2.code, "VERSION");

  // Unsupported network ("rehearsal") rejected
  const rehearsalJson = JSON.stringify({
    kind: KIND,
    v: 1,
    network: "rehearsal",
    contract: NETWORK_SPECS.sepolia.pinnedContract,
    contract_version: 1,
    noid_micronoid: "5000000",
    eth_wei: "1000000000000000",
    bob_noid: SAMPLE_NOID,
    bob_eth: SAMPLE_ETH,
  });
  const rReh = decodeInvite(makeRawCode(rehearsalJson));
  assert.equal(rReh.ok, false);
  assert.equal(rReh.code, "NETWORK");

  // Bob ETH cannot equal HTLC contract
  const sameAsContract = encodeInvite({
    network: "mainnet",
    noidAmount: "10",
    ethAmount: "0.01",
    bobNoid: SAMPLE_NOID,
    bobEth: NETWORK_SPECS.mainnet.pinnedContract,
  });
  assert.equal(sameAsContract.ok, false);
});

test("strictly rejects unexpected, secret, and duplicate fields and sanitizes attacker keys", () => {
  // Reject unexpected/secret fields in encodeInvite
  for (const badKey of ["privateKey", "secret", "recoveryCode", "mnemonic", "note", "single_node_ok"]) {
    const res = encodeInvite({
      network: "sepolia",
      noidAmount: "5",
      ethAmount: "0.001",
      bobNoid: SAMPLE_NOID,
      bobEth: SAMPLE_ETH,
      [badKey]: "should-never-be-accepted",
    });
    assert.equal(res.ok, false, `expected ${badKey} to be rejected`);
    assert.equal(res.field, badKey);
  }

  // Reject extra key with bidi/zero-width/huge name in wire code and ensure sanitized error
  const evilKey = "\u202Eevil\u200B" + "x".repeat(80);
  const extraKeyJson = JSON.stringify({
    kind: KIND,
    v: 1,
    network: "sepolia",
    contract: NETWORK_SPECS.sepolia.pinnedContract,
    contract_version: 1,
    noid_micronoid: "5000000",
    eth_wei: "1000000000000000",
    bob_noid: SAMPLE_NOID,
    bob_eth: SAMPLE_ETH,
    [evilKey]: "0xdeadbeef",
  });
  const rExtra = decodeInvite(makeRawCode(extraKeyJson));
  assert.equal(rExtra.ok, false);
  assert.equal(rExtra.code, "UNEXPECTED_FIELD");
  assert.equal(rExtra.error.includes("\u202E"), false);
  assert.equal(rExtra.error.includes("\u200B"), false);
  assert.ok(rExtra.field.length <= 32);

  // Reject duplicate keys (including unicode-escaped duplicate key name)
  const dupJson =
    `{"kind":"${KIND}","v":1,"network":"sepolia","contract":"${NETWORK_SPECS.sepolia.pinnedContract}",` +
    `"contract_version":1,"noid_micronoid":"5000000","eth_wei":"1000000000000000",` +
    `"eth_w\\u0065i":"2000000000000000","bob_noid":"${SAMPLE_NOID}","bob_eth":"${SAMPLE_ETH}"}`;
  const rDup = parseInvitationJson(dupJson);
  assert.equal(rDup.ok, false);
  assert.equal(rDup.code, "DAMAGED");

  // Reject JSON number for amounts (strings required to avoid precision loss)
  const numAmountJson = JSON.stringify({
    kind: KIND,
    v: 1,
    network: "sepolia",
    contract: NETWORK_SPECS.sepolia.pinnedContract,
    contract_version: 1,
    noid_micronoid: 5000000,
    eth_wei: "1000000000000000",
    bob_noid: SAMPLE_NOID,
    bob_eth: SAMPLE_ETH,
  });
  assert.equal(parseInvitationJson(numAmountJson).ok, false);
});

test("no1d-invite://invite URI round-trip and strict validation", () => {
  const inv = encodeInvite({
    network: "mainnet",
    noidAmount: "500",
    ethAmount: "0.1",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(inv.ok, true);

  const built = buildInviteUri(inv.code);
  assert.equal(built.ok, true);
  assert.ok(built.uri.startsWith("no1d-invite://invite?code=no1dinv1%3A"));

  const parsed = parseInviteUri(built.uri);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.source, "uri");
  assert.equal(parsed.canonicalCode, inv.canonicalCode);
  assert.equal(parsed.contractPinned, true);
  assert.equal(parsed.fields.noid_amount, "500");
  assert.equal(parsed.fields.eth_amount, "0.1");

  // Unified inspectInput handles URI, code, and raw JSON identically
  const viaInspectUri = inspectInput(built.uri);
  const viaInspectCode = inspectInput(inv.code);
  assert.equal(viaInspectUri.ok, true);
  assert.equal(viaInspectCode.ok, true);
  assert.equal(viaInspectUri.canonicalCode, viaInspectCode.canonicalCode);
  assert.deepEqual(viaInspectUri.raw, viaInspectCode.raw);

  // Reject wrong/old schemes, wrong host, extra query param, credentials/port, fragment, oversize
  assert.equal(parseInviteUri(`noidswap://invite?code=${encodeURIComponent(inv.code)}`).ok, false);
  assert.equal(parseInviteUri(`https://invite?code=${encodeURIComponent(inv.code)}`).ok, false);
  assert.equal(parseInviteUri(`no1d-invite://swap?code=${encodeURIComponent(inv.code)}`).ok, false);
  assert.equal(parseInviteUri(`${built.uri}&extra=1`).ok, false);
  assert.equal(parseInviteUri(`${built.uri}#frag`).ok, false);
  assert.equal(parseInviteUri(`no1d-invite://user@invite?code=${encodeURIComponent(inv.code)}`).ok, false);
  assert.equal(parseInviteUri(`no1d-invite://invite:8080?code=${encodeURIComponent(inv.code)}`).ok, false);
  assert.equal(parseInviteUri("no1d-invite://invite?code=not-a-code").ok, false);
  const hugeUri = `no1d-invite://invite?code=${CODE_PREFIX}${"A".repeat(MAX_CODE_CHARS)}`;
  const rHugeUri = parseInviteUri(hugeUri);
  assert.equal(rHugeUri.ok, false);
  assert.equal(rHugeUri.code, "TOO_LARGE");
});

test("implied rate calculation and grouping", () => {
  const exact = calculateRate("5000000", "1000000000000000"); // 5 NOID / 0.001 ETH
  assert.equal(exact.noidInEth, "0.0002");
  assert.equal(exact.ethInNoid, "5000");
  assert.equal(exact.rounded, false);
  assert.equal(exact.noidInEthLabel, "1 NOID = 0.0002 ETH");
  assert.equal(exact.ethInNoidLabel, "1 ETH = 5,000 NOID");

  const repeating = calculateRate("3000000", "1000000000000000"); // 3 NOID / 0.001 ETH
  assert.equal(repeating.rounded, true);
  assert.equal(repeating.noidInEth, "0.000333333");
  assert.equal(formatGroupedDecimal("2500.25"), "2,500.25");
});

test("PROTOCOL_CONSTANTS and Sepolia-only DEMO_OFFERS satisfy all security & accuracy invariants", () => {
  assert.equal(PROTOCOL_CONSTANTS.version, "0.2.1");
  assert.equal(PROTOCOL_CONSTANTS.releaseStatus, "released");
  assert.equal(PROTOCOL_CONSTANTS.releaseKey.publicKeyB64, "Thg9nhwwvqoKG4yOqiZM/PBeqT5LcrFFa7cKAHuqYxk=");
  assert.equal(PROTOCOL_CONSTANTS.mainnet.contract, "0x4e364cC86EdBF307CC6F336F3a72e1a24d284D70");
  assert.equal(
    PROTOCOL_CONSTANTS.mainnet.codeHash,
    "0xf510d2a368c730339fa7cf5e023bcf2429d5732793f043e03025780bb7043ff3",
  );
  assert.equal(PROTOCOL_CONSTANTS.mainnet.maxNoid, "20000");
  assert.equal(PROTOCOL_CONSTANTS.mainnet.maxEth, "1");
  assert.equal(PROTOCOL_CONSTANTS.sepolia.maxNoid, "20");
  assert.equal(PROTOCOL_CONSTANTS.sepolia.maxEth, "0.01");
  assert.equal(PROTOCOL_CONSTANTS.parano1d.finalityBlocks, 18);
  assert.equal(PROTOCOL_CONSTANTS.inviteFormat.uriScheme, URI_SCHEME);
  assert.equal(PROTOCOL_CONSTANTS.inviteFormat.uriPrefix, URI_PREFIX);
  assert.equal(PROTOCOL_CONSTANTS.minerConcentration.recentProducerPct, "about 82%");
  assert.equal(PROTOCOL_CONSTANTS.minerConcentration.recentProducerDateUtc, "2026-11-27");
  assert.equal(PROTOCOL_CONSTANTS.minerConcentration.warnPct, 35);
  assert.equal(PROTOCOL_CONSTANTS.minerConcentration.loudWarnPct, 50);
  assert.equal(PROTOCOL_CONSTANTS.minerConcentration.refusesOnHighShare, false);
  assert.equal(PROTOCOL_CONSTANTS.minerConcentration.toolRefusalPct, undefined);
  assert.equal(PROTOCOL_CONSTANTS.minerConcentration.bobApprovalCeilingPct, undefined);
  assert.equal(
    PROTOCOL_CONSTANTS.minerConcentration.boardWarning,
    "A listing is not a check. The program checks the terms; the miner limit still applies to the ETH side.",
  );

  // Zero stale version or third-party RPC host strings
  const serializedConstants = JSON.stringify(PROTOCOL_CONSTANTS).toLowerCase();
  assert.equal(serializedConstants.includes("0.1.8"), false);
  assert.equal(serializedConstants.includes("publicnode"), false);
  assert.equal(serializedConstants.includes("mevblocker"), false);

  assert.equal(PROTOCOL_CONSTANTS.erc20.codeHash, ERC20_HTLC_CODE_HASH);
  assert.equal(
    PROTOCOL_CONSTANTS.erc20.mainnet.contract,
    "0x921f6A054D99cAf681D74Ca1508476B914F98507",
  );
  assert.equal(PROTOCOL_CONSTANTS.erc20.mainnet.deployedDateUtc, "2026-12-01");
  assert.equal(PROTOCOL_CONSTANTS.erc20.mainnet.deployedBlock, 26537894);
  assert.equal(PROTOCOL_CONSTANTS.erc20.mainnet.maxUsdt, "2500");
  assert.equal(PROTOCOL_CONSTANTS.erc20.mainnet.maxUsdc, "2500");
  assert.equal(PROTOCOL_CONSTANTS.erc20.sepolia.maxUsdt, "25");
  assert.equal(PROTOCOL_CONSTANTS.erc20.sepolia.maxUsdc, "25");

  // DEMO_OFFERS: Sepolia-only (zero mainnet codes anywhere), every code decodes & matches pinned contract
  assert.ok(DEMO_OFFERS.length >= 5);
  const demoAssets = new Set();
  for (const offer of DEMO_OFFERS) {
    assert.equal(offer.demo, true);
    assert.ok(offer.postedAtUtc.endsWith("Z"), `${offer.id} timestamp must be UTC`);
    assert.equal(offer.uri, undefined, `${offer.id} must not store pre-built URI metadata`);

    const decoded = decodeInvite(offer.code);
    assert.equal(decoded.ok, true, `${offer.id} code failed decode: ${decoded.error}`);
    assert.equal(decoded.fields.network, "sepolia", `${offer.id} must be Sepolia-only`);
    assert.equal(decoded.fields.profile, "sepolia");
    assert.equal(decoded.canonicalCode, offer.code);
    assert.equal(decoded.contractPinned, true);
    assert.equal(decoded.checks.checksumValid, true);
    assert.equal(decoded.checks.withinCaps, true);
    demoAssets.add(decoded.fields.asset);

    if (decoded.fields.asset === "ETH") {
      assert.deepEqual(Object.keys(decoded.raw), [...KEYS]);
      const built = buildInvitationJson({
        network: decoded.fields.network,
        noidAmount: decoded.fields.noid_amount,
        ethAmount: decoded.fields.eth_amount,
        bobNoid: decoded.fields.bob_noid,
        bobEth: decoded.fields.bob_eth,
      });
      assert.equal(built.ok, true);
      assert.equal(Object.keys(built.payload).length, 9);
    } else {
      assert.deepEqual(Object.keys(decoded.raw), [...KEYS_V2]);
      assert.equal("eth_wei" in decoded.raw, false);
      const built = buildInvitationJson({
        network: decoded.fields.network,
        asset: decoded.fields.asset,
        noidAmount: decoded.fields.noid_amount,
        tokenAmount: decoded.fields.quote_amount,
        bobNoid: decoded.fields.bob_noid,
        bobEth: decoded.fields.bob_eth,
      });
      assert.equal(built.ok, true);
      assert.equal(Object.keys(built.payload).length, 11);
      assert.equal("eth_wei" in built.payload, false);
    }
  }
  assert.equal(demoAssets.has("ETH"), true);
  assert.equal(demoAssets.has("USDT"), true);
  assert.equal(demoAssets.has("USDC"), true);
});

test("F-32: parseInvitationJson and buildInvitationJson reject zero bob_eth and bob_eth === contract", () => {
  const zeroAddr = "0x0000000000000000000000000000000000000000";
  const pinnedMainnet = NETWORK_SPECS.mainnet.pinnedContract;

  for (const badBobEth of [zeroAddr, pinnedMainnet, pinnedMainnet.toLowerCase()]) {
    const built = buildInvitationJson({
      network: "mainnet",
      noidAmount: "100",
      ethAmount: "0.02",
      bobNoid: SAMPLE_NOID,
      bobEth: badBobEth,
    });
    assert.equal(built.ok, false, `buildInvitationJson must reject bobEth=${badBobEth}`);
    assert.equal(built.field, "bobEth");

    const enc = encodeInvite({
      network: "mainnet",
      noidAmount: "100",
      ethAmount: "0.02",
      bobNoid: SAMPLE_NOID,
      bobEth: badBobEth,
    });
    assert.equal(enc.ok, false, `encodeInvite must reject bobEth=${badBobEth}`);

    const rawJson = JSON.stringify({
      kind: KIND,
      v: 1,
      network: "mainnet",
      contract: pinnedMainnet,
      contract_version: 1,
      noid_micronoid: "100000000",
      eth_wei: "20000000000000000",
      bob_noid: SAMPLE_NOID,
      bob_eth: badBobEth,
    });
    const parsed = parseInvitationJson(rawJson);
    assert.equal(parsed.ok, false, `parseInvitationJson must reject bob_eth=${badBobEth}`);
    assert.equal(parsed.code, "VALUE");
    assert.equal(parsed.field, "bob_eth");

    const decoded = decodeInvite(rawJson);
    assert.equal(decoded.ok, false, `decodeInvite must reject bob_eth=${badBobEth}`);
  }
});

test("v: 2 ERC-20 (USDT + USDC) round-trip, canonicalCode invariance, normalized fields, and 6-decimal rates", () => {
  assert.equal(
    ERC20_HTLC_CODE_HASH,
    "0xb9237752a1eaca85e0d07a24d9861a63522b74aceb0211268123de1f840dd624",
  );
  assert.deepEqual(KEYS_V2, [
    "kind",
    "v",
    "network",
    "asset",
    "token",
    "contract",
    "contract_version",
    "noid_micronoid",
    "token_amount",
    "bob_noid",
    "bob_eth",
  ]);
  assert.equal(ASSET_SPECS.mainnet.USDT.token, "0xdAC17F958D2ee523a2206206994597C13D831ec7");
  assert.equal(ASSET_SPECS.mainnet.USDC.token, "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48");
  assert.equal(ASSET_SPECS.sepolia.USDT.token, "0x1adE36a1905c705CE492c4889c0509D4F2e64467");
  assert.equal(ASSET_SPECS.sepolia.USDC.token, "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");
  assert.equal(ASSET_SPECS.mainnet.USDT.pinnedContract, "0x921f6A054D99cAf681D74Ca1508476B914F98507");
  assert.equal(ASSET_SPECS.mainnet.USDC.pinnedContract, "0x921f6A054D99cAf681D74Ca1508476B914F98507");
  assert.equal(ASSET_SPECS.sepolia.USDT.pinnedContract, "0xDD5e29c87DA2465e0Ecf7cc7805a6fBFBf608B33");
  assert.equal(ASSET_SPECS.sepolia.USDC.pinnedContract, "0xDD5e29c87DA2465e0Ecf7cc7805a6fBFBf608B33");
  assert.equal(ASSET_SPECS.mainnet.USDT.maxBaseUnits, 2_500_000_000n);
  assert.equal(ASSET_SPECS.sepolia.USDT.maxBaseUnits, 25_000_000n);

  // Verify every allowlisted token and pinned Mainnet + Sepolia ERC-20 HTLC passes EIP-55 checksum exactly
  for (const addr of [
    ASSET_SPECS.mainnet.USDT.token,
    ASSET_SPECS.mainnet.USDC.token,
    ASSET_SPECS.mainnet.USDT.pinnedContract,
    ASSET_SPECS.sepolia.USDT.token,
    ASSET_SPECS.sepolia.USDC.token,
    ASSET_SPECS.sepolia.USDT.pinnedContract,
  ]) {
    assert.equal(toChecksumAddress(addr.toLowerCase()), addr);
    assert.equal(ethAddressProblem(addr), null);
  }

  // Round-trip Mainnet USDT & USDC (pinned HTLCPoseidonERC20 0x921f6A05..., cap boundaries 20,000 NOID / 2,500 USDT|USDC)
  const mainUsdtEnc = encodeInvite({
    network: "mainnet",
    asset: "USDT",
    noidAmount: "20000",
    tokenAmount: "2500",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(mainUsdtEnc.ok, true);
  assert.equal(mainUsdtEnc.contractPinned, true);
  assert.deepEqual(Object.keys(mainUsdtEnc.raw), [...KEYS_V2]);
  assert.equal("eth_wei" in mainUsdtEnc.raw, false);
  assert.equal(mainUsdtEnc.raw.contract, "0x921f6A054D99cAf681D74Ca1508476B914F98507");
  assert.equal(mainUsdtEnc.raw.token, ASSET_SPECS.mainnet.USDT.token);
  assert.equal(mainUsdtEnc.raw.token_amount, "2500000000");

  const mainUsdtDec = decodeInvite(mainUsdtEnc.code);
  assert.equal(mainUsdtDec.ok, true);
  assert.equal(mainUsdtDec.contractPinned, true);
  assert.equal(mainUsdtDec.fields.network, "mainnet");
  assert.equal(mainUsdtDec.fields.asset, "USDT");
  assert.equal(mainUsdtDec.fields.contract, "0x921f6A054D99cAf681D74Ca1508476B914F98507");
  assert.equal(mainUsdtDec.fields.quote_amount, "2500");
  assert.equal(mainUsdtDec.fields.issuer, "Tether");
  assert.equal(requirePinnedContract(mainUsdtDec).ok, true);
  const mainUsdtUri = buildInviteUri(mainUsdtEnc.code);
  assert.equal(mainUsdtUri.ok, true);
  assert.equal(parseInviteUri(mainUsdtUri.uri).canonicalCode, mainUsdtEnc.canonicalCode);

  const mainUsdcEnc = encodeInvite({
    network: "mainnet",
    asset: "USDC",
    noidAmount: "100",
    tokenAmount: "64.5",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(mainUsdcEnc.ok, true);
  assert.equal(mainUsdcEnc.contractPinned, true);
  assert.equal(mainUsdcEnc.raw.contract, "0x921f6A054D99cAf681D74Ca1508476B914F98507");
  assert.equal(mainUsdcEnc.raw.token, ASSET_SPECS.mainnet.USDC.token);
  const mainUsdcDec = decodeInvite(mainUsdcEnc.code);
  assert.equal(mainUsdcDec.ok, true);
  assert.equal(mainUsdcDec.contractPinned, true);
  assert.equal(mainUsdcDec.fields.asset, "USDC");
  assert.equal(mainUsdcDec.fields.issuer, "Circle");
  assert.equal(mainUsdcDec.fields.quote_amount, "64.5");
  assert.equal(requirePinnedContract(mainUsdcDec).ok, true);

  // Round-trip Sepolia USDT (decimal tokenAmount, exact 6-decimal precision)
  const usdtEnc = encodeInvite({
    network: "sepolia",
    asset: "USDT",
    noidAmount: "10",
    tokenAmount: "6.4",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(usdtEnc.ok, true);
  assert.ok(usdtEnc.code.startsWith(CODE_PREFIX));
  assert.equal(usdtEnc.contractPinned, true);
  assert.deepEqual(Object.keys(usdtEnc.raw), [...KEYS_V2]);
  assert.equal("eth_wei" in usdtEnc.raw, false);

  const usdtDec = decodeInvite(usdtEnc.code);
  assert.equal(usdtDec.ok, true);
  assert.equal(usdtDec.raw.v, 2);
  assert.equal(usdtDec.raw.asset, "USDT");
  assert.equal(usdtDec.raw.token, ASSET_SPECS.sepolia.USDT.token);
  assert.equal(usdtDec.raw.contract, ASSET_SPECS.sepolia.USDT.pinnedContract);
  assert.equal(usdtDec.raw.token_amount, "6400000");
  assert.equal(usdtDec.fields.invite_version, 2);
  assert.equal(usdtDec.fields.asset, "USDT");
  assert.equal(usdtDec.fields.token, ASSET_SPECS.sepolia.USDT.token);
  assert.equal(usdtDec.fields.issuer, "Tether");
  assert.equal(usdtDec.fields.quote_amount, "6.4");
  assert.equal(usdtDec.fields.quote_base_units, "6400000");
  assert.equal(usdtDec.fields.quote_decimals, 6);
  assert.equal(usdtDec.fields.eth_wei, undefined);
  assert.equal(usdtDec.checks.tokenAllowlisted, true);
  assert.equal(usdtDec.rate.noidInQuote, "0.64");
  assert.equal(usdtDec.rate.quoteInNoid, "1.5625");
  assert.equal(usdtDec.rate.rounded, false);
  assert.equal(usdtDec.rate.noidInQuoteLabel, "1 NOID = 0.64 USDT");
  assert.equal(usdtDec.rate.quoteInNoidLabel, "1 USDT = 1.5625 NOID");
  assert.equal(requirePinnedContract(usdtDec).ok, true);

  // Round-trip Sepolia USDC (integer base units, cap boundary 25 USDC, contractVersion 2)
  const usdcEnc = encodeInvite({
    network: "sepolia",
    asset: "USDC",
    contractVersion: 2,
    noidAmount: "20",
    token_amount: "25000000",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(usdcEnc.ok, true);
  const usdcDec = decodeInvite(usdcEnc.code);
  assert.equal(usdcDec.ok, true);
  assert.equal(usdcDec.fields.asset, "USDC");
  assert.equal(usdcDec.fields.issuer, "Circle");
  assert.equal(usdcDec.fields.token, ASSET_SPECS.sepolia.USDC.token);
  assert.equal(usdcDec.fields.quote_amount, "25");
  assert.equal(usdcDec.fields.contract_version, "2");
  assert.equal(usdcDec.contractPinned, true);
  const usdcUri = buildInviteUri(usdcEnc.code);
  assert.equal(usdcUri.ok, true);
  assert.equal(parseInviteUri(usdcUri.uri).canonicalCode, usdcEnc.canonicalCode);

  // v: 1 native ETH remains untouched and also populates normalized fields
  const ethEnc = encodeInvite({
    network: "mainnet",
    noidAmount: "100",
    ethAmount: "0.02",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(ethEnc.ok, true);
  assert.deepEqual(Object.keys(ethEnc.raw), [...KEYS]);
  assert.equal(ethEnc.fields.asset, "ETH");
  assert.equal(ethEnc.fields.token, null);
  assert.equal(ethEnc.fields.quote_amount, "0.02");
  assert.equal(ethEnc.fields.quote_base_units, "20000000000000000");
  assert.equal(ethEnc.fields.quote_decimals, 18);
  assert.equal(ethEnc.fields.eth_amount, "0.02");
  assert.equal(ethEnc.fields.eth_wei, "20000000000000000");

  // Canonical code invariance for reordered v: 2 JSON
  const reorderedV2 = `{
    "bob_eth": "${SAMPLE_ETH}",
    "bob_noid": "${SAMPLE_NOID}",
    "token_amount": "6400000",
    "noid_micronoid": "10000000",
    "contract_version": 1,
    "contract": "${ASSET_SPECS.sepolia.USDT.pinnedContract}",
    "token": "${ASSET_SPECS.sepolia.USDT.token}",
    "asset": "USDT",
    "network": "sepolia",
    "v": 2,
    "kind": "${KIND}"
  }`;
  const decReordered = decodeInvite(makeRawCode(reorderedV2));
  assert.equal(decReordered.ok, true);
  assert.equal(decReordered.canonicalCode, usdtEnc.canonicalCode);

  // 6-decimal repeating rate
  const rep = calculateRate("3000000", "1000000", 6, "USDC");
  assert.equal(rep.rounded, true);
  assert.equal(rep.noidInQuoteLabel, "1 NOID = about 0.333333 USDC");
  assert.equal(rep.quoteInNoidLabel, "1 USDC = about 3 NOID");
});

test("v: 2 fail-closed rejections: unknown keys, eth_wei, non-allowlisted/wrong-network token, over-cap, collisions, and unpinned mainnet/wrong contracts", () => {
  const sepUsdtBase = {
    kind: KIND,
    v: 2,
    network: "sepolia",
    asset: "USDT",
    token: ASSET_SPECS.sepolia.USDT.token,
    contract: ASSET_SPECS.sepolia.USDT.pinnedContract,
    contract_version: 1,
    noid_micronoid: "10000000",
    token_amount: "6400000",
    bob_noid: SAMPLE_NOID,
    bob_eth: SAMPLE_ETH,
  };

  // 1. Unknown key rejected
  const rExtra = decodeInvite(makeRawCode(JSON.stringify({ ...sepUsdtBase, secret: "nope" })));
  assert.equal(rExtra.ok, false);
  assert.equal(rExtra.code, "UNEXPECTED_FIELD");

  // 2. eth_wei in v: 2 rejected (even if token_amount is also present or replaced)
  const rEthWeiAdded = decodeInvite(makeRawCode(JSON.stringify({ ...sepUsdtBase, eth_wei: "1000000000000000" })));
  assert.equal(rEthWeiAdded.ok, false);
  assert.equal(rEthWeiAdded.code, "UNEXPECTED_FIELD");
  assert.equal(rEthWeiAdded.field, "eth_wei");

  const withoutTokenAmt = { ...sepUsdtBase };
  delete withoutTokenAmt.token_amount;
  const rEthWeiSwap = decodeInvite(makeRawCode(JSON.stringify({ ...withoutTokenAmt, eth_wei: "1000000000000000" })));
  assert.equal(rEthWeiSwap.ok, false);
  assert.equal(rEthWeiSwap.code, "UNEXPECTED_FIELD");
  assert.equal(rEthWeiSwap.field, "eth_wei");

  // 3. v: 1 rejects ERC-20 keys
  const rV1Asset = decodeInvite(
    makeRawCode(
      JSON.stringify({
        kind: KIND,
        v: 1,
        network: "sepolia",
        asset: "USDT",
        contract: NETWORK_SPECS.sepolia.pinnedContract,
        contract_version: 1,
        noid_micronoid: "5000000",
        eth_wei: "1000000000000000",
        bob_noid: SAMPLE_NOID,
        bob_eth: SAMPLE_ETH,
      }),
    ),
  );
  assert.equal(rV1Asset.ok, false);
  assert.equal(rV1Asset.code, "UNEXPECTED_FIELD");

  // 4. Non-canonical / unsupported assets & wrong wire network string
  for (const badAsset of ["usdt", "usdc", "ETH", "DAI"]) {
    const r = decodeInvite(makeRawCode(JSON.stringify({ ...sepUsdtBase, asset: badAsset })));
    assert.equal(r.ok, false, `expected reject for asset=${badAsset}`);
    assert.equal(r.code, "ASSET");
  }
  const rWrongNet = decodeInvite(makeRawCode(JSON.stringify({ ...sepUsdtBase, network: "ethereum-mainnet" })));
  assert.equal(rWrongNet.ok, false);
  assert.equal(rWrongNet.code, "NETWORK");

  // 5. Non-allowlisted token, wrong-network token, wrong-asset token, lowercase non-EIP-55 token
  for (const badToken of [
    toChecksumAddress("0x3333444455556666777788889999aaaabbbbcccc"), // non-allowlisted
    ASSET_SPECS.mainnet.USDT.token, // wrong network (mainnet USDT on Sepolia)
    ASSET_SPECS.sepolia.USDC.token, // wrong asset (USDC address with asset="USDT")
    ASSET_SPECS.sepolia.USDT.token.toLowerCase(), // not EIP-55 checksummed
  ]) {
    const r = decodeInvite(makeRawCode(JSON.stringify({ ...sepUsdtBase, token: badToken })));
    assert.equal(r.ok, false, `expected reject for token=${badToken}`);
  }
  const rSepTokOnMain = decodeInvite(
    makeRawCode(
      JSON.stringify({
        ...sepUsdtBase,
        network: "mainnet",
        asset: "USDC",
        token: ASSET_SPECS.sepolia.USDC.token,
        contract: UNPINNED_CONTRACT,
      }),
    ),
  );
  assert.equal(rSepTokOnMain.ok, false);
  assert.equal(rSepTokOnMain.code, "TOKEN");

  // 6. Over-cap: > 25 USDT/USDC on Sepolia and > 2500 USDT/USDC on mainnet
  const rOverSep = decodeInvite(makeRawCode(JSON.stringify({ ...sepUsdtBase, token_amount: "25000001" })));
  assert.equal(rOverSep.ok, false);
  assert.equal(rOverSep.code, "CAPS");
  assert.equal(rOverSep.field, "token_amount");

  const rOverMain = decodeInvite(
    makeRawCode(
      JSON.stringify({
        ...sepUsdtBase,
        network: "mainnet",
        asset: "USDT",
        token: ASSET_SPECS.mainnet.USDT.token,
        contract: UNPINNED_CONTRACT,
        token_amount: "2500000001",
      }),
    ),
  );
  assert.equal(rOverMain.ok, false);
  assert.equal(rOverMain.code, "CAPS");
  assert.equal(rOverMain.field, "token_amount");

  // Decimal passed in wire token_amount rejected in buildInvitationJson
  assert.equal(
    encodeInvite({
      network: "sepolia",
      asset: "USDT",
      noidAmount: "5",
      token_amount: "6.4",
      bobNoid: SAMPLE_NOID,
      bobEth: SAMPLE_ETH,
    }).ok,
    false,
  );

  // 7. Address collisions: contract === token, contract === native ETH HTLC, contract === zero, bob_eth === token, bob_eth === contract
  const rContractEqToken = decodeInvite(
    makeRawCode(JSON.stringify({ ...sepUsdtBase, contract: ASSET_SPECS.sepolia.USDT.token })),
  );
  assert.equal(rContractEqToken.ok, false);
  assert.equal(rContractEqToken.code, "VALUE");
  assert.equal(rContractEqToken.field, "contract");

  const rContractEqNative = decodeInvite(
    makeRawCode(JSON.stringify({ ...sepUsdtBase, contract: NETWORK_SPECS.sepolia.pinnedContract })),
  );
  assert.equal(rContractEqNative.ok, false);
  assert.equal(rContractEqNative.field, "contract");

  const rContractZero = decodeInvite(
    makeRawCode(JSON.stringify({ ...sepUsdtBase, contract: "0x0000000000000000000000000000000000000000" })),
  );
  assert.equal(rContractZero.ok, false);
  assert.equal(rContractZero.field, "contract");

  const rBobEqToken = decodeInvite(
    makeRawCode(JSON.stringify({ ...sepUsdtBase, bob_eth: ASSET_SPECS.sepolia.USDT.token })),
  );
  assert.equal(rBobEqToken.ok, false);
  assert.equal(rBobEqToken.code, "VALUE");
  assert.equal(rBobEqToken.field, "bob_eth");

  const rBobEqContract = decodeInvite(
    makeRawCode(JSON.stringify({ ...sepUsdtBase, bob_eth: ASSET_SPECS.sepolia.USDT.pinnedContract })),
  );
  assert.equal(rBobEqContract.ok, false);
  assert.equal(rBobEqContract.field, "bob_eth");

  // 8. Mainnet pinned ERC-20 HTLC accepts 0x921f6A05... and fails closed on every wrong/unpinned contract!
  const PINNED_MAINNET_ERC20 = "0x921f6A054D99cAf681D74Ca1508476B914F98507";
  assert.equal(getAssetSpec("mainnet", "USDT").pinnedContract, PINNED_MAINNET_ERC20);
  assert.equal(getAssetSpec("mainnet", "USDC").pinnedContract, PINNED_MAINNET_ERC20);
  assert.equal(isPinnedContract("mainnet", PINNED_MAINNET_ERC20, "USDT"), true);
  assert.equal(isPinnedContract("mainnet", PINNED_MAINNET_ERC20, "USDC"), true);
  assert.equal(isPinnedContract("mainnet", PINNED_MAINNET_ERC20, "ETH"), false);
  assert.equal(isPinnedContract("mainnet", UNPINNED_CONTRACT, "USDT"), false);
  assert.equal(isPinnedContract("mainnet", UNPINNED_CONTRACT, "USDC"), false);
  assert.equal(isPinnedContract("mainnet", NETWORK_SPECS.mainnet.pinnedContract, "USDT"), false);
  assert.equal(isPinnedContract("mainnet", NETWORK_SPECS.mainnet.pinnedContract, "USDC"), false);
  assert.equal(isPinnedContract("mainnet", ASSET_SPECS.sepolia.USDT.pinnedContract, "USDT"), false);
  assert.equal(isPinnedContract("sepolia", PINNED_MAINNET_ERC20, "USDT"), false);
  assert.equal(isPinnedContract("sepolia", NETWORK_SPECS.sepolia.pinnedContract, "USDT"), false);
  assert.equal(isPinnedContract("sepolia", ASSET_SPECS.sepolia.USDT.pinnedContract, "ETH"), false);

  // Mainnet v: 2 with native ETH HTLC (0x4e364c...) fails directly in decodeInvite
  const rMainContractEqNative = decodeInvite(
    makeRawCode(
      JSON.stringify({
        ...sepUsdtBase,
        network: "mainnet",
        asset: "USDT",
        token: ASSET_SPECS.mainnet.USDT.token,
        contract: NETWORK_SPECS.mainnet.pinnedContract,
      }),
    ),
  );
  assert.equal(rMainContractEqNative.ok, false);
  assert.equal(rMainContractEqNative.field, "contract");

  // Mainnet v: 2 with eth_wei fails closed
  const rMainEthWei = decodeInvite(
    makeRawCode(
      JSON.stringify({
        ...sepUsdtBase,
        network: "mainnet",
        asset: "USDT",
        token: ASSET_SPECS.mainnet.USDT.token,
        contract: PINNED_MAINNET_ERC20,
        eth_wei: "1000000000000000",
      }),
    ),
  );
  assert.equal(rMainEthWei.ok, false);
  assert.equal(rMainEthWei.code, "UNEXPECTED_FIELD");
  assert.equal(rMainEthWei.field, "eth_wei");

  // Mainnet v: 2 with > 2,500 USDC fails closed
  const rOverMainUsdc = decodeInvite(
    makeRawCode(
      JSON.stringify({
        ...sepUsdtBase,
        network: "mainnet",
        asset: "USDC",
        token: ASSET_SPECS.mainnet.USDC.token,
        contract: PINNED_MAINNET_ERC20,
        token_amount: "2500000001",
      }),
    ),
  );
  assert.equal(rOverMainUsdc.ok, false);
  assert.equal(rOverMainUsdc.code, "CAPS");
  assert.equal(rOverMainUsdc.field, "token_amount");

  // Structurally valid mainnet USDT/USDC v: 2 with wrong/unpinned contracts (random or Sepolia ERC-20 HTLC)
  // decode with contractPinned=false and fail requirePinnedContract and buildInviteUri closed
  for (const wrongMainContract of [UNPINNED_CONTRACT, ASSET_SPECS.sepolia.USDT.pinnedContract]) {
    const mainUsdtUnpinnedCode = makeRawCode(
      JSON.stringify({
        ...sepUsdtBase,
        network: "mainnet",
        asset: "USDT",
        token: ASSET_SPECS.mainnet.USDT.token,
        contract: wrongMainContract,
        noid_micronoid: "20000000000", // 20,000 NOID cap
        token_amount: "2500000000", // 2,500 USDT cap
      }),
    );
    const decMainUsdt = decodeInvite(mainUsdtUnpinnedCode);
    assert.equal(decMainUsdt.ok, true);
    assert.equal(decMainUsdt.contractPinned, false);
    assert.equal(decMainUsdt.uri, null);
    assert.equal(decMainUsdt.checks.matchesPinnedContract, false);
    assert.equal(decMainUsdt.fields.quote_amount, "2500");

    const pinMainUsdt = requirePinnedContract(decMainUsdt);
    assert.equal(pinMainUsdt.ok, false);
    assert.equal(pinMainUsdt.code, "UNPINNED_CONTRACT");
    assert.match(pinMainUsdt.error, /does not match the pinned contract for Ethereum Mainnet/i);

    const uriMainUsdt = buildInviteUri(mainUsdtUnpinnedCode);
    assert.equal(uriMainUsdt.ok, false);
    assert.equal(uriMainUsdt.code, "UNPINNED_CONTRACT");
  }

  // Mainnet v: 2 rejects contract_version: 2
  const rMainV2Ver = decodeInvite(
    makeRawCode(
      JSON.stringify({
        ...sepUsdtBase,
        network: "mainnet",
        asset: "USDC",
        token: ASSET_SPECS.mainnet.USDC.token,
        contract: PINNED_MAINNET_ERC20,
        contract_version: 2,
      }),
    ),
  );
  assert.equal(rMainV2Ver.ok, false);
  assert.equal(rMainV2Ver.code, "VERSION");
});

test("Mainnet ERC-20 buildInvitationJson and encodeInvite pin 0x921f6A05... and refuse wrong/unpinned contracts", () => {
  const PINNED_MAINNET_ERC20 = "0x921f6A054D99cAf681D74Ca1508476B914F98507";
  const customContract = "0x1111111111111111111111111111111111111111";

  for (const [network, asset] of [
    ["mainnet", "USDT"],
    ["mainnet", "USDC"],
    ["production", "USDT"],
    ["production", "USDC"],
  ]) {
    // Default contract resolves to pinned Mainnet HTLCPoseidonERC20
    const defaultOffer = {
      network,
      asset,
      noidAmount: "100",
      tokenAmount: "64",
      bobNoid: SAMPLE_NOID,
      bobEth: SAMPLE_ETH,
    };
    const built = buildInvitationJson(defaultOffer);
    assert.equal(built.ok, true, `buildInvitationJson must succeed for ${network} ${asset}`);
    assert.equal(built.payload.v, 2);
    assert.equal(built.payload.network, "mainnet");
    assert.equal(built.payload.contract, PINNED_MAINNET_ERC20);
    assert.equal("eth_wei" in built.payload, false);

    const enc = encodeInvite(defaultOffer);
    assert.equal(enc.ok, true, `encodeInvite must succeed for ${network} ${asset}`);
    assert.equal(enc.contractPinned, true);
    assert.equal(enc.raw.contract, PINNED_MAINNET_ERC20);
    assert.equal(requirePinnedContract(enc).ok, true);

    // Unpinned custom contract or Sepolia ERC-20 contract fails requirePinnedContract & buildInviteUri closed
    for (const unpinned of [customContract, ASSET_SPECS.sepolia.USDT.pinnedContract]) {
      const encCustom = encodeInvite({ ...defaultOffer, contract: unpinned });
      assert.equal(encCustom.ok, true);
      assert.equal(encCustom.contractPinned, false);
      assert.equal(encCustom.uri, null);
      assert.equal(requirePinnedContract(encCustom).ok, false);
      assert.equal(requirePinnedContract(encCustom).code, "UNPINNED_CONTRACT");
      assert.equal(buildInviteUri(encCustom.code).ok, false);
      assert.equal(buildInviteUri(encCustom.code).code, "UNPINNED_CONTRACT");
    }

    // Native ETH HTLC contract is rejected immediately at build/encode time for ERC-20
    const encNative = encodeInvite({
      ...defaultOffer,
      contract: NETWORK_SPECS.mainnet.pinnedContract,
    });
    assert.equal(encNative.ok, false);
    assert.equal(encNative.field, "contract");
  }

  // Sepolia USDT/USDC (pinned ERC-20 HTLC) and mainnet native ETH v: 1 remain unaffected
  for (const asset of ["USDT", "USDC"]) {
    const sep = encodeInvite({
      network: "sepolia",
      asset,
      noidAmount: "10",
      tokenAmount: "5",
      bobNoid: SAMPLE_NOID,
      bobEth: SAMPLE_ETH,
    });
    assert.equal(sep.ok, true, `Sepolia ${asset} encodeInvite must succeed`);
    assert.equal(sep.contractPinned, true);
    assert.equal(sep.raw.v, 2);
  }

  const mainEth = encodeInvite({
    network: "mainnet",
    noidAmount: "100",
    ethAmount: "0.02",
    bobNoid: SAMPLE_NOID,
    bobEth: SAMPLE_ETH,
  });
  assert.equal(mainEth.ok, true);
  assert.equal(mainEth.contractPinned, true);
  assert.equal(mainEth.raw.v, 1);
});
