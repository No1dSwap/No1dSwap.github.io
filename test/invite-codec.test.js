import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  ASSET_SPECS,
  CHECKSUM_BYTES,
  CODE_PREFIX,
  ERC20_HTLC_CODE_HASH,
  ERC20_V2_HTLC_CODE_HASH,
  ETH_HTLC_CODE_HASH,
  EVM_MAINNET_NETWORKS,
  KEYS,
  KEYS_V2,
  KIND,
  MAX_BYTES,
  MAX_CODE_CHARS,
  MULTI_EVM_ERC20_PIN,
  MULTI_EVM_NATIVE_PIN,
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
  isEvmMainnetNetwork,
  isPinnedContract,
  keccak256,
  nativeAssetForNetwork,
  noidAddressProblem,
  parseCode,
  parseInvitationJson,
  parseInviteUri,
  quoteDecimalsFor,
  requirePinnedContract,
  sanitizeDisplayText,
  sha256,
  toChecksumAddress,
  toDecimal,
} from "../js/invite-codec.js";

import * as protocolConstantsModule from "../js/protocol-constants.js";

const { PROTOCOL_CONSTANTS } = protocolConstantsModule;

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

test("PROTOCOL_CONSTANTS satisfy all security & accuracy invariants and the site ships no sample offers", () => {
  assert.equal(PROTOCOL_CONSTANTS.version, "0.6.0");
  assert.equal(PROTOCOL_CONSTANTS.releaseStatus, "released");
  assert.equal(PROTOCOL_CONSTANTS.installers.macosArm64, "No1d-Swap-0.6.0-mac-arm64.dmg");
  assert.equal(PROTOCOL_CONSTANTS.installers.windows, "No1d-Swap-0.6.0-win-x64.exe");
  assert.equal(PROTOCOL_CONSTANTS.releaseKey.publicKeyB64, "Thg9nhwwvqoKG4yOqiZM/PBeqT5LcrFFa7cKAHuqYxk=");
  assert.equal(PROTOCOL_CONSTANTS.mainnet.contract, "0x4e364cC86EdBF307CC6F336F3a72e1a24d284D70");
  assert.equal(
    PROTOCOL_CONSTANTS.mainnet.codeHash,
    "0xf510d2a368c730339fa7cf5e023bcf2429d5732793f043e03025780bb7043ff3",
  );
  assert.equal(PROTOCOL_CONSTANTS.mainnet.maxNoid, "20000");
  assert.equal(PROTOCOL_CONSTANTS.mainnet.maxEth, "1");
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
    "A listing is not a check. The program checks the terms; the miner limit still applies to whoever sells the other coin (ETH, POL, BNB, USDT, USDC, SOL or BTC).",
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

  // v0.6.0 8-mainnet specs (6 EVM + Solana + Bitcoin)
  assert.equal(PROTOCOL_CONSTANTS.erc20V2.codeHash, ERC20_V2_HTLC_CODE_HASH);
  assert.equal(PROTOCOL_CONSTANTS.erc20V2.contract, MULTI_EVM_ERC20_PIN);
  assert.equal(PROTOCOL_CONSTANTS.erc20V2.nativeContract, MULTI_EVM_NATIVE_PIN);
  assert.equal(PROTOCOL_CONSTANTS.erc20V2.nativeCodeHash, ETH_HTLC_CODE_HASH);
  assert.deepEqual(Object.keys(PROTOCOL_CONSTANTS.networks), [
    "eth",
    "base",
    "optimism",
    "arbitrum",
    "polygon",
    "bsc",
    "sol",
    "btc",
  ]);
  assert.equal(PROTOCOL_CONSTANTS.networks.btc.nativeAsset, "BTC");
  assert.equal(PROTOCOL_CONSTANTS.networks.btc.nativeDecimals, 8);
  assert.equal(PROTOCOL_CONSTANTS.networks.btc.maxNoid, "500");
  assert.equal(PROTOCOL_CONSTANTS.networks.btc.maxNative, "0.25");
  assert.equal(PROTOCOL_CONSTANTS.networks.btc.minLockSats, "10000");
  assert.equal(PROTOCOL_CONSTANTS.networks.btc.maxLockSats, "25000000");
  assert.equal(PROTOCOL_CONSTANTS.networks.btc.bech32Prefix, "bc1q");
  assert.equal(
    PROTOCOL_CONSTANTS.networks.btc.genesisHash,
    "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f",
  );
  assert.equal(PROTOCOL_CONSTANTS.networks.btc.scriptType, "P2WSH SegWit v0");
  assert.equal(PROTOCOL_CONSTANTS.networks.btc.explorerUrl, "https://mempool.space");
  assert.equal(PROTOCOL_CONSTANTS.networks.base.tokens.USDT, undefined);
  assert.equal(PROTOCOL_CONSTANTS.networks.bsc.tokens.USDT.decimals, 18);
  assert.equal(PROTOCOL_CONSTANTS.networks.bsc.tokens.USDC.decimals, 18);
  assert.match(PROTOCOL_CONSTANTS.networks.bsc.warning, /Binance-Peg/);

  // no test-network facts are published on the site
  assert.equal(PROTOCOL_CONSTANTS.sepolia, undefined);
  assert.equal(PROTOCOL_CONSTANTS.erc20.sepolia, undefined);
  assert.doesNotMatch(serializedConstants, /sepolia|amoy|testnet|devnet|rehearsal/);

  // The site ships no built-in sample offers at all: nothing on the board can be a made-up listing.
  assert.equal(protocolConstantsModule.DEMO_OFFERS, undefined);
  assert.deepEqual(Object.keys(protocolConstantsModule).sort(), ["PROTOCOL_CONSTANTS"]);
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

// ---------------------------------------------------------------------------
// Solana (v: 3) and Bitcoin (v: 4) test-network invitations
// ---------------------------------------------------------------------------

import {
  BOARD_NETWORKS_BY_CHAIN,
  BTC_MAINNET_ENABLED,
  SOL_MAINNET_PINNED_PROGRAM,
  SOL_RESERVED_PUBKEYS,
  chainOfFields,
  chainOfferProblem,
  decodeBtcBech32Address,
  decodePubkey,
  encodeBase58,
  encodeChainInvite,
  encodePubkey,
  formatChainUnits,
  formatLamportsToSol,
  formatSatsToBtc,
  impliedNoidPerUnit,
  isBoardEligible,
  isOnEd25519Curve,
  isReservedSolanaPubkey,
  quotePartyAddress,
  quotePartyKey,
  validateBtcAddress,
  validateCompressedPubkey,
} from "../js/invite-codec.js";
import { CHAIN_EXTRAS, CHAIN_FIXTURES } from "./chain-fixtures.mjs";

const CHAIN_SHA = (bytes) => Buffer.from(sha256(bytes).subarray(0, 4));
function chainEnvelope(objOrText) {
  const payload = Buffer.from(typeof objOrText === "string" ? objOrText : JSON.stringify(objOrText), "utf8");
  return `no1dinv1:${Buffer.concat([payload, CHAIN_SHA(payload)]).toString("base64url")}`;
}
const fx = (name, patch = {}) => ({ ...CHAIN_FIXTURES[name].invite, ...patch });
const SOL_SOL = "solDevnetSol";
const SOL_USDC = "solDevnetUsdc";
const BTC_SIG = "btcSignet";

test("v3/v4 golden parity: reference canonical codes decode byte-for-byte and re-encode identically", () => {
  for (const [name, { invite, code }] of Object.entries(CHAIN_FIXTURES)) {
    const decoded = decodeInvite(code);
    assert.equal(decoded.ok, true, `${name}: ${decoded.error}`);
    assert.equal(decoded.canonicalCode, code, `${name} canonical code`);
    assert.equal(decoded.source, "code");
    assert.equal(decoded.checks.checksumValid, true);
    assert.deepEqual(decoded.raw, invite);
    assert.equal(encodeChainInvite(invite).canonicalCode, code, `${name} encodeChainInvite`);
    const fromJson = decodeInvite(JSON.stringify(invite));
    assert.equal(fromJson.ok, true);
    assert.equal(fromJson.source, "json");
    assert.equal(fromJson.canonicalCode, code);
    // Test networks: never pinned, never launchable, always labelled.
    assert.equal(decoded.testnetOnly, true);
    assert.equal(decoded.contractPinned, false);
    assert.equal(decoded.uri, null);
    assert.match(decoded.fields.network_label, /test network/);
    assert.equal(Object.prototype.hasOwnProperty.call(decoded.fields, "bob_eth"), false);
    assert.equal(decoded.fields.contract, null);
  }
});

test("v3 Solana fields: chain, exact 9-decimal lamports and 6-decimal USDC, rate, and issuer", () => {
  const sol = decodeInvite(CHAIN_FIXTURES[SOL_SOL].code);
  assert.equal(chainOfFields(sol.fields), "solana");
  assert.equal(sol.fields.invite_version, 3);
  assert.equal(sol.fields.asset, "SOL");
  assert.equal(sol.fields.quote_amount, "0.001");
  assert.equal(sol.fields.quote_base_units, "1000000");
  assert.equal(sol.fields.quote_decimals, 9);
  assert.equal(sol.fields.noid_amount, "5");
  assert.equal(sol.fields.mint, null);
  assert.equal(sol.fields.issuer, null);
  assert.equal(sol.fields.implied_noid_per_unit, "5000");
  assert.equal(sol.rate.quoteInNoid, "5000");
  assert.equal(sol.fields.quote_party_label, "Bob Solana address");
  assert.equal(quotePartyAddress(sol.fields), CHAIN_FIXTURES[SOL_SOL].invite.bob_sol);

  const usdc = decodeInvite(CHAIN_FIXTURES[SOL_USDC].code);
  assert.equal(usdc.fields.asset, "USDC");
  assert.equal(usdc.fields.quote_amount, "10");
  assert.equal(usdc.fields.quote_decimals, 6);
  assert.equal(usdc.fields.noid_amount, "12.5");
  assert.equal(usdc.fields.mint, "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
  assert.equal(usdc.fields.issuer, "Circle");
  assert.equal(usdc.fields.implied_noid_per_unit, "1.25");
});

test("v4 Bitcoin fields: exact 8-decimal satoshis, rate, and compressed pubkey", () => {
  const btc = decodeInvite(CHAIN_FIXTURES[BTC_SIG].code);
  assert.equal(chainOfFields(btc.fields), "bitcoin");
  assert.equal(btc.fields.invite_version, 4);
  assert.equal(btc.fields.asset, "BTC");
  assert.equal(btc.fields.quote_amount, "0.001");
  assert.equal(btc.fields.quote_base_units, "100000");
  assert.equal(btc.fields.quote_decimals, 8);
  assert.equal(btc.fields.bech32_hrp, "tb");
  assert.equal(btc.fields.implied_noid_per_unit, "5000");
  assert.equal(quotePartyAddress(btc.fields), CHAIN_FIXTURES[BTC_SIG].invite.bob_btc_pubkey);
  assert.match(btc.fields.bob_btc_pubkey, /^0[23][0-9a-f]{64}$/);
});

test("exact BigInt formatting helpers for lamports and satoshis", () => {
  assert.equal(formatChainUnits(890_880n, 9), "0.00089088");
  assert.equal(formatLamportsToSol("890880"), "0.00089088");
  assert.equal(formatLamportsToSol(1_000_000_000n), "1");
  assert.equal(formatLamportsToSol("500000000"), "0.5");
  assert.equal(formatSatsToBtc("5000"), "0.00005");
  assert.equal(formatSatsToBtc(100_000_000n), "1");
  assert.equal(formatSatsToBtc("2000000"), "0.02");
  assert.equal(formatSatsToBtc("1"), "0.00000001");
  assert.equal(formatChainUnits(25_000_000n, 6), "25");
  assert.throws(() => formatChainUnits(-1n, 8), RangeError);
  assert.throws(() => formatChainUnits("1.5", 8), TypeError);
  assert.throws(() => formatChainUnits(1n, 19), RangeError);
  assert.equal(impliedNoidPerUnit("12500000", "10000000", 6), "1.25");
  assert.equal(impliedNoidPerUnit(5_000_000n, 100_000n, 8), "5000");
  assert.equal(impliedNoidPerUnit("0", "1", 6), null);
  assert.equal(impliedNoidPerUnit("1", "1", 99), null);
  assert.equal(impliedNoidPerUnit(10_000n, 890_880n, 9), "11.224856");
});

test("Solana mainnet enforces pinned immutable program and Bitcoin mainnet is enabled with P2WSH caps & alias rejection", () => {
  assert.equal(SOL_MAINNET_PINNED_PROGRAM, "28uXQfRZ6XRRMDbet4XCPKvikuigLwxyz4uKLNucL1TW");
  assert.equal(BTC_MAINNET_ENABLED, true);
  assert.equal(quoteDecimalsFor("btc", "BTC"), 8);
  assert.equal(quoteDecimalsFor("bitcoin", "BTC"), 8);
  assert.equal(quoteDecimalsFor("btc", "ETH"), null);

  // Solana mainnet with wrong program ID is strictly refused with PROGRAM_PIN_MISMATCH.
  const solMainWrong = fx(SOL_SOL, { network: "mainnet" });
  const solMainUsdtWrong = fx(SOL_USDC, {
    network: "mainnet",
    asset: "USDT",
    mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  });
  for (const obj of [solMainWrong, solMainUsdtWrong]) {
    for (const input of [JSON.stringify(obj), chainEnvelope(obj)]) {
      const res = decodeInvite(input);
      assert.equal(res.ok, false);
      assert.equal(res.code, "PROGRAM_PIN_MISMATCH");
      const viaInspector = inspectInput(input);
      assert.equal(viaInspector.ok, false);
      assert.equal(viaInspector.code, "PROGRAM_PIN_MISMATCH");
    }
    assert.equal(encodeChainInvite(obj).ok, false);
  }
  assert.equal(decodeInvite(JSON.stringify({ ...solMainWrong, pinned: true })).ok, false);

  // Solana mainnet with exact pinned immutable program ID encodes, decodes, and is board-eligible.
  for (const obj of [
    { ...solMainWrong, program: SOL_MAINNET_PINNED_PROGRAM },
    { ...solMainUsdtWrong, program: SOL_MAINNET_PINNED_PROGRAM },
  ]) {
    const enc = encodeChainInvite(obj);
    assert.equal(enc.ok, true, enc.error);
    const dec = decodeInvite(enc.canonicalCode);
    assert.equal(dec.ok, true, dec.error);
    assert.equal(dec.contractPinned, true);
    assert.equal(dec.testnetOnly, false);
    assert.equal(dec.uri, null);
    assert.equal(isBoardEligible(dec), true);
    assert.equal(chainOfferProblem(dec), null);
  }

  // Bitcoin mainnet encodes, decodes as pinned live mainnet (copy-only, uri === null), and is board-eligible.
  const btcMainObj = fx(BTC_SIG, { network: "mainnet", btc_sats: "100000", noid_micronoid: "5000000" });
  const btcMainEnc = encodeChainInvite(btcMainObj);
  assert.equal(btcMainEnc.ok, true, btcMainEnc.error);
  const btcMainDec = decodeInvite(btcMainEnc.canonicalCode);
  assert.equal(btcMainDec.ok, true, btcMainDec.error);
  assert.equal(btcMainDec.contractPinned, true);
  assert.equal(btcMainDec.testnetOnly, false);
  assert.equal(btcMainDec.checks.matchesPinnedContract, true);
  assert.equal(btcMainDec.checks.testnetOnly, false);
  assert.equal(btcMainDec.uri, null);
  assert.equal(btcMainDec.fields.network_label, "Bitcoin Mainnet");
  assert.equal(btcMainDec.fields.bech32_hrp, "bc");
  assert.equal(
    btcMainDec.fields.genesis_hash,
    "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f",
  );
  assert.equal(isBoardEligible(btcMainDec), true);
  assert.equal(chainOfferProblem(btcMainDec), null);
  // Copy-only invariant: buildInviteUri & requirePinnedContract still refuse launch URIs for Bitcoin mainnet.
  assert.equal(buildInviteUri(btcMainEnc.canonicalCode).ok, false);
  assert.equal(buildInviteUri(btcMainEnc.canonicalCode).code, "TESTNET_ONLY");
  assert.equal(requirePinnedContract(btcMainDec).ok, false);
  assert.equal(requirePinnedContract(btcMainDec).code, "TESTNET_ONLY");

  // Bitcoin mainnet aliases and out-of-range caps fail closed.
  const btcBadAliases = [
    fx(BTC_SIG, { network: "btc-mainnet" }),
    fx(BTC_SIG, { network: "bitcoin" }),
    fx(BTC_SIG, { network: " Mainnet " }),
  ];
  for (const obj of btcBadAliases) {
    for (const input of [JSON.stringify(obj), chainEnvelope(obj)]) {
      const res = decodeInvite(input);
      assert.equal(res.ok, false);
      assert.equal(res.code, "INVALID_NETWORK", JSON.stringify(obj.network));
      const viaInspector = inspectInput(input);
      assert.equal(viaInspector.ok, false);
      assert.equal(viaInspector.code, "INVALID_NETWORK");
    }
    assert.equal(encodeChainInvite(obj).ok, false);
  }
  assert.equal(encodeChainInvite(fx(BTC_SIG, { network: "mainnet", btc_sats: "9999" })).code, "BELOW_MIN_LOCK");
  assert.equal(encodeChainInvite(fx(BTC_SIG, { network: "mainnet", btc_sats: "25000001" })).code, "OVER_CAP");
  assert.equal(encodeChainInvite(fx(BTC_SIG, { network: "mainnet", noid_micronoid: "500000001" })).code, "OVER_CAP");

  // Bitcoin mainnet bc1q address validates cleanly while wrong-network expectations are refused.
  const mainAddr = "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq";
  assert.equal(validateBtcAddress(mainAddr).ok, true);
  assert.equal(validateBtcAddress(mainAddr, "mainnet").ok, true);
  assert.equal(validateBtcAddress("tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", "mainnet").code, "WRONG_NETWORK_ADDRESS");
  assert.equal(decodeBtcBech32Address(mainAddr).network, "mainnet");
});

test("localnet and regtest decode for inspection but are never board-eligible", () => {
  const local = decodeInvite(CHAIN_FIXTURES.solLocalnetSol.code);
  const regtest = decodeInvite(CHAIN_FIXTURES.btcRegtest.code);
  assert.equal(local.ok, true);
  assert.equal(regtest.ok, true);
  assert.equal(local.fields.network_label, "Solana Localnet (test network)");
  assert.equal(regtest.fields.network_label, "Bitcoin Regtest (test network)");
  assert.equal(isBoardEligible(local), false);
  assert.equal(isBoardEligible(regtest), false);
  assert.match(chainOfferProblem(local), /not listed/);
  assert.match(chainOfferProblem(regtest), /not listed/);
  assert.deepEqual(BOARD_NETWORKS_BY_CHAIN.solana, ["mainnet", "devnet"]);
  assert.deepEqual(BOARD_NETWORKS_BY_CHAIN.bitcoin, ["mainnet", "signet"]);

  for (const name of [SOL_SOL, SOL_USDC, BTC_SIG]) {
    const d = decodeInvite(CHAIN_FIXTURES[name].code);
    assert.equal(isBoardEligible(d), true, name);
    assert.equal(chainOfferProblem(d), null, name);
  }
  // Ethereum codes keep their own pinned-contract gate; failed decodes are never eligible.
  const sepolia = encodeInvite({
    network: "sepolia",
    noidAmount: "10",
    ethAmount: "0.01",
    bobNoid: CHAIN_FIXTURES[SOL_SOL].invite.bob_noid,
    bobEth: toChecksumAddress("0x330000000000000000000000000000000000abcd"),
  });
  assert.equal(isBoardEligible(decodeInvite(sepolia.canonicalCode)), true);
  assert.equal(chainOfferProblem(decodeInvite(sepolia.canonicalCode)), "not a Solana or Bitcoin invitation");
  assert.equal(isBoardEligible({ ok: false }), false);
  assert.equal(isBoardEligible(null), false);
});

test("v3 adversarial: schema, secrets, prototype keys, duplicates, and cross-version bleed are rejected", () => {
  const base = fx(SOL_SOL);
  const cases = [
    ["unknown key", { ...base, extra: "x" }, "UNKNOWN_KEY"],
    ["eth_wei bleed", { ...base, eth_wei: "1" }, "UNKNOWN_KEY"],
    ["contract bleed", { ...base, contract: "0x" + "11".repeat(20) }, "UNKNOWN_KEY"],
    ["bob_eth bleed", { ...base, bob_eth: "0x" + "11".repeat(20) }, "UNKNOWN_KEY"],
    ["secret key", { ...base, secret: "x" }, "FORBIDDEN_SECRET_KEY"],
    ["seed key", { ...base, seed: "x" }, "FORBIDDEN_SECRET_KEY"],
    ["preimage key", { ...base, hashlock_preimage: "x" }, "FORBIDDEN_SECRET_KEY"],
    ["private key", { ...base, bob_sol_privkey: "x" }, "FORBIDDEN_SECRET_KEY"],
    ["nested secret key", { ...base, mint: { mnemonic: "x" } }, "FORBIDDEN_SECRET_KEY"],
    ["missing key", (() => { const o = { ...base }; delete o.mint; return o; })(), "MISSING_KEY"],
    ["wrong kind", { ...base, kind: "other" }, "INVALID_KIND"],
    ["wrong chain", { ...base, chain: "bitcoin" }, "INVALID_CHAIN"],
    ["bad network", { ...base, network: "testnet" }, "INVALID_NETWORK"],
    ["usdt on devnet", { ...base, asset: "USDT", mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" }, "UNSUPPORTED_ASSET"],
    ["unknown asset", { ...base, asset: "ETH" }, "UNSUPPORTED_ASSET"],
    ["native with mint", { ...base, mint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU" }, "INVALID_MINT"],
    ["wrong usdc mint", { ...fx(SOL_USDC), mint: CHAIN_EXTRAS.program }, "INVALID_MINT"],
    ["usdc null mint", { ...fx(SOL_USDC), mint: null }, "INVALID_MINT"],
    ["system program id", { ...base, program: "11111111111111111111111111111111" }, "INVALID_PROGRAM"],
    ["token program id", { ...base, program: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" }, "INVALID_PROGRAM"],
    ["sysvar program id", { ...base, program: "SysvarC1ock11111111111111111111111111111111" }, "INVALID_PROGRAM"],
    ["33 ones program", { ...base, program: "1".repeat(33) }, "INVALID_PROGRAM"],
    ["non-base58 program", { ...base, program: "0".repeat(44) }, "INVALID_PROGRAM"],
    ["program not string", { ...base, program: 5 }, "INVALID_PROGRAM"],
    ["contract_version 1", { ...base, contract_version: 1 }, "INVALID_CONTRACT_VERSION"],
    ["contract_version string", { ...base, contract_version: "2" }, "INVALID_CONTRACT_VERSION"],
    ["noid not string", { ...base, noid_micronoid: 5000000 }, "INVALID_AMOUNT"],
    ["noid leading zero", { ...base, noid_micronoid: "05000000" }, "INVALID_AMOUNT"],
    ["noid exponent", { ...base, noid_micronoid: "5e6" }, "INVALID_AMOUNT"],
    ["noid dust", { ...base, noid_micronoid: "9999" }, "BELOW_DUST_FLOOR"],
    ["noid over devnet cap", { ...base, noid_micronoid: "20000001" }, "OVER_CAP"],
    ["lamports zero", { ...base, sol_amount_units: "0" }, "INVALID_AMOUNT"],
    ["lamports decimal", { ...base, sol_amount_units: "1.5" }, "INVALID_AMOUNT"],
    ["lamports number", { ...base, sol_amount_units: 1000000 }, "INVALID_AMOUNT"],
    ["below rent floor", { ...base, sol_amount_units: "890879" }, "BELOW_RENT_FLOOR"],
    ["over devnet SOL cap", { ...base, sol_amount_units: "500000001" }, "OVER_CAP"],
    ["u64 overflow", { ...base, sol_amount_units: "18446744073709551616" }, "OVER_CAP"],
    ["usdc over cap", { ...fx(SOL_USDC), sol_amount_units: "25000001" }, "OVER_CAP"],
    ["bob_noid checksum", { ...base, bob_noid: base.bob_noid.slice(0, -1) + (base.bob_noid.endsWith("q") ? "p" : "q") }, "INVALID_BOB_NOID"],
    ["bob_noid all zero", { ...base, bob_noid: encodeBech32m(new Uint8Array(32), "o") }, "INVALID_BOB_NOID"],
    ["bob_noid eth address", { ...base, bob_noid: "0x" + "11".repeat(20) }, "INVALID_BOB_NOID"],
    ["bob_sol off-curve PDA", { ...base, bob_sol: CHAIN_EXTRAS.offCurveSol }, "OFF_CURVE_BOB_SOL"],
    ["bob_sol reserved", { ...base, bob_sol: "SysvarC1ock11111111111111111111111111111111" }, "INVALID_BOB_SOL"],
    ["bob_sol zero key", { ...base, bob_sol: "1".repeat(32) }, "INVALID_BOB_SOL"],
    ["bob_sol bad chars", { ...base, bob_sol: "0OIl" + base.bob_sol.slice(4) }, "INVALID_BOB_SOL"],
    ["bob_sol equals program", { ...base, bob_sol: base.program }, "ADDRESS_COLLISION"],
    ["bob_sol equals mint", { ...fx(SOL_USDC), bob_sol: fx(SOL_USDC).mint }, "ADDRESS_COLLISION"],
  ];
  for (const [label, obj, code] of cases) {
    for (const input of [JSON.stringify(obj), chainEnvelope(obj)]) {
      const res = decodeInvite(input);
      assert.equal(res.ok, false, label);
      assert.equal(res.code, code, `${label}: ${res.error}`);
      assert.equal(typeof res.error, "string");
    }
  }
});

test("v4 adversarial: schema, secrets, caps, and compressed pubkey rules are rejected", () => {
  const base = fx(BTC_SIG);
  const offCurve = "02" + "00".repeat(31) + "05";
  const cases = [
    ["unknown key", { ...base, extra: 1 }, "UNKNOWN_KEY"],
    ["contract bleed", { ...base, contract: "0x" + "11".repeat(20) }, "UNKNOWN_KEY"],
    ["wif key", { ...base, wif: "x" }, "FORBIDDEN_SECRET_KEY"],
    ["revealed secret key", { ...base, revealed_secret: "x" }, "FORBIDDEN_SECRET_KEY"],
    ["btc_key", { ...base, btc_key: "x" }, "FORBIDDEN_SECRET_KEY"],
    ["missing key", (() => { const o = { ...base }; delete o.btc_sats; return o; })(), "MISSING_KEY"],
    ["wrong chain", { ...base, chain: "solana" }, "INVALID_CHAIN"],
    ["bad network", { ...base, network: "testnet" }, "INVALID_NETWORK"],
    ["contract_version 3", { ...base, contract_version: 3 }, "INVALID_CONTRACT_VERSION"],
    ["noid dust", { ...base, noid_micronoid: "9999" }, "BELOW_DUST_FLOOR"],
    ["noid over signet cap", { ...base, noid_micronoid: "20000001" }, "OVER_CAP"],
    ["sats below signet min", { ...base, btc_sats: "4999" }, "BELOW_MIN_LOCK"],
    ["sats over signet cap", { ...base, btc_sats: "2000001" }, "OVER_CAP"],
    ["sats decimal", { ...base, btc_sats: "0.001" }, "INVALID_AMOUNT"],
    ["sats number", { ...base, btc_sats: 100000 }, "INVALID_AMOUNT"],
    ["regtest over cap", { ...fx("btcRegtest"), btc_sats: "50000001" }, "OVER_CAP"],
    ["pubkey uppercase", { ...base, bob_btc_pubkey: base.bob_btc_pubkey.toUpperCase() }, "INVALID_BOB_BTC_PUBKEY"],
    ["pubkey 0x prefix", { ...base, bob_btc_pubkey: "0x" + base.bob_btc_pubkey }, "INVALID_BOB_BTC_PUBKEY"],
    ["pubkey uncompressed prefix", { ...base, bob_btc_pubkey: "04" + base.bob_btc_pubkey.slice(2) }, "INVALID_BOB_BTC_PUBKEY"],
    ["pubkey x zero", { ...base, bob_btc_pubkey: "02" + "00".repeat(32) }, "INVALID_BOB_BTC_PUBKEY"],
    ["pubkey x >= p", { ...base, bob_btc_pubkey: "02" + "ff".repeat(32) }, "INVALID_BOB_BTC_PUBKEY"],
    ["pubkey off-curve", { ...base, bob_btc_pubkey: offCurve }, "INVALID_BOB_BTC_PUBKEY"],
    ["pubkey short", { ...base, bob_btc_pubkey: base.bob_btc_pubkey.slice(0, 64) }, "INVALID_BOB_BTC_PUBKEY"],
    ["bob_noid wrong hrp", { ...base, bob_noid: encodeBech32m(new Uint8Array(32).fill(7), "x") }, "INVALID_BOB_NOID"],
  ];
  for (const [label, obj, code] of cases) {
    for (const input of [JSON.stringify(obj), chainEnvelope(obj)]) {
      const res = decodeInvite(input);
      assert.equal(res.ok, false, label);
      assert.equal(res.code, code, `${label}: ${res.error}`);
    }
  }
});

test("v3/v4 envelope adversarial: checksum, base64url, duplicates, prototype keys, BOM, version typing, size", () => {
  const good = CHAIN_FIXTURES[SOL_SOL].code;
  const goodJson = JSON.stringify(CHAIN_FIXTURES[SOL_SOL].invite);

  const flipped = good.slice(0, -1) + (good.endsWith("A") ? "B" : "A");
  assert.notEqual(decodeInvite(flipped).ok, true);
  assert.equal(decodeInvite(good.slice(0, -6)).ok, false);
  assert.equal(decodeInvite(`${good}=`).ok, false);
  assert.equal(decodeInvite(`${good}!`).ok, false);
  const badChecksum = chainEnvelope(goodJson).slice(0, -2) + "AA";
  assert.equal(decodeInvite(badChecksum).ok, false);

  // Duplicate keys (also when the first copy is unicode-escaped), at the object root or nested.
  const dupRaw = goodJson.replace('"network":"devnet"', '"network":"devnet","network":"mainnet"');
  assert.equal(decodeInvite(dupRaw).ok, false);
  assert.equal(decodeInvite(chainEnvelope(dupRaw)).ok, false);
  const dupEscaped = goodJson.replace('"network":"devnet"', '"network":"devnet","\\u006eetwork":"mainnet"');
  assert.equal(decodeInvite(dupEscaped).ok, false);

  // Prototype-pollution keys, including an escaped spelling.
  for (const key of ["__proto__", "constructor", "prototype", "\\u005f_proto__"]) {
    const polluted = goodJson.replace("{", `{"${key}":{},`);
    const res = decodeInvite(chainEnvelope(polluted));
    assert.equal(res.ok, false, key);
    assert.equal(res.code === "PROTOTYPE_POLLUTION" || res.code === "FORBIDDEN_SECRET_KEY", true, `${key}: ${res.code}`);
  }

  // BOM and non-UTF-8 payloads.
  assert.equal(decodeInvite("﻿" + goodJson).ok, false);
  const bomPayload = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(goodJson)]);
  assert.equal(
    decodeInvite(`no1dinv1:${Buffer.concat([bomPayload, CHAIN_SHA(bomPayload)]).toString("base64url")}`).ok,
    false,
  );
  const badUtf8 = Buffer.from([0x7b, 0xff, 0xfe, 0x7d]);
  assert.equal(
    decodeInvite(`no1dinv1:${Buffer.concat([badUtf8, CHAIN_SHA(badUtf8)]).toString("base64url")}`).code,
    "DAMAGED",
  );

  // Version typing: v is the number 3 or 4 only; strings and floats never reach the chain validators.
  for (const v of ["3", "4", 3.5, [3], null]) {
    assert.equal(decodeInvite(JSON.stringify({ ...CHAIN_FIXTURES[SOL_SOL].invite, v })).ok, false, String(v));
  }
  // A v: 3 body with the Bitcoin chain keys (and the reverse) never validates as the other chain.
  assert.equal(decodeInvite(JSON.stringify({ ...CHAIN_FIXTURES[BTC_SIG].invite, v: 3 })).ok, false);
  assert.equal(decodeInvite(JSON.stringify({ ...CHAIN_FIXTURES[SOL_SOL].invite, v: 4 })).ok, false);

  // A v: 1 Ethereum body carrying a chain field is still rejected by the Ethereum schema.
  const eth = encodeInvite({
    network: "sepolia",
    noidAmount: "10",
    ethAmount: "0.01",
    bobNoid: CHAIN_FIXTURES[SOL_SOL].invite.bob_noid,
    bobEth: toChecksumAddress("0x330000000000000000000000000000000000abcd"),
  });
  const withChain = decodeInvite(JSON.stringify({ ...eth.raw, chain: "solana" }));
  assert.equal(withChain.ok, false);
  assert.equal(withChain.code, "UNEXPECTED_FIELD");

  // Size: JSON text over 2048 bytes is refused for v3/v4 (v1/v2 keep their own limit), and so is a
  // short-JSON code whose wire form exceeds 2048 bytes.
  const padded = goodJson.replace("{", `{${" ".repeat(2100)}`);
  assert.equal(decodeInvite(padded).code, "TOO_LARGE");
  const midPadded = goodJson + " ".repeat(1500);
  const longCode = chainEnvelope(midPadded);
  assert.ok(longCode.length > 2048);
  assert.equal(decodeInvite(longCode).code, "TOO_LARGE");
  assert.equal(decodeInvite(chainEnvelope(goodJson + " ".repeat(200))).ok, true);
});

test("v3/v4 invitations never produce a no1d-invite: launch URI", () => {
  for (const name of [SOL_SOL, SOL_USDC, BTC_SIG, "solLocalnetSol", "btcRegtest"]) {
    const code = CHAIN_FIXTURES[name].code;
    const built = buildInviteUri(code);
    assert.equal(built.ok, false, name);
    assert.equal(built.code, "TESTNET_ONLY");
    assert.equal("uri" in built && built.uri, false);

    const decoded = decodeInvite(code);
    const pinned = requirePinnedContract(decoded);
    assert.equal(pinned.ok, false);
    assert.equal(pinned.code, "TESTNET_ONLY");

    const parsed = parseInviteUri(`no1d-invite://invite?code=${encodeURIComponent(code)}`);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.source, "uri");
    assert.equal(parsed.uri, null);
    assert.equal(inspectInput(`no1d-invite://invite?code=${encodeURIComponent(code)}`).uri, null);
    assert.equal(inspectInput(code).uri, null);
    assert.equal(encodeChainInvite(CHAIN_FIXTURES[name].invite).uri, null);
  }

  // Regression [MEDIUM-1]: mainnet Solana (v: 3) and Bitcoin (v: 4) have contractPinned === true,
  // yet parseInviteUri(...) and inspectInput(...) MUST still return uri === null (EVM-only launch URIs).
  const solMainnetEnc = encodeChainInvite(
    fx(SOL_SOL, { network: "mainnet", program: SOL_MAINNET_PINNED_PROGRAM }),
  );
  const btcMainnetEnc = encodeChainInvite(
    fx(BTC_SIG, { network: "mainnet", btc_sats: "100000", noid_micronoid: "5000000" }),
  );
  for (const [label, enc] of [
    ["solana-mainnet-v3", solMainnetEnc],
    ["bitcoin-mainnet-v4", btcMainnetEnc],
  ]) {
    assert.equal(enc.ok, true, label);
    assert.equal(enc.contractPinned, true, label);
    assert.equal(enc.uri, null, label);
    const wrappedUri = `no1d-invite://invite?code=${encodeURIComponent(enc.canonicalCode)}`;
    const parsed = parseInviteUri(wrappedUri);
    assert.equal(parsed.ok, true, label);
    assert.equal(parsed.source, "uri", label);
    assert.equal(parsed.uri, null, `${label}: parseInviteUri must return uri === null`);
    const inspectedUri = inspectInput(wrappedUri);
    assert.equal(inspectedUri.ok, true, label);
    assert.equal(inspectedUri.source, "uri", label);
    assert.equal(inspectedUri.uri, null, `${label}: inspectInput(uri) must return uri === null`);
    const inspectedCode = inspectInput(enc.canonicalCode);
    assert.equal(inspectedCode.ok, true, label);
    assert.equal(inspectedCode.uri, null, `${label}: inspectInput(code) must return uri === null`);
  }
});

test("Solana primitives: canonical Base58, Ed25519 curve membership, and the reserved ID list", () => {
  const key = CHAIN_FIXTURES[SOL_SOL].invite.bob_sol;
  const bytes = decodePubkey(key);
  assert.equal(bytes.length, 32);
  assert.equal(encodePubkey(bytes), key);
  assert.equal(isOnEd25519Curve(bytes), true);
  assert.equal(isOnEd25519Curve(decodePubkey(CHAIN_EXTRAS.offCurveSol)), false);
  assert.equal(encodePubkey(new Uint8Array(32)), "11111111111111111111111111111111");
  assert.equal(encodeBase58(new Uint8Array([0, 0, 1])), "112");
  assert.equal(encodeBase58(new Uint8Array(0)), "");

  assert.throws(() => decodePubkey(""));
  assert.throws(() => decodePubkey(key + "1"));
  assert.throws(() => decodePubkey("1".repeat(33)));
  assert.throws(() => decodePubkey("1".repeat(31)));
  assert.throws(() => decodePubkey("0" + key.slice(1)));
  assert.throws(() => decodePubkey("é" + key.slice(1)));
  assert.throws(() => decodePubkey("z".repeat(44)));
  assert.throws(() => decodePubkey(5));
  assert.throws(() => encodePubkey(new Uint8Array(31)));
  assert.throws(() => isOnEd25519Curve(new Uint8Array(31)));

  assert.equal(SOL_RESERVED_PUBKEYS.length, 30);
  assert.equal(new Set(SOL_RESERVED_PUBKEYS).size, 30);
  for (const id of SOL_RESERVED_PUBKEYS) {
    assert.equal(decodePubkey(id).length, 32, id);
    assert.equal(isReservedSolanaPubkey(id), true);
  }
  assert.equal(isReservedSolanaPubkey(key), false);
  assert.equal(isReservedSolanaPubkey(5), false);
});

test("Bitcoin primitives: compressed secp256k1 keys and BIP-173 / BIP-350 SegWit addresses", () => {
  const pk = CHAIN_FIXTURES[BTC_SIG].invite.bob_btc_pubkey;
  assert.equal(validateCompressedPubkey(pk).ok, true);
  assert.equal(validateCompressedPubkey(pk).bytes.length, 33);
  assert.equal(validateCompressedPubkey(pk.toUpperCase()).ok, false);
  assert.equal(validateCompressedPubkey(5).ok, false);
  assert.equal(validateCompressedPubkey("02" + "00".repeat(31) + "05").ok, false);
  assert.equal(validateCompressedPubkey("02" + "00".repeat(31) + "01").ok, true);

  const p2wpkhSignet = "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx";
  const p2wpkhRegtest = "bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080";
  const p2trSignet = "tb1pqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesf3hn0c";
  assert.equal(validateBtcAddress(p2wpkhSignet, "signet").kind, "p2wpkh");
  assert.equal(validateBtcAddress(p2wpkhRegtest, "regtest").kind, "p2wpkh");
  assert.equal(validateBtcAddress(p2trSignet).kind, "p2tr");
  assert.equal(validateBtcAddress(p2trSignet.toUpperCase()).ok, true);
  assert.equal(validateBtcAddress(p2wpkhSignet, "regtest").code, "WRONG_NETWORK_ADDRESS");

  const mixedCase = "tb1qW508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx";
  const badChecksum = p2wpkhSignet.slice(0, -1) + (p2wpkhSignet.endsWith("x") ? "z" : "x");
  const badTaproot = p2trSignet.slice(0, -1) + (p2trSignet.endsWith("0") ? "2" : "0");
  for (const bad of [
    "1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2",
    "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy",
    "mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn",
    mixedCase,
    badChecksum,
    badTaproot,
    "tb1",
    "",
    5,
    ` ${p2wpkhSignet}`,
    "ltc1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx",
  ]) {
    const res = validateBtcAddress(bad);
    assert.equal(res.ok, false, String(bad));
    assert.equal(res.code, "INVALID_BTC_ADDRESS");
  }
});

test("quotePartyKey separates chains and applies the right case rules", () => {
  const eth = { bob_eth: "0xAbCd" + "0".repeat(36) };
  const eth2 = { bob_eth: "0xabcd" + "0".repeat(36) };
  assert.equal(quotePartyKey(eth), quotePartyKey(eth2));
  const sol = { chain: "solana", bob_sol: "AbC" };
  const sol2 = { chain: "solana", bob_sol: "abc" };
  assert.notEqual(quotePartyKey(sol), quotePartyKey(sol2));
  const btc = { chain: "bitcoin", bob_btc_pubkey: "02AB" };
  assert.equal(quotePartyKey(btc), "bitcoin:02ab");
  assert.notEqual(quotePartyKey({ bob_eth: "abc" }), quotePartyKey({ chain: "solana", bob_sol: "abc" }));
  assert.equal(quotePartyAddress(null), "");
  assert.equal(chainOfFields(null), "ethereum");
});

test("v0.5.0 multi-EVM mainnets: Base, Optimism, Arbitrum One, Polygon PoS, BSC round-trip, 18-dec BSC stablecoins, Base USDT refusal, unpinned & testnet refusal", () => {
  const bobNoid = encodeBech32m(new Uint8Array(32).fill(0x55), "o");
  const bobEth = toChecksumAddress("0x5555555555555555555555555555555555555555");

  assert.deepEqual([...EVM_MAINNET_NETWORKS], ["mainnet", "base", "optimism", "arbitrum", "polygon", "bsc"]);
  for (const net of EVM_MAINNET_NETWORKS) assert.equal(isEvmMainnetNetwork(net), true);
  for (const bad of ["sepolia", "base-sepolia", "optimism-sepolia", "arbitrum-sepolia", "polygon-amoy", "bsc-testnet", "devnet", "testnet", "rehearsal", "btc"]) {
    assert.equal(isEvmMainnetNetwork(bad), false, bad);
  }
  assert.equal(nativeAssetForNetwork("polygon"), "POL");
  assert.equal(nativeAssetForNetwork("bsc"), "BNB");
  assert.equal(nativeAssetForNetwork("base"), "ETH");
  assert.equal(quoteDecimalsFor("bsc", "USDT"), 18);
  assert.equal(quoteDecimalsFor("bsc", "USDC"), 18);
  assert.equal(quoteDecimalsFor("polygon", "POL"), 18);
  assert.equal(quoteDecimalsFor("polygon", "USDT"), 6);
  assert.equal(quoteDecimalsFor("base", "USDC"), 6);
  assert.equal(quoteDecimalsFor("base", "USDT"), null);
  assert.equal(quoteDecimalsFor("sol", "SOL"), 9);
  assert.equal(quoteDecimalsFor("sol", "USDC"), 6);

  // Native v1 round-trips across all 5 new EVM mainnets
  const nativeSpecs = [
    { network: "base", asset: "ETH", amount: "1", chainId: 8453 },
    { network: "optimism", asset: "ETH", amount: "0.5", chainId: 10 },
    { network: "arbitrum", asset: "ETH", amount: "0.25", chainId: 42161 },
    { network: "polygon", asset: "POL", amount: "5000", chainId: 137 },
    { network: "bsc", asset: "BNB", amount: "5", chainId: 56 },
  ];
  for (const s of nativeSpecs) {
    const enc = encodeInvite({
      network: s.network,
      asset: s.asset,
      noidAmount: "20000",
      quoteAmount: s.amount,
      bobNoid,
      bobEth,
    });
    assert.equal(enc.ok, true, `${s.network}/${s.asset}: ${enc.error || ""}`);
    assert.equal(enc.contractPinned, true);
    assert.equal(enc.raw.v, 1);
    assert.equal(enc.raw.contract, MULTI_EVM_NATIVE_PIN);
    assert.equal(enc.fields.asset, s.asset);
    assert.equal(enc.fields.chain_id, s.chainId);
    assert.equal(enc.fields.quote_amount, s.amount);
    const dec = decodeInvite(enc.canonicalCode);
    assert.equal(dec.ok, true);
    assert.equal(requirePinnedContract(dec).ok, true);
  }

  // ERC-20 v2 round-trips across all 5 new EVM mainnets including 18-dec BSC USDT & USDC
  const erc20Specs = [
    { network: "base", asset: "USDC", token: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", dec: 6, amount: "2500", base: "2500000000" },
    { network: "optimism", asset: "USDC", token: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", dec: 6, amount: "100", base: "100000000" },
    { network: "optimism", asset: "USDT", token: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", dec: 6, amount: "100", base: "100000000" },
    { network: "arbitrum", asset: "USDC", token: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", dec: 6, amount: "100", base: "100000000" },
    { network: "arbitrum", asset: "USDT", token: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", dec: 6, amount: "100", base: "100000000" },
    { network: "polygon", asset: "USDC", token: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", dec: 6, amount: "100", base: "100000000" },
    { network: "polygon", asset: "USDT", token: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", dec: 6, amount: "100", base: "100000000" },
    { network: "bsc", asset: "USDT", token: "0x55d398326f99059fF775485246999027B3197955", dec: 18, amount: "2500", base: "2500000000000000000000" },
    { network: "bsc", asset: "USDC", token: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", dec: 18, amount: "12.5", base: "12500000000000000000" },
  ];
  for (const s of erc20Specs) {
    const enc = encodeInvite({
      network: s.network,
      asset: s.asset,
      noidAmount: "500",
      tokenAmount: s.amount,
      bobNoid,
      bobEth,
    });
    assert.equal(enc.ok, true, `${s.network}/${s.asset}: ${enc.error || ""}`);
    assert.equal(enc.contractPinned, true);
    assert.equal(enc.raw.v, 2);
    assert.equal(enc.raw.contract, MULTI_EVM_ERC20_PIN);
    assert.equal(enc.raw.token, s.token);
    assert.equal(enc.raw.token_amount, s.base);
    assert.equal(enc.fields.quote_decimals, s.dec);
    assert.equal(enc.fields.quote_amount, s.amount);
    if (s.network === "bsc") assert.equal(enc.fields.issuer, "Binance-Peg");
  }

  // Base USDT must fail closed in both encoder and decoder
  const baseUsdtEnc = encodeInvite({ network: "base", asset: "USDT", noidAmount: "100", tokenAmount: "10", bobNoid, bobEth });
  assert.equal(baseUsdtEnc.ok, false);
  const baseUsdtDec = parseInvitationJson(
    JSON.stringify({
      kind: KIND,
      v: 2,
      network: "base",
      asset: "USDT",
      token: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
      contract: MULTI_EVM_ERC20_PIN,
      contract_version: 1,
      noid_micronoid: "100000000",
      token_amount: "10000000",
      bob_noid: bobNoid,
      bob_eth: bobEth,
    }),
  );
  assert.equal(baseUsdtDec.ok, false);
  assert.equal(baseUsdtDec.code, "ASSET");

  // Unpinned contract on Base/BSC must be refused by requirePinnedContract
  const wrongPin = encodeInvite({
    network: "base",
    asset: "USDC",
    contract: NETWORK_SPECS.mainnet.pinnedErc20Contract, // L1 V1 contract on Base!
    noidAmount: "100",
    tokenAmount: "10",
    bobNoid,
    bobEth,
  });
  assert.equal(wrongPin.ok, true);
  assert.equal(wrongPin.contractPinned, false);
  assert.equal(requirePinnedContract(wrongPin).ok, false);

  // Over-cap checks (Polygon > 5000 POL, BSC > 5 BNB, BSC > 2500 18-dec USDT)
  assert.equal(encodeInvite({ network: "polygon", asset: "POL", noidAmount: "100", quoteAmount: "5000.000001", bobNoid, bobEth }).ok, false);
  assert.equal(encodeInvite({ network: "bsc", asset: "BNB", noidAmount: "100", quoteAmount: "5.000001", bobNoid, bobEth }).ok, false);
  assert.equal(encodeInvite({ network: "bsc", asset: "USDT", noidAmount: "100", tokenAmount: "2500.000001", bobNoid, bobEth }).ok, false);

  // New EVM testnets must fail closed in parseInvitationJson
  for (const badNet of ["base-sepolia", "optimism-sepolia", "arbitrum-sepolia", "polygon-amoy", "bsc-testnet", "devnet", "testnet", "rehearsal"]) {
    const r = parseInvitationJson(
      JSON.stringify({
        kind: KIND,
        v: 1,
        network: badNet,
        contract: MULTI_EVM_NATIVE_PIN,
        contract_version: 1,
        noid_micronoid: "1000000",
        eth_wei: "1000000000000000",
        bob_noid: bobNoid,
        bob_eth: bobEth,
      }),
    );
    assert.equal(r.ok, false, badNet);
    assert.equal(r.code, "NETWORK", badNet);
  }
});
