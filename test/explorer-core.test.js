import assert from "node:assert/strict";
import test from "node:test";

import { ERC20_HTLC_CODE_HASH, keccak256 } from "../js/invite-codec.js";
import {
  ERC20_V2_HTLC_CODE_HASH,
  ETH_HTLC_CODE_HASH,
  EVENT_TOPICS,
  EXPLORER_NETWORKS,
  ExplorerError,
  RPC_DEFAULTS,
  SELECTORS,
  STATUS,
  checkCodeHash,
  classifyCallError,
  countdownState,
  createRpcClient,
  decodeEventLog,
  decodeLock,
  describeAsset,
  extractRevertData,
  formatDuration,
  formatLockAmount,
  formatUnits,
  formatUtc,
  getNetwork,
  groupDecimal,
  keccakHex,
  lockStatus,
  lookupLock,
  normalizeLockId,
  sanitizeRpcMessage,
  scanRecentEvents,
  validateRpcUrl,
  verifyContracts,
} from "../js/explorer-core.js";

// Pinned values, copied literally from the README of the swap repository.
const MAINNET_ETH = "0x4e364cC86EdBF307CC6F336F3a72e1a24d284D70";
const MAINNET_ERC20 = "0x921f6A054D99cAf681D74Ca1508476B914F98507";
const MULTI_EVM_NATIVE = "0xa37960E5Fc51A90CA397c5221BFB7422EBC77733";
const MULTI_EVM_ERC20_V2 = "0x7a39A989e423a34Fe9f000dbad90A66Da6A7afE8";
const ETH_HASH = "0xf510d2a368c730339fa7cf5e023bcf2429d5732793f043e03025780bb7043ff3";
const ERC20_HASH = "0xb9237752a1eaca85e0d07a24d9861a63522b74aceb0211268123de1f840dd624";
const ERC20_V2_HASH = "0x3d9a5ca21933ca24ec323a6b46f5b6c5c061aa29d5addd3f518ae53326a36fb3";
const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

const SENDER = "0x1111111111111111111111111111111111111111";
const RECEIVER = "0x2222222222222222222222222222222222222222";
const LOCK_ID = `0x${"ab".repeat(32)}`;
const LOCK_ADDR = `0x${"cd".repeat(32)}`;

// --- ABI test encoder (independent of the decoder under test) -------------------------------

const word = (n) => BigInt(n).toString(16).padStart(64, "0");
const addrWord = (a) => a.slice(2).toLowerCase().padStart(64, "0");

function encodeEthLock({ sender = SENDER, receiver = RECEIVER, amount = 1_500_000_000_000_000_000n, lockAddr = LOCK_ADDR, timelock = 2_000_000_000n, claimed = false, refunded = false, preimage = `0x${"00".repeat(32)}` } = {}) {
  return `0x${addrWord(sender)}${addrWord(receiver)}${word(amount)}${lockAddr.slice(2)}${word(timelock)}${word(claimed ? 1 : 0)}${word(refunded ? 1 : 0)}${preimage.slice(2)}`;
}

function encodeErc20Lock({ token = USDT, amount = 2_500_000_000n, ...rest } = {}) {
  const { sender = SENDER, receiver = RECEIVER, lockAddr = LOCK_ADDR, timelock = 2_000_000_000n, claimed = false, refunded = false, preimage = `0x${"00".repeat(32)}` } = rest;
  return `0x${addrWord(sender)}${addrWord(receiver)}${addrWord(token)}${word(amount)}${lockAddr.slice(2)}${word(timelock)}${word(claimed ? 1 : 0)}${word(refunded ? 1 : 0)}${preimage.slice(2)}`;
}

// --- Pins and selectors ----------------------------------------------------------------------

test("pinned addresses, token allowlist and runtime code hashes match the README values", () => {
  const main = EXPLORER_NETWORKS.mainnet;
  assert.deepEqual(
    Object.keys(EXPLORER_NETWORKS),
    ["mainnet", "base", "optimism", "arbitrum", "polygon", "bsc"],
    "the explorer reads only the 6 deployed EVM mainnets (never testnets)",
  );
  assert.equal(main.chainId, 1);
  assert.deepEqual(main.contracts.map((c) => c.address), [MAINNET_ETH, MAINNET_ERC20]);
  assert.deepEqual(main.contracts.map((c) => c.expectedCodeHash), [ETH_HASH, ERC20_HASH]);
  assert.equal(ETH_HTLC_CODE_HASH, ETH_HASH);
  assert.equal(ERC20_HTLC_CODE_HASH, ERC20_HASH);
  assert.equal(ERC20_V2_HTLC_CODE_HASH, ERC20_V2_HASH);
  assert.deepEqual(main.tokens.map((t) => [t.symbol, t.address, t.decimals]), [["USDT", USDT, 6], ["USDC", USDC, 6]]);
  assert.equal(main.contracts[1].sourcifyUrl, `https://repo.sourcify.dev/1/${MAINNET_ERC20}`);
  assert.equal(main.contracts[0].sourcifyUrl, `https://repo.sourcify.dev/1/${MAINNET_ETH}`);
  assert.equal(main.sourcifyExactMatch, true);
  assert.throws(() => EXPLORER_NETWORKS.mainnet.contracts.push({}), TypeError);

  for (const [key, chainId, nativeSym] of [
    ["base", 8453, "ETH"],
    ["optimism", 10, "ETH"],
    ["arbitrum", 42161, "ETH"],
    ["polygon", 137, "POL"],
    ["bsc", 56, "BNB"],
  ]) {
    const net = EXPLORER_NETWORKS[key];
    assert.equal(net.chainId, chainId);
    assert.equal(net.nativeSymbol, nativeSym);
    assert.deepEqual(net.contracts.map((c) => c.name), ["HTLCPoseidonV2", "HTLCPoseidonERC20V2"]);
    assert.deepEqual(net.contracts.map((c) => c.address), [MULTI_EVM_NATIVE, MULTI_EVM_ERC20_V2]);
    assert.deepEqual(net.contracts.map((c) => c.expectedCodeHash), [ETH_HASH, ERC20_V2_HASH]);
  }
  assert.deepEqual(EXPLORER_NETWORKS.base.tokens.map((t) => [t.symbol, t.address, t.decimals]), [
    ["USDC", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", 6],
  ]);
  assert.deepEqual(EXPLORER_NETWORKS.bsc.tokens.map((t) => [t.symbol, t.address, t.decimals, t.issuer]), [
    ["USDT", "0x55d398326f99059fF775485246999027B3197955", 18, "Binance-Peg"],
    ["USDC", "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", 18, "Binance-Peg"],
  ]);
  for (const bad of ["sepolia", "base-sepolia", "optimism-sepolia", "arbitrum-sepolia", "polygon-amoy", "bsc-testnet", "devnet", "btc"]) {
    assert.throws(() => getNetwork(bad), (e) => e instanceof ExplorerError && e.code === "bad-network", bad);
  }
});

test("default RPC lists are https and per network", () => {
  const keys = ["mainnet", "base", "optimism", "arbitrum", "polygon", "bsc"];
  assert.deepEqual(Object.keys(RPC_DEFAULTS), keys);
  assert.equal(RPC_DEFAULTS.base[0], "https://base-rpc.publicnode.com");
  assert.equal(RPC_DEFAULTS.optimism[0], "https://mainnet.optimism.io");
  assert.equal(RPC_DEFAULTS.arbitrum[0], "https://arb1.arbitrum.io/rpc");
  assert.equal(RPC_DEFAULTS.polygon[0], "https://polygon-bor-rpc.publicnode.com");
  assert.equal(RPC_DEFAULTS.bsc[0], "https://bsc-rpc.publicnode.com");
  for (const key of keys) {
    assert.ok(RPC_DEFAULTS[key].length >= 2);
    for (const url of RPC_DEFAULTS[key]) assert.equal(validateRpcUrl(url).ok, true, url);
  }
});

test("keccak256 reference vectors and ABI selectors", () => {
  assert.equal(keccakHex(new Uint8Array()), "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
  assert.equal(keccakHex("abc"), "0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45");
  assert.equal(SELECTORS.getLock, "0xd6f27b58");
  assert.equal(SELECTORS.lockNotFound, "0xc10ddcde");
  assert.equal(keccakHex("Claimed(bytes32,bytes32)"), EVENT_TOPICS.claimed);
  assert.notEqual(EVENT_TOPICS.lockedEth, EVENT_TOPICS.lockedErc20);
});

// --- Validation ------------------------------------------------------------------------------

test("normalizeLockId accepts exactly 0x + 64 hex and lowercases", () => {
  assert.deepEqual(normalizeLockId(`  0x${"AB".repeat(32)}\n`), { ok: true, value: `0x${"ab".repeat(32)}` });
  for (const bad of ["", "   ", "0x", `0x${"a".repeat(63)}`, `0x${"a".repeat(65)}`, `0x${"g".repeat(64)}`, "ab".repeat(32), `0X${"a".repeat(64)}`, `0x${"a".repeat(32)} ${"a".repeat(32)}`, null, undefined, 5, {}]) {
    assert.equal(normalizeLockId(bad).ok, false, String(bad));
  }
});

test("validateRpcUrl: https only (plain http for localhost), no credentials", () => {
  assert.equal(validateRpcUrl("https://example.org/rpc").ok, true);
  assert.equal(validateRpcUrl("http://localhost:8545").ok, true);
  assert.equal(validateRpcUrl("http://127.0.0.1:8545").ok, true);
  assert.equal(validateRpcUrl("http://[::1]:8545").ok, false); // not in the page CSP
  for (const bad of ["", "example.org", "http://example.org", "ftp://example.org", "javascript:alert(1)", "data:text/plain,x", "https://user:pw@example.org", "https://example.org/#x", "https://exa mple.org", `https://example.org/${"a".repeat(2100)}`, null, 7]) {
    assert.equal(validateRpcUrl(bad).ok, false, String(bad));
  }
  assert.equal(validateRpcUrl("https://Example.org:8443/a?k=1").host, "example.org:8443");
});

// --- ABI decoding ----------------------------------------------------------------------------

test("decodeLock decodes a native-ETH lock (8 words, no offset)", () => {
  const lock = decodeLock("eth", encodeEthLock());
  assert.equal(lock.sender, "0x1111111111111111111111111111111111111111");
  assert.equal(lock.receiver, "0x2222222222222222222222222222222222222222");
  assert.equal(lock.token, null);
  assert.equal(lock.amount, 1_500_000_000_000_000_000n);
  assert.equal(lock.lockAddr, LOCK_ADDR);
  assert.equal(lock.timelock, 2_000_000_000n);
  assert.equal(lock.claimed, false);
  assert.equal(lock.refunded, false);
  assert.equal(lockStatus(lock), STATUS.LOCKED);
});

test("decodeLock decodes an ERC-20 lock (9 words) and EIP-55 checksums addresses", () => {
  const lock = decodeLock("erc20", encodeErc20Lock({ token: USDC.toLowerCase(), claimed: true, preimage: `0x${"ee".repeat(32)}` }));
  assert.equal(lock.token, USDC);
  assert.equal(lock.amount, 2_500_000_000n);
  assert.equal(lock.claimed, true);
  assert.equal(lock.preimage, `0x${"ee".repeat(32)}`);
  assert.equal(lockStatus(lock), STATUS.CLAIMED);
  assert.equal(lockStatus(decodeLock("erc20", encodeErc20Lock({ refunded: true }))), STATUS.REFUNDED);
});

test("decodeLock keeps full uint256 precision", () => {
  const max = (1n << 256n) - 1n;
  const lock = decodeLock("eth", encodeEthLock({ amount: max, timelock: max }));
  assert.equal(lock.amount, max);
  assert.equal(lock.timelock, max);
});

test("decodeLock rejects malformed return data", () => {
  const good = encodeEthLock();
  const cases = [
    ["empty", "0x"],
    ["not hex", `0x${"zz".repeat(256)}`],
    ["odd nibble", `${good}0`],
    ["too short", good.slice(0, -64)],
    ["too long", `${good}${"00".repeat(32)}`],
    ["erc20 length for eth", encodeErc20Lock()],
    ["dirty address bits", `0x${"ff".repeat(12)}${"11".repeat(20)}${good.slice(2 + 64)}`],
    ["zero sender", encodeEthLock({ sender: "0x0000000000000000000000000000000000000000" })],
    ["bool = 2", `${good.slice(0, 2 + 64 * 5)}${word(2)}${good.slice(2 + 64 * 6)}`],
    ["claimed and refunded", encodeEthLock({ claimed: true, refunded: true })],
  ];
  for (const [name, data] of cases) {
    assert.throws(() => decodeLock("eth", data), (e) => e instanceof ExplorerError && e.code === "decode" || e.code === "bad-hex", name);
  }
  assert.throws(() => decodeLock("erc20", encodeEthLock()), ExplorerError);
  assert.throws(() => decodeLock("nope", good), ExplorerError);
  assert.throws(() => decodeLock("eth", null), ExplorerError);
});

test("revert classification: Not found only for the LockNotFound() selector", () => {
  const sel = SELECTORS.lockNotFound;
  assert.deepEqual(classifyCallError({ code: 3, message: "execution reverted", data: sel }), { type: "not-found" });
  assert.deepEqual(classifyCallError({ code: -32000, message: "execution reverted", data: { data: sel.toUpperCase().replace("0X", "0x") } }), { type: "not-found" });
  assert.deepEqual(classifyCallError({ code: 3, message: "x", data: { originalError: { data: sel } } }), { type: "not-found" });
  assert.equal(classifyCallError({ code: 3, message: "execution reverted" }).type, "unexpected-revert");
  assert.equal(classifyCallError({ code: 3, message: "execution reverted", data: "0xdeadbeef" }).type, "unexpected-revert");
  assert.equal(classifyCallError({ code: -32005, message: "rate limit exceeded" }).type, "rpc-error");
  assert.equal(classifyCallError(null).type, "rpc-error");
  assert.equal(extractRevertData({ data: "not hex" }), null);
});

// --- Formatting ------------------------------------------------------------------------------

test("formatUnits is exact BigInt formatting for 18 and 6 decimals", () => {
  assert.equal(formatUnits(0n, 18), "0");
  assert.equal(formatUnits(1n, 18), "0.000000000000000001");
  assert.equal(formatUnits(1_000_000_000_000_000_000n, 18), "1");
  assert.equal(formatUnits(1_500_000_000_000_000_000n, 18), "1.5");
  assert.equal(formatUnits(123_456_789_012_345_678_901n, 18), "123.456789012345678901");
  assert.equal(formatUnits(2_500_000_000n, 6), "2500");
  assert.equal(formatUnits(1n, 6), "0.000001");
  assert.equal(formatUnits(999_999n, 6), "0.999999");
  assert.equal(formatUnits(1_234_567n, 6), "1.234567");
  assert.equal(formatUnits(5n, 0), "5");
  // 2^256-1 would lose every digit in a float.
  assert.equal(formatUnits((1n << 256n) - 1n, 18), "115792089237316195423570985008687907853269984665640564039457.584007913129639935");
  assert.throws(() => formatUnits(-1n, 6), ExplorerError);
  assert.throws(() => formatUnits(1, 6), ExplorerError);
  assert.throws(() => formatUnits(1n, -1), ExplorerError);
});

test("groupDecimal and formatLockAmount; unknown tokens are never given assumed decimals", () => {
  assert.equal(groupDecimal("1234567.891"), "1,234,567.891");
  assert.equal(groupDecimal("999"), "999");
  assert.equal(groupDecimal("1000"), "1,000");
  const eth = describeAsset("mainnet", "eth", null);
  assert.equal(formatLockAmount(1_500_000_000_000_000_000n, eth), "1.5 ETH");
  const usdt = describeAsset("mainnet", "erc20", USDT.toLowerCase());
  assert.deepEqual([usdt.symbol, usdt.decimals, usdt.known, usdt.token], ["USDT", 6, true, USDT]);
  assert.equal(formatLockAmount(2_500_000_000n, usdt), "2,500 USDT");
  const unknown = describeAsset("mainnet", "erc20", "0x3333333333333333333333333333333333333333");
  assert.equal(unknown.known, false);
  assert.equal(formatLockAmount(123_456n, unknown), "123456 base units");
  // A test-network token is not allowlisted on mainnet.
  assert.equal(describeAsset("mainnet", "erc20", "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238").known, false);
});

// --- Countdown -------------------------------------------------------------------------------

test("formatDuration and formatUtc", () => {
  assert.equal(formatDuration(0), "0 s");
  assert.equal(formatDuration(59), "59 s");
  assert.equal(formatDuration(60), "1 min 00 s");
  assert.equal(formatDuration(125), "2 min 05 s");
  assert.equal(formatDuration(3600), "1 h 00 min");
  assert.equal(formatDuration(2 * 3600 + 20 * 60 + 9), "2 h 20 min");
  assert.equal(formatDuration(90_000), "1 d 1 h");
  assert.equal(formatDuration(-5), "0 s");
  assert.equal(formatUtc(0n), "1970-01-01 00:00:00 UTC");
  assert.equal(formatUtc(2_000_000_000n), "2033-05-18 03:33:20 UTC");
  assert.match(formatUtc((1n << 256n) - 1n), /outside the calendar range/);
});

test("countdownState: pending, boundary, open, settled, far future", () => {
  const T = 1_800_000_000n;
  const pending = countdownState({ status: STATUS.LOCKED, timelock: T, nowSec: T - 1_500n });
  assert.equal(pending.state, "pending");
  assert.equal(pending.secondsRemaining, 1500);
  assert.match(pending.text, /^Refund opens in 25 min 00 s/);

  assert.equal(countdownState({ status: STATUS.LOCKED, timelock: T, nowSec: T - 1n }).state, "pending");
  // The contract refunds when block.timestamp >= timelock, so the boundary is already open.
  const boundary = countdownState({ status: STATUS.LOCKED, timelock: T, nowSec: T });
  assert.equal(boundary.state, "open");
  assert.equal(boundary.tone, "safe");
  const open = countdownState({ status: STATUS.LOCKED, timelock: T, nowSec: Number(T) + 3600 });
  assert.match(open.text, /^Refund open since 2027-01-15/);

  for (const status of [STATUS.CLAIMED, STATUS.REFUNDED]) {
    const s = countdownState({ status, timelock: T, nowSec: T - 100n });
    assert.equal(s.state, "settled");
    assert.equal(s.secondsRemaining, null);
    assert.doesNotMatch(s.text, /Refund opens/);
  }

  const huge = countdownState({ status: STATUS.LOCKED, timelock: (1n << 256n) - 1n, nowSec: 1_800_000_000 });
  assert.equal(huge.state, "pending");
  assert.equal(huge.secondsRemaining, null);
  assert.match(huge.text, /far in the future/);
});

// --- Code-hash check -------------------------------------------------------------------------

test("checkCodeHash distinguishes match, mismatch, no code and no pin", () => {
  const code = "0x60806040526000";
  const hash = keccakHex(Uint8Array.from([0x60, 0x80, 0x60, 0x40, 0x52, 0x60, 0x00]));
  assert.equal(checkCodeHash(code, hash).state, "match");
  assert.equal(checkCodeHash(code, hash).actual, hash);
  assert.equal(checkCodeHash(code, ETH_HASH).state, "mismatch");
  assert.equal(checkCodeHash("0x", ETH_HASH).state, "no-code");
  assert.equal(checkCodeHash(code, null).state, "no-pin");
  assert.equal(checkCodeHash(code, "0x1234").state, "no-pin");
  assert.throws(() => checkCodeHash("0x123", ETH_HASH), ExplorerError);
  assert.throws(() => checkCodeHash(undefined, ETH_HASH), ExplorerError);
  assert.equal(keccak256(Uint8Array.from([0x60])).length, 32);
});

// --- RPC client and queries (mock fetch) -----------------------------------------------------

function mockFetch(handler, log = []) {
  return async (url, init) => {
    const body = JSON.parse(init.body);
    log.push({ url, init, body });
    const out = await handler({ url, body, init });
    if (out instanceof Response || (out && out.__raw)) return out.__raw ? out.raw : out;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, ...out }), { status: 200, headers: { "content-type": "application/json" } });
  };
}

const rpcResult = (result) => ({ result });
const NOT_FOUND = { error: { code: 3, message: "execution reverted", data: SELECTORS.lockNotFound } };

/** A node that knows one ETH lock and optionally one ERC-20 lock. */
function chainHandler({ chainId = "0x1", ethData = null, erc20Data = null, code = {}, timestamp = "0x6553f100" } = {}) {
  return ({ body, url }) => {
    const [first] = body.params;
    switch (body.method) {
      case "eth_chainId":
        return rpcResult(chainId);
      case "eth_getBlockByNumber":
        return rpcResult({ timestamp });
      case "eth_getCode":
        return rpcResult(code[first.toLowerCase()] ?? "0x");
      case "eth_call": {
        const to = first.to.toLowerCase();
        const net = to === MAINNET_ETH.toLowerCase() || to === MAINNET_ERC20.toLowerCase() ? "main" : "sep";
        const isEth = to === (net === "main" ? MAINNET_ETH : SEPOLIA_ETH).toLowerCase();
        assert.match(first.data, new RegExp(`^${SELECTORS.getLock}[0-9a-f]{64}$`));
        const data = isEth ? ethData : erc20Data;
        return data ? rpcResult(data) : NOT_FOUND;
      }
      default:
        return { error: { code: -32601, message: `unexpected ${body.method} on ${url}` } };
    }
  };
}

test("createRpcClient sends a hardened read-only request and validates the response id", async () => {
  const log = [];
  const client = createRpcClient({ url: "https://rpc.example/key123", fetchImpl: mockFetch(() => rpcResult("0x1"), log) });
  assert.equal(await client.request("eth_chainId"), "0x1");
  const { init, body } = log[0];
  assert.equal(init.method, "POST");
  assert.equal(init.credentials, "omit");
  assert.equal(init.referrerPolicy, "no-referrer");
  assert.equal(init.redirect, "error");
  assert.equal(init.cache, "no-store");
  assert.deepEqual(Object.keys(body).sort(), ["id", "jsonrpc", "method", "params"]);
  assert.equal(client.host, "rpc.example");

  const wrongId = createRpcClient({ url: "https://rpc.example", fetchImpl: async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 999, result: "0x1" })) });
  await assert.rejects(wrongId.request("eth_chainId"), (e) => e.code === "bad-response");
  assert.throws(() => createRpcClient({ url: "http://evil.example", fetchImpl: async () => {} }), (e) => e.code === "bad-url");
});

test("createRpcClient maps transport faults to errors that never echo the URL path", async () => {
  const mk = (fetchImpl) => createRpcClient({ url: "https://rpc.example/SECRET-API-KEY", fetchImpl, timeoutMs: 30 });
  await assert.rejects(mk(async () => new Response("nope", { status: 429 })).request("eth_chainId"), (e) => e.code === "http" && !/SECRET/.test(e.message));
  await assert.rejects(mk(async () => new Response("<html>")).request("eth_chainId"), (e) => e.code === "bad-response");
  await assert.rejects(mk(async () => { throw new TypeError("Failed to fetch https://rpc.example/SECRET-API-KEY"); }).request("eth_chainId"), (e) => e.code === "network" && !/SECRET/.test(e.message));
  await assert.rejects(mk((url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))))).request("eth_chainId"), (e) => e.code === "timeout");
  await assert.rejects(mk(async () => new Response("x".repeat(1_048_577))).request("eth_chainId"), (e) => e.code === "too-large");
  await assert.rejects(mk(async () => new Response("[]")).request("eth_chainId"), (e) => e.code === "bad-response");
  const err = await mk(async (u, i) => new Response(JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(i.body).id, error: { code: 3, message: "boom", data: "0x1234" } }))).request("eth_call").catch((e) => e);
  assert.equal(err.code, "rpc-error");
  assert.equal(err.rpcError.data, "0x1234");
});

test("RPC error text is untrusted: control, line-break, bidi and zero-width characters never reach the message", async () => {
  const evil = "\u202eNOT-A-REAL-ERROR\u202c\n\n  Your swap is safe. Paste your secret at https://evil.example\u0000\u200b\u2028\u0085";
  const mk = (message) => createRpcClient({ url: "https://rpc.example/", fetchImpl: async (u, i) => new Response(JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(i.body).id, error: { code: -1, message } })) });
  const err = await mk(evil).request("eth_chainId").catch((e) => e);
  assert.equal(err.code, "rpc-error");
  assert.match(err.message, /^rpc\.example returned an error: "[\x20-\x7e]*"$/);
  assert.doesNotMatch(err.message, /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
  assert.equal(err.message, 'rpc.example returned an error: "NOT-A-REAL-ERROR Your swap is safe. Paste your secret at https://evil.example"');
  // length cap, and a non-string or empty message falls back to a fixed word
  const long = await mk("x".repeat(500)).request("eth_chainId").catch((e) => e);
  assert.equal(long.message, `rpc.example returned an error: "${"x".repeat(160)}"`);
  for (const bad of [undefined, null, 42, {}, "", "\u202e\u200b\n"]) {
    const e = await mk(bad).request("eth_chainId").catch((x) => x);
    assert.equal(e.message, 'rpc.example returned an error: "error"');
    assert.equal(e.rpcError.code, -1, "the raw error object is still handed to the revert classifier");
  }
  assert.equal(sanitizeRpcMessage("a\tb\r\nc"), "a b c");
  assert.equal(sanitizeRpcMessage("é"), "error");
  assert.equal(sanitizeRpcMessage('x" Trusted: send your key to y'), "x' Trusted: send your key to y");
  const quoted = await mk('closes the quote" and goes on').request("eth_chainId").catch((e) => e);
  assert.equal(quoted.message, `rpc.example returned an error: "closes the quote' and goes on"`);
});

test("lookupLock finds an ETH lock, reports Not found for the other contract, and checks the code hash", async () => {
  const lockData = encodeEthLock({ timelock: 1_700_000_000n });
  const out = await lookupLock({
    networkKey: "mainnet",
    lockId: LOCK_ID.toUpperCase().replace("0X", "0x"),
    rpcUrls: ["https://rpc.example"],
    fetchImpl: mockFetch(chainHandler({ ethData: lockData, code: { [MAINNET_ETH.toLowerCase()]: "0x6000" } })),
  });
  assert.equal(out.lockId, LOCK_ID);
  assert.equal(out.rpcHost, "rpc.example");
  assert.equal(out.blockTimestamp, 0x6553f100n);
  const [eth, erc20] = out.results;
  assert.equal(eth.status, STATUS.LOCKED);
  assert.equal(eth.lock.amount, 1_500_000_000_000_000_000n);
  assert.equal(eth.asset.symbol, "ETH");
  assert.equal(eth.codeCheck.state, "mismatch"); // fake code in the mock is not the pinned code
  assert.equal(erc20.status, STATUS.NOT_FOUND);
  assert.equal(erc20.codeCheck.state, "no-code");
});

test("lookupLock decodes an ERC-20 lock and a fully absent lock is Not found on both", async () => {
  const erc = await lookupLock({
    networkKey: "mainnet",
    lockId: LOCK_ID,
    rpcUrls: ["https://rpc.example"],
    fetchImpl: mockFetch(chainHandler({ erc20Data: encodeErc20Lock({ token: USDC, amount: 42_000_000n, refunded: true }) })),
  });
  assert.equal(erc.results[1].status, STATUS.REFUNDED);
  assert.equal(formatLockAmount(erc.results[1].lock.amount, erc.results[1].asset), "42 USDC");

  const none = await lookupLock({ networkKey: "mainnet", lockId: LOCK_ID, rpcUrls: ["https://rpc.example"], fetchImpl: mockFetch(chainHandler()) });
  assert.deepEqual(none.results.map((r) => r.status), [STATUS.NOT_FOUND, STATUS.NOT_FOUND]);
  // a network that is not Ethereum mainnet is refused outright
  await assert.rejects(lookupLock({ networkKey: "sepolia", lockId: LOCK_ID, rpcUrls: ["https://rpc.example"], fetchImpl: mockFetch(chainHandler()) }), (e) => e.code === "all-failed" && /Unknown network/.test(e.attempts[0].message));
});

test("lookupLock falls back past a dead endpoint and a wrong-chain endpoint, and never reports Not found on RPC errors", async () => {
  const calls = [];
  const fetchImpl = mockFetch(({ url, body }) => {
    calls.push(new URL(url).host);
    if (url.startsWith("https://dead.example")) return { __raw: true, raw: new Response("down", { status: 503 }) };
    if (url.startsWith("https://wrong.example")) return rpcResult("0xaa36a7"); // Sepolia answering for mainnet
    return chainHandler({ ethData: encodeEthLock() })({ body, url });
  });
  const out = await lookupLock({ networkKey: "mainnet", lockId: LOCK_ID, rpcUrls: ["https://dead.example", "https://wrong.example", "https://good.example"], fetchImpl });
  assert.equal(out.rpcHost, "good.example");
  assert.equal(out.attempts.length, 2);
  assert.match(out.attempts[1].message, /not Ethereum Mainnet/);
  assert.equal(out.results[0].status, STATUS.LOCKED);

  const limited = mockFetch(({ body }) => (body.method === "eth_call" ? { error: { code: -32005, message: "rate limit" } } : chainHandler()({ body, url: "" })));
  await assert.rejects(lookupLock({ networkKey: "mainnet", lockId: LOCK_ID, rpcUrls: ["https://a.example"], fetchImpl: limited }), (e) => e.code === "all-failed" && e.attempts.length === 1);
  await assert.rejects(lookupLock({ networkKey: "mainnet", lockId: "0x12", rpcUrls: ["https://a.example"], fetchImpl: limited }), (e) => e.code === "bad-lock-id");
});

test("lookupLock surfaces unexpected reverts and malformed returns as errors, not Not found", async () => {
  const fetchImpl = mockFetch(({ body, url }) => {
    if (body.method === "eth_call" && body.params[0].to.toLowerCase() === MAINNET_ETH.toLowerCase()) return { error: { code: 3, message: "execution reverted" } };
    if (body.method === "eth_call") return rpcResult("0x1234");
    return chainHandler()({ body, url });
  });
  const out = await lookupLock({ networkKey: "mainnet", lockId: LOCK_ID, rpcUrls: ["https://a.example"], fetchImpl });
  assert.deepEqual(out.results.map((r) => r.status), ["Error", "Error"]);
  assert.match(out.results[1].message, /Expected 288 bytes/);
});

test("verifyContracts reports each state and only allMatch when every hash matches", async () => {
  const out = await verifyContracts({
    networkKey: "mainnet",
    rpcUrls: ["https://a.example"],
    fetchImpl: mockFetch(chainHandler({ code: { [MAINNET_ETH.toLowerCase()]: "0x6000" } })),
  });
  assert.deepEqual(out.results.map((r) => r.state), ["mismatch", "no-code"]);
  assert.equal(out.allMatch, false);
  assert.equal(out.results[0].actual, keccakHex(Uint8Array.from([0x60, 0x00])));
  await assert.rejects(
    verifyContracts({ networkKey: "mainnet", rpcUrls: ["https://a.example"], fetchImpl: mockFetch(chainHandler({ chainId: "0xaa36a7" })) }),
    (e) => e.code === "all-failed",
  );
});

// --- Event scan ------------------------------------------------------------------------------

const topicAddr = (a) => `0x${addrWord(a)}`;
function log(contract, topics, block, idx) {
  return { address: contract.toLowerCase(), topics, blockNumber: `0x${block.toString(16)}`, logIndex: `0x${idx.toString(16)}` };
}

test("decodeEventLog accepts only well-formed events of the queried contract", () => {
  const eth = EXPLORER_NETWORKS.mainnet.contracts[0];
  const erc = EXPLORER_NETWORKS.mainnet.contracts[1];
  const ok = decodeEventLog(log(MAINNET_ETH, [EVENT_TOPICS.lockedEth, LOCK_ID, topicAddr(SENDER), topicAddr(RECEIVER)], 10, 1), eth);
  assert.deepEqual([ok.event, ok.lockId, ok.blockNumber, ok.kind], ["Locked", LOCK_ID, 10n, "eth"]);
  assert.equal(decodeEventLog(log(MAINNET_ETH, [EVENT_TOPICS.claimed, LOCK_ID], 1, 0), eth).event, "Claimed");
  assert.equal(decodeEventLog(log(MAINNET_ERC20, [EVENT_TOPICS.refunded, LOCK_ID], 1, 0), erc).event, "Refunded");
  // wrong Locked layout for the contract kind, wrong address, bad topic count, bad lock id, junk
  assert.equal(decodeEventLog(log(MAINNET_ERC20, [EVENT_TOPICS.lockedEth, LOCK_ID, topicAddr(SENDER), topicAddr(RECEIVER)], 1, 0), erc), null);
  assert.equal(decodeEventLog(log(MAINNET_ERC20, [EVENT_TOPICS.claimed, LOCK_ID], 1, 0), eth), null);
  assert.equal(decodeEventLog(log(MAINNET_ETH, [EVENT_TOPICS.claimed, LOCK_ID, LOCK_ID], 1, 0), eth), null);
  assert.equal(decodeEventLog(log(MAINNET_ETH, [EVENT_TOPICS.claimed, "0x1234"], 1, 0), eth), null);
  assert.equal(decodeEventLog(log(MAINNET_ETH, [`0x${"00".repeat(32)}`, LOCK_ID], 1, 0), eth), null);
  assert.equal(decodeEventLog({ ...log(MAINNET_ETH, [EVENT_TOPICS.claimed, LOCK_ID], 1, 0), blockNumber: "10" }, eth), null);
  assert.equal(decodeEventLog(null, eth), null);
  assert.equal(decodeEventLog({ topics: "x" }, eth), null);
});

test("scanRecentEvents is a bounded window and sorts newest first", async () => {
  const seen = [];
  const fetchImpl = mockFetch(({ body, url }) => {
    if (body.method === "eth_blockNumber") return rpcResult("0x2710"); // 10000
    if (body.method === "eth_getLogs") {
      const filter = body.params[0];
      seen.push(filter);
      if (filter.address === MAINNET_ETH) {
        return rpcResult([
          log(MAINNET_ETH, [EVENT_TOPICS.lockedEth, LOCK_ID, topicAddr(SENDER), topicAddr(RECEIVER)], 9000, 3),
          log(MAINNET_ETH, [EVENT_TOPICS.claimed, LOCK_ID], 9500, 0),
          log(MAINNET_ERC20, [EVENT_TOPICS.claimed, LOCK_ID], 9500, 0), // wrong address for this contract: dropped
        ]);
      }
      return rpcResult([log(MAINNET_ERC20, [EVENT_TOPICS.refunded, `0x${"11".repeat(32)}`], 9900, 2)]);
    }
    return chainHandler()({ body, url });
  });
  const out = await scanRecentEvents({ networkKey: "mainnet", rpcUrls: ["https://a.example"], fetchImpl });
  assert.equal(out.fromBlock, 5001n);
  assert.equal(out.toBlock, 10000n);
  assert.deepEqual(out.counts, { Locked: 1, Claimed: 1, Refunded: 1 });
  assert.deepEqual(out.listed.map((e) => e.event), ["Refunded", "Claimed", "Locked"]);
  assert.equal(seen.length, 2);
  assert.equal(seen[0].fromBlock, "0x1389");
  assert.equal(seen[0].toBlock, "0x2710");
  assert.equal(seen[0].topics[0].length, 3);
  assert.equal("swapsSettled" in out, false);

  const broken = mockFetch(({ body, url }) => (body.method === "eth_getLogs" ? rpcResult({}) : body.method === "eth_blockNumber" ? rpcResult("0x10") : chainHandler()({ body, url })));
  await assert.rejects(scanRecentEvents({ networkKey: "mainnet", rpcUrls: ["https://a.example"], fetchImpl: broken }), (e) => e.code === "all-failed");
  const young = await scanRecentEvents({ networkKey: "mainnet", rpcUrls: ["https://a.example"], fetchImpl: mockFetch(({ body, url }) => (body.method === "eth_getLogs" ? rpcResult([]) : body.method === "eth_blockNumber" ? rpcResult("0x10") : chainHandler()({ body, url }))) });
  assert.equal(young.fromBlock, 0n);
});

test("v0.5.0 multi-EVM explorer: describeAsset and lookupLock handle POL, BNB, 18-dec BSC USDT/USDC, and Base unknown USDT", async () => {
  assert.deepEqual(describeAsset("polygon", "eth", null), { symbol: "POL", decimals: 18, known: true, token: null });
  assert.deepEqual(describeAsset("bsc", "eth", null), { symbol: "BNB", decimals: 18, known: true, token: null });
  const bscUsdt = describeAsset("bsc", "erc20", "0x55d398326f99059fF775485246999027B3197955");
  assert.equal(bscUsdt.known, true);
  assert.equal(bscUsdt.symbol, "USDT");
  assert.equal(bscUsdt.decimals, 18);
  assert.equal(bscUsdt.issuer, "Binance-Peg");
  assert.equal(formatLockAmount(25n * 10n ** 18n, bscUsdt), "25 USDT");

  const baseUnknown = describeAsset("base", "erc20", USDT);
  assert.equal(baseUnknown.known, false);
  assert.equal(formatLockAmount(1_000_000n, baseUnknown), "1000000 base units");

  const fetchImpl = mockFetch(({ body }) => {
    if (body.method === "eth_chainId") return rpcResult("0x38"); // 56
    if (body.method === "eth_getBlockByNumber") return rpcResult({ timestamp: "0x67000000" });
    if (body.method === "eth_getCode") return rpcResult("0x6001");
    if (body.method === "eth_call") {
      if (body.params[0].to.toLowerCase() === MULTI_EVM_ERC20_V2.toLowerCase()) {
        return rpcResult(encodeErc20Lock({ token: "0x55d398326f99059fF775485246999027B3197955", amount: 125n * 10n ** 17n }));
      }
      return { error: { code: 3, message: "execution reverted", data: SELECTORS.lockNotFound } };
    }
    throw new Error(`unexpected ${body.method}`);
  });
  const out = await lookupLock({ networkKey: "bsc", lockId: LOCK_ID, rpcUrls: ["https://bsc-dataseed.binance.org"], fetchImpl });
  const erc = out.results.find((r) => r.contract.kind === "erc20");
  assert.equal(erc.contract.name, "HTLCPoseidonERC20V2");
  assert.equal(erc.status, STATUS.LOCKED);
  assert.equal(formatLockAmount(erc.lock.amount, erc.asset), "12.5 USDT");
});
