/**
 * No1d Swap Explorer: pure core (no DOM, no globals, no wallet).
 *
 * Read-only helpers for the Ethereum swap explorer page (explorer.html):
 *  - strict input validation (lockId, RPC URL),
 *  - ABI decoding of `getLock(bytes32)` for HTLCPoseidonV2 (native ETH) and
 *    HTLCPoseidonERC20 (USDT / USDC),
 *  - exact BigInt unit formatting (zero floating-point maths),
 *  - the refund countdown state machine,
 *  - runtime-code-hash checks against the pinned hashes,
 *  - a small JSON-RPC client (injectable fetch) and the read-only queries built on it.
 *
 * Nothing here signs, sends a transaction, or asks for a key. The only JSON-RPC methods
 * used are eth_chainId, eth_blockNumber, eth_getBlockByNumber, eth_call, eth_getCode and
 * eth_getLogs. Every value that comes back from an RPC is treated as untrusted data and
 * validated before it reaches the page.
 */

import {
  ASSET_SPECS,
  ERC20_HTLC_CODE_HASH,
  ERC20_V2_HTLC_CODE_HASH,
  ETH_HTLC_CODE_HASH,
  NETWORK_SPECS,
  keccak256,
  toChecksumAddress,
} from "./invite-codec.js";

// ---------------------------------------------------------------------------
// Pinned deployment data (single source: invite-codec.js, mirrored from README)
// ---------------------------------------------------------------------------

/** keccak256 of the HTLCPoseidonV2 runtime code. The contract has no constructor arguments and
 * no immutables, so the same runtime code can be checked live on every deployed EVM mainnet. */
export { ETH_HTLC_CODE_HASH, ERC20_HTLC_CODE_HASH, ERC20_V2_HTLC_CODE_HASH };

export const SOURCIFY_BASE = "https://repo.sourcify.dev";

export const RPC_DEFAULTS = Object.freeze({
  mainnet: Object.freeze([
    "https://ethereum-rpc.publicnode.com",
    "https://mainnet.gateway.tenderly.co",
  ]),
  base: Object.freeze([
    "https://base-rpc.publicnode.com",
    "https://base.gateway.tenderly.co",
  ]),
  optimism: Object.freeze([
    "https://mainnet.optimism.io",
    "https://optimism-rpc.publicnode.com",
  ]),
  arbitrum: Object.freeze([
    "https://arb1.arbitrum.io/rpc",
    "https://arbitrum.gateway.tenderly.co",
  ]),
  polygon: Object.freeze([
    "https://polygon-bor-rpc.publicnode.com",
    "https://polygon.gateway.tenderly.co",
  ]),
  bsc: Object.freeze([
    "https://bsc-rpc.publicnode.com",
    "https://bnb.gateway.tenderly.co",
  ]),
});

function buildNetwork(key) {
  const spec = NETWORK_SPECS[key];
  const assets = ASSET_SPECS[key];
  const nativeSymbol = spec.nativeAsset || "ETH";
  const isV1Erc20 = key === "mainnet";
  const erc20Symbols = ["USDT", "USDC"].filter((s) => Object.prototype.hasOwnProperty.call(assets, s));
  const tokens = Object.freeze(
    erc20Symbols.map((symbol) =>
      Object.freeze({
        symbol,
        address: assets[symbol].token,
        decimals: assets[symbol].decimals,
        issuer: assets[symbol].issuer,
      }),
    ),
  );
  const contracts = Object.freeze([
    Object.freeze({
      kind: "eth",
      name: "HTLCPoseidonV2",
      role: `Native ${nativeSymbol}`,
      address: spec.pinnedContract,
      expectedCodeHash: ETH_HTLC_CODE_HASH,
      sourcifyUrl: `${SOURCIFY_BASE}/${spec.chainId}/${spec.pinnedContract}`,
    }),
    Object.freeze({
      kind: "erc20",
      name: isV1Erc20 ? "HTLCPoseidonERC20" : "HTLCPoseidonERC20V2",
      role: erc20Symbols.join(" / "),
      address: spec.pinnedErc20Contract,
      expectedCodeHash: isV1Erc20 ? ERC20_HTLC_CODE_HASH : ERC20_V2_HTLC_CODE_HASH,
      sourcifyUrl: `${SOURCIFY_BASE}/${spec.chainId}/${spec.pinnedErc20Contract}`,
    }),
  ]);
  return Object.freeze({
    key,
    label: spec.label,
    chainId: spec.chainId,
    nativeSymbol,
    // README: Ethereum L1 contracts are Sourcify exact_match.
    sourcifyExactMatch: key === "mainnet",
    rpcDefaults: RPC_DEFAULTS[key],
    contracts,
    tokens,
  });
}

export const EXPLORER_NETWORKS = Object.freeze({
  mainnet: buildNetwork("mainnet"),
  base: buildNetwork("base"),
  optimism: buildNetwork("optimism"),
  arbitrum: buildNetwork("arbitrum"),
  polygon: buildNetwork("polygon"),
  bsc: buildNetwork("bsc"),
});

export function getNetwork(key) {
  if (typeof key !== "string" || !Object.hasOwn(EXPLORER_NETWORKS, key)) {
    throw new ExplorerError("bad-network", "Unknown network.");
  }
  return EXPLORER_NETWORKS[key];
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class ExplorerError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = "ExplorerError";
    this.code = code;
    Object.assign(this, extra);
  }
}

// ---------------------------------------------------------------------------
// Hex helpers and selectors
// ---------------------------------------------------------------------------

const HEX_RE = /^0x(?:[0-9a-fA-F]{2})*$/;
const LOCK_ID_RE = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const QUANTITY_RE = /^0x(?:0|[1-9a-fA-F][0-9a-fA-F]{0,63})$/;

export function isHexData(value) {
  return typeof value === "string" && HEX_RE.test(value);
}

export function hexToBytes(hex) {
  if (!isHexData(hex)) throw new ExplorerError("bad-hex", "Not valid hex data.");
  const out = new Uint8Array((hex.length - 2) / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(2 + i * 2, 4 + i * 2), 16);
  return out;
}

export function bytesToHex(bytes) {
  let out = "0x";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

export function keccakHex(input) {
  return bytesToHex(keccak256(input));
}

/** BigInt from a JSON-RPC hex quantity (`0x0`, `0x1a`); throws on anything else. */
export function parseQuantity(value) {
  if (typeof value !== "string" || !QUANTITY_RE.test(value)) {
    throw new ExplorerError("bad-quantity", "RPC returned a malformed quantity.");
  }
  return BigInt(value);
}

export const SELECTORS = Object.freeze({
  getLock: keccakHex("getLock(bytes32)").slice(0, 10),
  lockNotFound: keccakHex("LockNotFound()").slice(0, 10),
});

export const EVENT_TOPICS = Object.freeze({
  lockedEth: keccakHex("Locked(bytes32,address,address,uint256,bytes32,uint256)"),
  lockedErc20: keccakHex("Locked(bytes32,address,address,address,uint256,bytes32,uint256)"),
  claimed: keccakHex("Claimed(bytes32,bytes32)"),
  refunded: keccakHex("Refunded(bytes32)"),
});

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

/** @returns {{ok: true, value: string} | {ok: false, error: string}} */
export function normalizeLockId(input) {
  if (typeof input !== "string") return { ok: false, error: "Enter a lock ID." };
  const trimmed = input.trim();
  if (trimmed === "") return { ok: false, error: "Enter a lock ID." };
  if (!LOCK_ID_RE.test(trimmed)) {
    return { ok: false, error: "A lock ID is 0x followed by exactly 64 hex characters (32 bytes)." };
  }
  return { ok: true, value: trimmed.toLowerCase() };
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** https only, except plain http to the local machine for a node the user runs.
 * @returns {{ok: true, url: string, host: string} | {ok: false, error: string}} */
export function validateRpcUrl(input) {
  if (typeof input !== "string") return { ok: false, error: "Enter an RPC URL." };
  const text = input.trim();
  if (text === "") return { ok: false, error: "Enter an RPC URL." };
  if (text.length > 2048 || /\s/.test(text)) return { ok: false, error: "That is not a valid RPC URL." };
  let url;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, error: "That is not a valid RPC URL." };
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    return { ok: false, error: "The RPC URL must start with https:// (http:// only for localhost)." };
  }
  if (url.username || url.password) {
    return { ok: false, error: "Do not put credentials in the RPC URL." };
  }
  if (url.hash) return { ok: false, error: "That is not a valid RPC URL." };
  return { ok: true, url: url.href, host: url.host };
}

/** Host only; an RPC path may carry an API key, so it is never shown in messages. */
export function safeHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return "the RPC";
  }
}

// ---------------------------------------------------------------------------
// ABI decoding: getLock(bytes32) returns an all-static struct, so there is no offset word.
// ---------------------------------------------------------------------------

const LOCK_WORDS = Object.freeze({ eth: 8, erc20: 9 });
const ZERO_WORD = "0".repeat(64);

function wordAt(hex, index) {
  return hex.slice(2 + index * 64, 2 + (index + 1) * 64).toLowerCase();
}

function addressWord(word, field) {
  if (!/^0{24}[0-9a-f]{40}$/.test(word)) {
    throw new ExplorerError("decode", `The ${field} field is not a clean address.`);
  }
  return toChecksumAddress(`0x${word.slice(24)}`);
}

function boolWord(word, field) {
  if (word === ZERO_WORD) return false;
  if (word === `${"0".repeat(63)}1`) return true;
  throw new ExplorerError("decode", `The ${field} field is not a boolean.`);
}

/**
 * Decode the return data of getLock for the given contract kind.
 * @param {"eth"|"erc20"} kind
 * @param {string} returnData 0x-prefixed ABI return data
 */
export function decodeLock(kind, returnData) {
  if (!Object.hasOwn(LOCK_WORDS, kind)) throw new ExplorerError("decode", "Unknown contract kind.");
  if (typeof returnData !== "string" || returnData === "0x" || returnData === "") {
    throw new ExplorerError("decode", "The call returned no data (is there a contract at this address?).");
  }
  if (!isHexData(returnData)) throw new ExplorerError("decode", "The call returned malformed data.");
  const words = LOCK_WORDS[kind];
  if (returnData.length !== 2 + words * 64) {
    throw new ExplorerError("decode", `Expected ${words * 32} bytes, got ${(returnData.length - 2) / 2}.`);
  }
  let i = 0;
  const sender = addressWord(wordAt(returnData, i++), "sender");
  const receiver = addressWord(wordAt(returnData, i++), "receiver");
  const token = kind === "erc20" ? addressWord(wordAt(returnData, i++), "token") : null;
  const amount = BigInt(`0x${wordAt(returnData, i++)}`);
  const lockAddr = `0x${wordAt(returnData, i++)}`;
  const timelock = BigInt(`0x${wordAt(returnData, i++)}`);
  const claimed = boolWord(wordAt(returnData, i++), "claimed");
  const refunded = boolWord(wordAt(returnData, i++), "refunded");
  const preimage = `0x${wordAt(returnData, i++)}`;

  if (wordAt(returnData, 0) === ZERO_WORD) {
    throw new ExplorerError("decode", "The lock has no sender.");
  }
  if (claimed && refunded) {
    throw new ExplorerError("decode", "The lock is marked both claimed and refunded, which the contract cannot produce.");
  }
  return { sender, receiver, token, amount, lockAddr, timelock, claimed, refunded, preimage };
}

export const STATUS = Object.freeze({
  LOCKED: "Locked",
  CLAIMED: "Claimed",
  REFUNDED: "Refunded",
  NOT_FOUND: "Not found",
});

export function lockStatus(lock) {
  if (lock.claimed) return STATUS.CLAIMED;
  if (lock.refunded) return STATUS.REFUNDED;
  return STATUS.LOCKED;
}

/** Pull the revert data (if any) out of a JSON-RPC error object; providers differ. */
export function extractRevertData(rpcError) {
  if (!rpcError || typeof rpcError !== "object") return null;
  const candidates = [rpcError.data];
  if (rpcError.data && typeof rpcError.data === "object") {
    candidates.push(rpcError.data.data, rpcError.data.result, rpcError.data.originalError?.data);
  }
  for (const c of candidates) if (typeof c === "string" && isHexData(c)) return c.toLowerCase();
  return null;
}

function looksLikeRevert(rpcError) {
  if (!rpcError || typeof rpcError !== "object") return false;
  if (rpcError.code === 3) return true;
  return typeof rpcError.message === "string" && /revert/i.test(rpcError.message);
}

/** Classify a JSON-RPC error from eth_call getLock.
 * "not-found" only when the revert data is exactly the LockNotFound() selector. */
export function classifyCallError(rpcError) {
  if (!looksLikeRevert(rpcError)) return { type: "rpc-error" };
  const data = extractRevertData(rpcError);
  if (data === SELECTORS.lockNotFound) return { type: "not-found" };
  return { type: "unexpected-revert", data };
}

// ---------------------------------------------------------------------------
// Exact unit formatting (BigInt only)
// ---------------------------------------------------------------------------

/** Exact decimal string for `value` base units with `decimals` places. No float maths. */
export function formatUnits(value, decimals) {
  if (typeof value !== "bigint" || value < 0n) throw new ExplorerError("bad-amount", "Amount must be a non-negative BigInt.");
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 77) throw new ExplorerError("bad-amount", "Bad decimals.");
  const digits = value.toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const frac = digits.slice(digits.length - decimals).replace(/0+$/, "");
  return frac === "" ? whole : `${whole}.${frac}`;
}

/** Insert thousands separators into the whole part of an exact decimal string. */
export function groupDecimal(text) {
  const [whole, frac] = text.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return frac === undefined ? grouped : `${grouped}.${frac}`;
}

/**
 * What asset a decoded lock holds.
 * @returns {{symbol: string|null, decimals: number|null, known: boolean, token: string|null, issuer?: string|null}}
 */
export function describeAsset(networkKey, kind, token) {
  const net = getNetwork(networkKey);
  if (kind === "eth") return { symbol: net.nativeSymbol, decimals: 18, known: true, token: null };
  const lower = typeof token === "string" ? token.toLowerCase() : "";
  const hit = net.tokens.find((t) => t.address.toLowerCase() === lower);
  if (!hit) return { symbol: null, decimals: null, known: false, token };
  return { symbol: hit.symbol, decimals: hit.decimals, known: true, token: hit.address, issuer: hit.issuer };
}

/** Amount text for display. An unrecognised token is shown in raw base units, never guessed. */
export function formatLockAmount(amount, asset) {
  if (!asset.known) return `${amount.toString()} base units`;
  return `${groupDecimal(formatUnits(amount, asset.decimals))} ${asset.symbol}`;
}

// ---------------------------------------------------------------------------
// Time: countdown state machine
// ---------------------------------------------------------------------------

const MAX_DATE_SECONDS = 8_640_000_000_000n; // JS Date range limit, in seconds
const FAR_FUTURE_SECONDS = 10n ** 10n; // ~317 years

export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m > 0) return `${m} min ${String(sec).padStart(2, "0")} s`;
  return `${sec} s`;
}

/** "2026-12-02 14:03:00 UTC", or the raw number when outside the Date range. */
export function formatUtc(seconds) {
  const big = typeof seconds === "bigint" ? seconds : BigInt(seconds);
  if (big < 0n || big > MAX_DATE_SECONDS) return `${big.toString()} (Unix seconds, outside the calendar range)`;
  return new Date(Number(big) * 1000).toISOString().replace("T", " ").replace(".000Z", " UTC");
}

/**
 * Refund-countdown state for a lock. Pure function of its inputs.
 * The contract opens refund when `block.timestamp >= timelock` and closes claim at the same instant.
 * @param {{status: string, timelock: bigint, nowSec: number|bigint}} input
 * @returns {{state: "pending"|"open"|"settled", text: string, secondsRemaining: number|null, tone: "due"|"safe"|"neutral"}}
 */
export function countdownState({ status, timelock, nowSec }) {
  const now = typeof nowSec === "bigint" ? nowSec : BigInt(Math.floor(nowSec));
  const when = formatUtc(timelock);
  if (status === STATUS.CLAIMED || status === STATUS.REFUNDED) {
    return {
      state: "settled",
      text: `Settled (${status.toLowerCase()}). The timelock was ${when}.`,
      secondsRemaining: null,
      tone: "neutral",
    };
  }
  if (status !== STATUS.LOCKED) {
    return { state: "settled", text: "No timelock to show.", secondsRemaining: null, tone: "neutral" };
  }
  if (now < timelock) {
    const remaining = timelock - now;
    if (remaining > FAR_FUTURE_SECONDS) {
      return { state: "pending", text: `Refund opens at ${when}, far in the future.`, secondsRemaining: null, tone: "due" };
    }
    const secs = Number(remaining);
    return {
      state: "pending",
      text: `Refund opens in ${formatDuration(secs)} (${when}).`,
      secondsRemaining: secs,
      tone: "due",
    };
  }
  return { state: "open", text: `Refund open since ${when}.`, secondsRemaining: 0, tone: "safe" };
}

// ---------------------------------------------------------------------------
// Code-hash check
// ---------------------------------------------------------------------------

/**
 * Compare live runtime code to a pinned keccak256 hash.
 * states: "match" | "mismatch" | "no-code" | "no-pin"
 */
export function checkCodeHash(codeHex, expectedHash) {
  if (!isHexData(codeHex)) throw new ExplorerError("bad-code", "RPC returned malformed code.");
  if (codeHex === "0x") return { state: "no-code", actual: null, expected: expectedHash || null };
  const actual = keccakHex(hexToBytes(codeHex));
  if (typeof expectedHash !== "string" || !/^0x[0-9a-f]{64}$/.test(expectedHash)) {
    return { state: "no-pin", actual, expected: null };
  }
  return { state: actual === expectedHash.toLowerCase() ? "match" : "mismatch", actual, expected: expectedHash };
}

// ---------------------------------------------------------------------------
// JSON-RPC client (read-only; injectable fetch)
// ---------------------------------------------------------------------------

export const RPC_TIMEOUT_MS = 12_000;
export const RPC_MAX_BYTES = 1_048_576;
export const RPC_MESSAGE_MAX_CHARS = 160;

/**
 * Free text from an RPC node is untrusted (a node the visitor typed in can write anything). Before any of it is shown, keep printable
 * ASCII only (no control, line-break, bidi or zero-width character, no double quote so it cannot close the quotes around it), collapse runs of spaces, cap the length. Never empty.
 */
export function sanitizeRpcMessage(value, maxChars = RPC_MESSAGE_MAX_CHARS) {
  if (typeof value !== "string") return "error";
  const cleaned = value.replace(/[^\x20-\x7e]+/g, " ").replace(/"/g, "'").replace(/ {2,}/g, " ").trim().slice(0, maxChars).trim();
  return cleaned === "" ? "error" : cleaned;
}

async function readTextCapped(response, maxBytes) {
  const declared = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new ExplorerError("too-large", "The RPC response is too large.");
  }
  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          /* ignore */
        }
        throw new ExplorerError("too-large", "The RPC response is too large.");
      }
      chunks.push(value);
    }
    const all = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      all.set(c, off);
      off += c.byteLength;
    }
    return new TextDecoder().decode(all);
  }
  const text = await response.text();
  if (text.length > maxBytes) throw new ExplorerError("too-large", "The RPC response is too large.");
  return text;
}

/**
 * @param {{url: string, fetchImpl?: typeof fetch, timeoutMs?: number}} options
 * @returns {{url: string, host: string, request: (method: string, params?: unknown[]) => Promise<unknown>}}
 * `request` resolves to the JSON-RPC `result`, or throws ExplorerError("rpc-error", ..., {rpcError})
 * when the node returned an error object (callers may classify reverts), or other codes on transport faults.
 */
export function createRpcClient({ url, fetchImpl, timeoutMs = RPC_TIMEOUT_MS }) {
  const checked = validateRpcUrl(url);
  if (!checked.ok) throw new ExplorerError("bad-url", checked.error);
  const doFetch = fetchImpl || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
  if (!doFetch) throw new ExplorerError("no-fetch", "This browser cannot make network requests.");
  const host = checked.host;
  let nextId = 1;

  async function request(method, params = []) {
    const id = nextId++;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await doFetch(checked.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
        mode: "cors",
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
      });
      if (!response.ok) throw new ExplorerError("http", `${host} answered HTTP ${response.status}.`);
      const text = await readTextCapped(response, RPC_MAX_BYTES);
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        throw new ExplorerError("bad-response", `${host} did not return JSON.`);
      }
      if (!body || typeof body !== "object" || Array.isArray(body) || body.id !== id) {
        throw new ExplorerError("bad-response", `${host} returned an unexpected JSON-RPC response.`);
      }
      if (body.error !== undefined && body.error !== null) {
        const msg = sanitizeRpcMessage(body.error?.message);
        throw new ExplorerError("rpc-error", `${host} returned an error: "${msg}"`, { rpcError: body.error });
      }
      if (!Object.hasOwn(body, "result")) {
        throw new ExplorerError("bad-response", `${host} returned no result.`);
      }
      return body.result;
    } catch (err) {
      if (err instanceof ExplorerError) throw err;
      if (err && err.name === "AbortError") throw new ExplorerError("timeout", `${host} did not answer in time.`);
      throw new ExplorerError("network", `Could not reach ${host}.`);
    } finally {
      clearTimeout(timer);
    }
  }

  return { url: checked.url, host, request };
}

async function assertChain(client, network) {
  const raw = await client.request("eth_chainId");
  if (parseQuantity(raw) !== BigInt(network.chainId)) {
    throw new ExplorerError(
      "wrong-chain",
      `${client.host} is not ${network.label} (chain ID ${network.chainId}).`,
    );
  }
}

async function latestTimestamp(client) {
  const block = await client.request("eth_getBlockByNumber", ["latest", false]);
  if (!block || typeof block !== "object") throw new ExplorerError("bad-response", `${client.host} returned no block.`);
  return parseQuantity(block.timestamp);
}

/** Run `task(client)` against each URL in turn; first success wins. Remember why the others failed. */
async function withFallback(urls, fetchImpl, timeoutMs, task) {
  const attempts = [];
  for (const url of urls) {
    let client;
    try {
      client = createRpcClient({ url, fetchImpl, timeoutMs });
    } catch (err) {
      attempts.push({ host: safeHost(url), message: err.message });
      continue;
    }
    try {
      const value = await task(client);
      return { value, host: client.host, attempts };
    } catch (err) {
      if (!(err instanceof ExplorerError)) throw err;
      attempts.push({ host: client.host, message: err.message });
    }
  }
  throw new ExplorerError("all-failed", "No RPC endpoint could answer.", { attempts });
}

// ---------------------------------------------------------------------------
// Read-only queries
// ---------------------------------------------------------------------------

async function callGetLock(client, contract, lockId) {
  const data = `${SELECTORS.getLock}${lockId.slice(2)}`;
  try {
    const result = await client.request("eth_call", [{ to: contract.address, data }, "latest"]);
    return { type: "result", data: result };
  } catch (err) {
    if (err instanceof ExplorerError && err.code === "rpc-error") {
      const c = classifyCallError(err.rpcError);
      if (c.type === "not-found") return { type: "not-found" };
      if (c.type === "unexpected-revert") return { type: "unexpected-revert" };
    }
    throw err;
  }
}

/**
 * Look up one lock ID on both pinned contracts through one RPC endpoint.
 * Transport, chain-ID and malformed-response faults throw (so the caller can fall back to
 * the next endpoint); "Not found" is returned only for a LockNotFound() revert.
 */
export async function lookupLockOnClient({ client, networkKey, lockId }) {
  const network = getNetwork(networkKey);
  await assertChain(client, network);
  const [blockTimestamp, ...perContract] = await Promise.all([
    latestTimestamp(client),
    ...network.contracts.map(async (contract) => {
      const [call, code] = await Promise.all([
        callGetLock(client, contract, lockId),
        client.request("eth_getCode", [contract.address, "latest"]),
      ]);
      return { contract, call, code };
    }),
  ]);
  const results = perContract.map(({ contract, call, code }) => {
    const codeCheck = checkCodeHash(code, contract.expectedCodeHash);
    if (call.type === "not-found") {
      return { contract, status: STATUS.NOT_FOUND, codeCheck };
    }
    if (call.type === "unexpected-revert") {
      return { contract, status: "Error", message: "The contract reverted for an unrecognised reason.", codeCheck };
    }
    try {
      const lock = decodeLock(contract.kind, call.data);
      const asset = describeAsset(networkKey, contract.kind, lock.token);
      return { contract, status: lockStatus(lock), lock, asset, codeCheck };
    } catch (err) {
      if (!(err instanceof ExplorerError)) throw err;
      return { contract, status: "Error", message: err.message, codeCheck };
    }
  });
  return { blockTimestamp, results };
}

export async function lookupLock({ networkKey, lockId, rpcUrls, fetchImpl, timeoutMs }) {
  const checked = normalizeLockId(lockId);
  if (!checked.ok) throw new ExplorerError("bad-lock-id", checked.error);
  const { value, host, attempts } = await withFallback(rpcUrls, fetchImpl, timeoutMs, (client) =>
    lookupLockOnClient({ client, networkKey, lockId: checked.value }),
  );
  return { lockId: checked.value, rpcHost: host, attempts, ...value };
}

/** Live eth_getCode of every pinned contract, compared with its pinned hash. */
export async function verifyContracts({ networkKey, rpcUrls, fetchImpl, timeoutMs }) {
  const network = getNetwork(networkKey);
  const { value, host, attempts } = await withFallback(rpcUrls, fetchImpl, timeoutMs, async (client) => {
    await assertChain(client, network);
    return Promise.all(
      network.contracts.map(async (contract) => {
        const code = await client.request("eth_getCode", [contract.address, "latest"]);
        return { contract, ...checkCodeHash(code, contract.expectedCodeHash) };
      }),
    );
  });
  return { rpcHost: host, attempts, results: value, allMatch: value.every((r) => r.state === "match") };
}

// ---------------------------------------------------------------------------
// Opt-in recent-event scan (bounded window, never a total)
// ---------------------------------------------------------------------------

export const SCAN_LOOKBACK_BLOCKS = 5000n;
export const SCAN_MAX_LISTED = 40;

const EVENT_NAMES = new Map([
  [EVENT_TOPICS.lockedEth, "Locked"],
  [EVENT_TOPICS.lockedErc20, "Locked"],
  [EVENT_TOPICS.claimed, "Claimed"],
  [EVENT_TOPICS.refunded, "Refunded"],
]);

/** Decode one eth_getLogs entry; returns null for anything that is not a well-formed event of this contract. */
export function decodeEventLog(log, contract) {
  if (!log || typeof log !== "object" || !Array.isArray(log.topics)) return null;
  if (typeof log.address !== "string" || log.address.toLowerCase() !== contract.address.toLowerCase()) return null;
  const topic0 = typeof log.topics[0] === "string" ? log.topics[0].toLowerCase() : "";
  const name = EVENT_NAMES.get(topic0);
  if (!name) return null;
  if (name === "Locked") {
    const expected = contract.kind === "eth" ? EVENT_TOPICS.lockedEth : EVENT_TOPICS.lockedErc20;
    if (topic0 !== expected || log.topics.length !== 4) return null;
  } else if (log.topics.length !== 2) {
    return null;
  }
  const lockId = typeof log.topics[1] === "string" ? log.topics[1].toLowerCase() : "";
  if (!LOCK_ID_RE.test(lockId)) return null;
  let blockNumber;
  let logIndex;
  try {
    blockNumber = parseQuantity(log.blockNumber);
    logIndex = parseQuantity(log.logIndex);
  } catch {
    return null;
  }
  return { event: name, lockId, blockNumber, logIndex, kind: contract.kind };
}

export async function scanRecentEvents({ networkKey, rpcUrls, fetchImpl, timeoutMs, lookback = SCAN_LOOKBACK_BLOCKS }) {
  const network = getNetwork(networkKey);
  const { value, host, attempts } = await withFallback(rpcUrls, fetchImpl, timeoutMs, async (client) => {
    await assertChain(client, network);
    const latest = parseQuantity(await client.request("eth_blockNumber"));
    const from = latest >= lookback ? latest - lookback + 1n : 0n;
    const perContract = await Promise.all(
      network.contracts.map(async (contract) => {
        const topics = [
          contract.kind === "eth"
            ? [EVENT_TOPICS.lockedEth, EVENT_TOPICS.claimed, EVENT_TOPICS.refunded]
            : [EVENT_TOPICS.lockedErc20, EVENT_TOPICS.claimed, EVENT_TOPICS.refunded],
        ];
        const logs = await client.request("eth_getLogs", [
          { address: contract.address, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${latest.toString(16)}`, topics },
        ]);
        if (!Array.isArray(logs)) throw new ExplorerError("bad-response", `${client.host} returned malformed logs.`);
        return logs.map((l) => decodeEventLog(l, contract)).filter(Boolean);
      }),
    );
    return { from, latest, events: perContract.flat() };
  });
  const events = value.events.slice().sort((a, b) => {
    if (a.blockNumber !== b.blockNumber) return a.blockNumber < b.blockNumber ? 1 : -1;
    return a.logIndex < b.logIndex ? 1 : a.logIndex > b.logIndex ? -1 : 0;
  });
  const count = (name) => events.filter((e) => e.event === name).length;
  return {
    rpcHost: host,
    attempts,
    fromBlock: value.from,
    toBlock: value.latest,
    counts: { Locked: count("Locked"), Claimed: count("Claimed"), Refunded: count("Refunded") },
    listed: events.slice(0, SCAN_MAX_LISTED),
  };
}
