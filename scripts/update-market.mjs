#!/usr/bin/env node
/**
 * Host market-snapshot updater for No1d Swap bulletin board.
 *
 * Pure Node.js ESM with zero external dependencies. Fetches public reference
 * quotes and producer-share data under strict transport bounds (HTTPS-only for
 * public endpoints, 10 s timeout, 1 MB streamed cap, redirect refusal, plain
 * User-Agent), cross-checks ETH/USD across CoinGecko and Kraken (<= 2% spread),
 * cross-checks the Parano1d top-producer share between two public indexers
 * (NoidExplorer and Noidium, <= 3 percentage points over the same window),
 * validates the candidate snapshot through
 * `parseMarketSnapshot()`, and atomically replaces ONLY `market.json`.
 *
 * Rate-limited to at most once every 10 minutes based on existing
 * `market.json`'s `generated_at`. On fatal failure, exits non-zero and leaves
 * any existing `market.json` untouched.
 */

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { sanitizeDisplayText } from "../js/invite-codec.js";
import {
  EXPIRE_AFTER_MS,
  MAX_FUTURE_SKEW_MS,
  MAX_MARKET_BYTES,
  MIN_POSITIVE_NUM,
  parseMarketSnapshot,
  parseUtcIsoStrict,
} from "../js/market-data.js";

export const USER_AGENT = "no1d-swap-board/0.2.1";
export const FETCH_TIMEOUT_MS = 10_000;
export const MAX_RESPONSE_BYTES = MAX_MARKET_BYTES; // 1_048_576 (1 MB)
export const RATE_LIMIT_MS = 10 * 60 * 1000; // 600_000 ms (10 minutes)
export const ETH_CROSS_CHECK_MAX_DIFF = 0.02; // 2%
export const PRODUCER_SHARE_MAX_DIFF_PTS = 3; // 3 percentage points
export const DEFAULT_NOID_VENUE = "SafeTrade NOID-USDT";
export const ALLOWED_NOID_VENUES = Object.freeze({
  safetrade: "SafeTrade",
  "safetrade noid/usdt": "SafeTrade NOID-USDT",
  "safetrade noid-usdt": "SafeTrade NOID-USDT",
  "safetrade noid/usd": "SafeTrade NOID-USD",
  "safetrade noid-usd": "SafeTrade NOID-USD",
});
export const DEFAULT_WINDOW_BLOCKS = 144;

export const ENDPOINTS = Object.freeze({
  noidium: "https://api.noidium.com/v1/overview",
  coingecko:
    "https://api.coingecko.com/api/v3/simple/price?ids=ethereum,solana,polygon-ecosystem-token,binancecoin,bitcoin&vs_currencies=usd",
  kraken: "https://api.kraken.com/0/public/Ticker?pair=XETHZUSD,SOLUSD,POLUSD,BNBUSD,XXBTZUSD",
  noidexplorer: "https://noidexplorer.org/api/premium/miners?range=4h",
  noidiumBlocks: "https://api.noidium.com/v1/blocks?limit=500",
  noidiumBook: "https://api.noidium.com/v1/markets/safetrade/noidusdt/book?limit=50",
  noidiumArchive: "https://api.noidium.com/v1/archive",
  noidiumPrice7d: "https://api.noidium.com/v1/noid-price?days=7",
});

export const BOOK_MAX_LEVELS = 50;
export const ARCHIVE_MAX_REORGS = 50;
export const PRICE_HISTORY_MAX_POINTS = 48;

export const MIN_WINDOW_BLOCKS_FOR_SHARE = 300;
/** Window used when Noidium is the only reachable source (seconds). */
export const SINGLE_SOURCE_WINDOW_S = 4 * 60 * 60;
/**
 * With one source only, a share below the last dated measurement (75 % on
 * 2026-11-23) is not published: an understated share is the harmful error.
 */
export const SINGLE_SOURCE_MIN_SHARE_PCT = 75;
/** Allowed values of parano1d.share_source. */
export const SHARE_SOURCES = Object.freeze({ both: "noidexplorer+noidium", noidiumOnly: "noidium" });
export const NOIDIUM_MAX_PAGES = 3;
export const NOIDIUM_MAX_INVALID_RATIO = 0.05;
const MINER_ADDRESS_RE = /^o1[02-9ac-hj-np-z]{20,100}$/;
const NOIDIUM_API_HOST = "api.noidium.com";
const NOIDIUM_API_KEY_RE = /^nk_(?:live|test)_[a-z0-9]{56}$/;
const NOIDIUM_PARTNER_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

const MAX_USD_PRICE = 1e9;
const MAX_VOLUME_USD = 1e15;
const MAX_GAS_GWEI = 1e6;
const MIN_VALID_EPOCH_MS = Date.UTC(2020, 0, 1);
const MIN_VALID_EPOCH_S = Math.floor(MIN_VALID_EPOCH_MS / 1000);
const BOOK_MAX_RAW_LEVELS = 500;
const ARCHIVE_MAX_RAW_REORGS = 500;
const PRICE_HISTORY_MAX_RAW_POINTS = 10_000;
const TEXT_DECODER_FATAL = new TextDecoder("utf-8", { fatal: true });
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

const isPlainObject = (v) =>
  v !== null &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.getPrototypeOf(v) === Object.prototype;

function toUtcIso(ms) {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function roundPrice(value) {
  if (value >= 0.0001) return roundTo(value, 8);
  return Number(value.toPrecision(6));
}

/**
 * Normalizes an ISO-8601 string or Unix seconds/milliseconds timestamp into a
 * strict UTC ISO-8601 string (`YYYY-MM-DDTHH:MM:SSZ`). Returns `null` on any
 * invalid or out-of-range value.
 * @param {unknown} value
 * @returns {string|null}
 */
export function normalizeUtcIso(value) {
  let ms = NaN;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    ms = value < 1e11 ? Math.round(value * 1000) : Math.round(value);
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n <= 0) return null;
      ms = n < 1e11 ? Math.round(n * 1000) : Math.round(n);
    } else {
      // Require explicit timezone (Z or +/-HH:MM) and reject calendar/clock rollovers.
      const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|([+-])(\d{2}):(\d{2}))$/.exec(
        trimmed,
      );
      if (!m) return null;
      const year = Number(m[1]);
      const month = Number(m[2]);
      const day = Number(m[3]);
      const hour = Number(m[4]);
      const minute = Number(m[5]);
      const second = Number(m[6]);
      const fracMs = m[7] ? Number(m[7].slice(0, 3).padEnd(3, "0")) : 0;
      if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
        return null;
      }
      const localAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, fracMs);
      const check = new Date(localAsUtc);
      if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== month - 1 ||
        check.getUTCDate() !== day ||
        check.getUTCHours() !== hour ||
        check.getUTCMinutes() !== minute ||
        check.getUTCSeconds() !== second
      ) {
        return null;
      }
      let offsetMs = 0;
      if (m[8] !== "Z") {
        const offHours = Number(m[10]);
        const offMins = Number(m[11]);
        if (offHours > 23 || offMins > 59) return null;
        const sign = m[9] === "+" ? 1 : -1;
        offsetMs = sign * (offHours * 60 + offMins) * 60 * 1000;
      }
      ms = localAsUtc - offsetMs;
    }
  } else {
    return null;
  }

  if (!Number.isFinite(ms) || ms < MIN_VALID_EPOCH_MS) return null;
  return toUtcIso(ms);
}

/**
 * Validates that a public endpoint URL uses `https:` and contains no embedded
 * credentials.
 * @param {unknown} rawUrl
 * @returns {URL}
 */
export function assertPublicHttpsUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new Error("Endpoint URL must be a non-empty string.");
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Endpoint URL is malformed.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`Refused non-HTTPS public endpoint protocol: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("Public endpoint URL must not contain embedded credentials.");
  }
  return parsed;
}

/**
 * Validates an operator-configured RPC URL: allows `https:` anywhere, or
 * `http:` strictly on loopback (`localhost`, `127.0.0.1`, `[::1]`).
 * @param {unknown} rawUrl
 * @returns {URL}
 */
export function assertRpcUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new Error("RPC URL must be a non-empty string.");
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("RPC URL is malformed.");
  }
  if (parsed.protocol === "https:") {
    return parsed;
  }
  if (parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    return parsed;
  }
  throw new Error(`Refused insecure RPC URL protocol/host: ${parsed.protocol}//${parsed.hostname}`);
}

async function readBodyBytesBounded(response, maxBytes, signal) {
  const declared =
    response.headers && typeof response.headers.get === "function"
      ? Number(response.headers.get("content-length"))
      : NaN;
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`Response content-length exceeds ${maxBytes}-byte cap.`);
  }

  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    const onAbort = () => {
      reader.cancel().catch(() => {});
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        throw new Error("Request timed out while reading response body.");
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }
    try {
      for (;;) {
        if (signal && signal.aborted) {
          throw new Error("Request timed out while reading response body.");
        }
        const { done, value } = await reader.read();
        if (done) break;
        const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
        total += bytes.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error(`Response body exceeds ${maxBytes}-byte cap.`);
        }
        chunks.push(bytes);
      }
    } catch (err) {
      await reader.cancel().catch(() => {});
      throw err;
    } finally {
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged;
  }

  if (typeof response.arrayBuffer === "function") {
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.byteLength > maxBytes) {
      throw new Error(`Response body exceeds ${maxBytes}-byte cap.`);
    }
    return buf;
  }

  if (typeof response.text === "function") {
    const text = await response.text();
    const buf = Buffer.from(text, "utf8");
    if (buf.byteLength > maxBytes) {
      throw new Error(`Response body exceeds ${maxBytes}-byte cap.`);
    }
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  throw new Error("Response object does not provide a readable body.");
}

/**
 * Builds optional Noidium authentication or partner attribution headers
 * strictly for `https://api.noidium.com` requests. Never attaches Noidium
 * headers to any other host, ignores malformed values without logging them,
 * and prefers `NOIDIUM_API_KEY` over `NOIDIUM_PARTNER_ID`.
 * @param {unknown} url
 * @param {Record<string, string|undefined>} [env=process.env]
 * @returns {Record<string, string>}
 */
export function buildNoidiumHeaders(url, env = process.env) {
  if (typeof url !== "string" || !url.trim() || !env || typeof env !== "object") {
    return {};
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return {};
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname.toLowerCase() !== NOIDIUM_API_HOST ||
    (parsed.port !== "" && parsed.port !== "443") ||
    parsed.username ||
    parsed.password
  ) {
    return {};
  }
  const apiKey = typeof env.NOIDIUM_API_KEY === "string" ? env.NOIDIUM_API_KEY : "";
  if (NOIDIUM_API_KEY_RE.test(apiKey)) {
    return { Authorization: `Bearer ${apiKey}` };
  }
  const partnerId = typeof env.NOIDIUM_PARTNER_ID === "string" ? env.NOIDIUM_PARTNER_ID : "";
  if (NOIDIUM_PARTNER_ID_RE.test(partnerId)) {
    return { "X-Noidium-Partner": partnerId };
  }
  return {};
}

/**
 * Strict JSON HTTP fetch wrapper:
 * - Enforces HTTPS for public endpoints (or HTTPS / loopback HTTP for RPC)
 * - 10 s AbortController timeout
 * - 1 MB streamed/counted response cap before JSON parsing
 * - `redirect: "error"` plus explicit 3xx rejection
 * - Plain `User-Agent` header (`no1d-swap-board/0.2.1`)
 */
export async function fetchJsonStrict(
  url,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = FETCH_TIMEOUT_MS,
    maxBytes = MAX_RESPONSE_BYTES,
    allowHttpLocal = false,
    method = "GET",
    headers = {},
    body = undefined,
    env = process.env,
  } = {},
) {
  if (allowHttpLocal) {
    assertRpcUrl(url);
  } else {
    assertPublicHttpsUrl(url);
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("Fetch API is unavailable.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`Request timed out after ${timeoutMs} ms.`));
  }, timeoutMs);
  if (typeof timer.unref === "function") {
    timer.unref();
  }

  try {
    const noidiumHeaders = allowHttpLocal ? {} : buildNoidiumHeaders(url, env);
    const requestInit = {
      method,
      redirect: "error",
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        ...noidiumHeaders,
        ...headers,
      },
    };
    if (body !== undefined) {
      requestInit.body = body;
    }

    const response = await fetchImpl(url, requestInit);
    if (!response) {
      throw new Error("Empty response from fetch.");
    }
    if (typeof response.status === "number" && response.status >= 300 && response.status < 400) {
      throw new Error(`Refused HTTP redirect (${response.status}).`);
    }
    if (!response.ok) {
      throw new Error(`HTTP request failed with status ${response.status}.`);
    }

    const bytes = await readBodyBytesBounded(response, maxBytes, controller.signal);
    if (controller.signal.aborted) {
      throw new Error(`Request timed out after ${timeoutMs} ms.`);
    }

    let text;
    try {
      text = TEXT_DECODER_FATAL.decode(bytes);
    } catch {
      throw new Error("Response body is not valid UTF-8.");
    }
    if (text.length > 0 && text.charCodeAt(0) === 0xfeff) {
      throw new Error("Response body must not contain a UTF-8 BOM.");
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("Response body is not valid JSON.");
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parses `https://api.noidium.com/v1/overview` `noid_usd` section.
 * Validates finite `price_usd >= MIN_POSITIVE_NUM`, finite `volume_24h_usd >= 0`, valid UTC `ts`
 * (ISO or unix-s/ms), boolean `stale`, and the venue from `source` + `pair` (defaulting to
 * `"SafeTrade NOID-USDT"` without `/` for 0.2.0 desktop compatibility).
 */
export function parseNoidiumOverview(payload) {
  if (!isPlainObject(payload) || !isPlainObject(payload.noid_usd)) {
    return null;
  }
  const entry = payload.noid_usd;

  const price = entry.price_usd;
  if (
    typeof price !== "number" ||
    !Number.isFinite(price) ||
    price < MIN_POSITIVE_NUM ||
    price > MAX_USD_PRICE
  ) {
    return null;
  }

  const volume = entry.volume_24h_usd;
  if (
    typeof volume !== "number" ||
    !Number.isFinite(volume) ||
    volume < 0 ||
    volume > MAX_VOLUME_USD
  ) {
    return null;
  }

  const ts = normalizeUtcIso(entry.ts);
  if (!ts) {
    return null;
  }

  if (entry.stale !== undefined && typeof entry.stale !== "boolean") {
    return null;
  }
  const stale = entry.stale === true;

  // Noidium names the venue as source ("SafeTrade") plus pair ("NOID/USDT").
  let venue = DEFAULT_NOID_VENUE;
  if (entry.source !== undefined && entry.source !== null) {
    if (typeof entry.source !== "string") {
      return null;
    }
    if (entry.pair !== undefined && entry.pair !== null && typeof entry.pair !== "string") {
      return null;
    }
    const label = typeof entry.pair === "string" ? `${entry.source} ${entry.pair}` : entry.source;
    const key = sanitizeDisplayText(label, 120).toLowerCase();
    if (Object.prototype.hasOwnProperty.call(ALLOWED_NOID_VENUES, key)) {
      venue = ALLOWED_NOID_VENUES[key];
    }
  }

  return {
    price,
    volume24hUsd: volume,
    ts,
    stale,
    venue,
    source: "Noidium",
  };
}

function simulateOrderBookFill(levels, targetNoid, mid, side) {
  let remaining = targetNoid;
  let filledNoid = 0;
  let totalUsd = 0;
  for (const lvl of levels) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, lvl.amount);
    filledNoid += take;
    totalUsd += take * lvl.price;
    remaining -= take;
  }
  const fullFill = remaining <= 1e-9;
  const effectiveFilled = fullFill ? targetNoid : filledNoid;
  if (filledNoid <= 0 || !Number.isFinite(totalUsd) || !Number.isFinite(filledNoid)) {
    return {
      target_noid: targetNoid,
      filled_noid: 0,
      full_fill: false,
      avg_price: null,
      slippage_pct: null,
    };
  }
  const avgPrice = totalUsd / filledNoid;
  if (!Number.isFinite(avgPrice) || avgPrice < MIN_POSITIVE_NUM) {
    return {
      target_noid: targetNoid,
      filled_noid: 0,
      full_fill: false,
      avg_price: null,
      slippage_pct: null,
    };
  }
  const rawSlip = side === "sell" ? ((mid - avgPrice) / mid) * 100 : ((avgPrice - mid) / mid) * 100;
  const slipRounded = roundTo(rawSlip, 2);
  return {
    target_noid: targetNoid,
    filled_noid: roundTo(effectiveFilled, 2),
    full_fill: fullFill,
    avg_price: roundPrice(avgPrice),
    slippage_pct: Object.is(slipRounded, -0) ? 0 : slipRounded,
  };
}

/**
 * Parses `https://api.noidium.com/v1/markets/safetrade/noidusdt/book?limit=50`.
 * Validates positive finite prices and amounts, sorts bids descending and asks
 * ascending, caps to `BOOK_MAX_LEVELS` (50) per side, rejects crossed or
 * malformed books, and computes top-50 liquidity plus 5,000 / 20,000 NOID
 * simulated fill slippage versus mid price.
 * @param {unknown} payload
 */
export function parseNoidiumBook(payload) {
  if (!isPlainObject(payload)) return null;

  const tsVal = normalizeUtcIso(payload.ts);
  if (!tsVal) return null;
  let effectiveTs = tsVal;
  if (payload.source_ts !== undefined && payload.source_ts !== null) {
    const sourceTsVal = normalizeUtcIso(payload.source_ts);
    if (!sourceTsVal) return null;
    effectiveTs = sourceTsVal;
  }

  if (payload.stale !== undefined && typeof payload.stale !== "boolean") {
    return null;
  }
  const stale = payload.stale === true;

  if (!Array.isArray(payload.bids) || !Array.isArray(payload.asks)) return null;
  if (
    payload.bids.length === 0 ||
    payload.asks.length === 0 ||
    payload.bids.length > BOOK_MAX_RAW_LEVELS ||
    payload.asks.length > BOOK_MAX_RAW_LEVELS
  ) {
    return null;
  }

  const parseLevels = (rawLevels) => {
    const out = [];
    for (const entry of rawLevels) {
      if (!isPlainObject(entry)) return null;
      const { price, amount } = entry;
      if (
        typeof price !== "number" ||
        !Number.isFinite(price) ||
        price < MIN_POSITIVE_NUM ||
        price > MAX_USD_PRICE
      ) {
        return null;
      }
      if (
        typeof amount !== "number" ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > MAX_VOLUME_USD
      ) {
        return null;
      }
      out.push({ price, amount });
    }
    return out;
  };

  const parsedBids = parseLevels(payload.bids);
  const parsedAsks = parseLevels(payload.asks);
  if (!parsedBids || !parsedAsks) return null;

  parsedBids.sort((a, b) => b.price - a.price);
  parsedAsks.sort((a, b) => a.price - b.price);

  const bids = parsedBids.slice(0, BOOK_MAX_LEVELS);
  const asks = parsedAsks.slice(0, BOOK_MAX_LEVELS);

  const bestBid = bids[0].price;
  const bestAsk = asks[0].price;
  if (bestBid > bestAsk) return null;

  const mid = (bestBid + bestAsk) / 2;
  if (!Number.isFinite(mid) || mid < MIN_POSITIVE_NUM) return null;
  const spreadPct = ((bestAsk - bestBid) / mid) * 100;
  if (!Number.isFinite(spreadPct) || spreadPct < 0) return null;

  let bidDepthNoid = 0;
  let bidDepthUsd = 0;
  for (const lvl of bids) {
    bidDepthNoid += lvl.amount;
    bidDepthUsd += lvl.amount * lvl.price;
  }
  let askDepthNoid = 0;
  let askDepthUsd = 0;
  for (const lvl of asks) {
    askDepthNoid += lvl.amount;
    askDepthUsd += lvl.amount * lvl.price;
  }
  if (
    !Number.isFinite(bidDepthNoid) ||
    !Number.isFinite(bidDepthUsd) ||
    !Number.isFinite(askDepthNoid) ||
    !Number.isFinite(askDepthUsd) ||
    bidDepthNoid > MAX_VOLUME_USD ||
    bidDepthUsd > MAX_VOLUME_USD ||
    askDepthNoid > MAX_VOLUME_USD ||
    askDepthUsd > MAX_VOLUME_USD
  ) {
    return null;
  }

  return {
    ts: effectiveTs,
    stale,
    best_bid: roundPrice(bestBid),
    best_ask: roundPrice(bestAsk),
    mid: roundPrice(mid),
    spread_pct: roundTo(spreadPct, 4),
    levels_bid: bids.length,
    levels_ask: asks.length,
    bid_depth_noid: roundTo(bidDepthNoid, 2),
    bid_depth_usd: roundTo(bidDepthUsd, 2),
    ask_depth_noid: roundTo(askDepthNoid, 2),
    ask_depth_usd: roundTo(askDepthUsd, 2),
    sim_sell_5000: simulateOrderBookFill(bids, 5000, mid, "sell"),
    sim_buy_5000: simulateOrderBookFill(asks, 5000, mid, "buy"),
    sim_sell_20000: simulateOrderBookFill(bids, 20000, mid, "sell"),
    sim_buy_20000: simulateOrderBookFill(asks, 20000, mid, "buy"),
  };
}

/**
 * Parses `https://api.noidium.com/v1/archive` into a compact reorg summary.
 * Caps observed reorg count at `ARCHIVE_MAX_REORGS` (50, newest first).
 * @param {unknown} payload
 */
export function parseNoidiumArchive(payload) {
  if (!isPlainObject(payload)) return null;
  if (!Number.isSafeInteger(payload.top) || payload.top <= 0) return null;
  if (!Number.isSafeInteger(payload.orphaned) || payload.orphaned < 0) return null;
  if (!Array.isArray(payload.reorgs) || payload.reorgs.length > ARCHIVE_MAX_RAW_REORGS) {
    return null;
  }

  const parsed = [];
  for (const item of payload.reorgs) {
    if (!isPlainObject(item)) return null;
    if (!Number.isSafeInteger(item.depth) || item.depth <= 0 || item.depth > 1_000_000) {
      return null;
    }
    if (
      !Number.isSafeInteger(item.fork_height) ||
      item.fork_height <= 0 ||
      item.fork_height > payload.top
    ) {
      return null;
    }
    const atIso = normalizeUtcIso(item.at);
    if (!atIso) return null;
    const atMs = Date.parse(atIso);
    if (!Number.isFinite(atMs)) return null;
    parsed.push({
      atIso,
      atMs,
      forkHeight: item.fork_height,
      depth: item.depth,
    });
  }

  if (parsed.length === 0) {
    return {
      recent_count: 0,
      max_depth: 0,
      span_blocks: null,
      last_reorg_at: null,
      orphaned_total: payload.orphaned,
      top_height: payload.top,
    };
  }

  parsed.sort((a, b) => b.atMs - a.atMs || b.forkHeight - a.forkHeight);
  const recent = parsed.slice(0, ARCHIVE_MAX_REORGS);

  let maxDepth = 0;
  let minForkHeight = Infinity;
  for (const entry of recent) {
    if (entry.depth > maxDepth) maxDepth = entry.depth;
    if (entry.forkHeight < minForkHeight) minForkHeight = entry.forkHeight;
  }

  return {
    recent_count: recent.length,
    max_depth: maxDepth,
    span_blocks: payload.top - minForkHeight,
    last_reorg_at: recent[0].atIso,
    orphaned_total: payload.orphaned,
    top_height: payload.top,
  };
}

/**
 * Parses `https://api.noidium.com/v1/noid-price?days=7` into a compact,
 * strictly monotonic array of at most `PRICE_HISTORY_MAX_POINTS` (48)
 * `[unix_seconds, price_usd]` pairs, preserving the exact first and last points.
 * @param {unknown} payload
 * @returns {Array<[number, number]>|null}
 */
export function parseNoidiumPriceHistory(payload) {
  if (!isPlainObject(payload) || !Array.isArray(payload.history)) return null;
  if (payload.history.length < 2 || payload.history.length > PRICE_HISTORY_MAX_RAW_POINTS) {
    return null;
  }

  const parsed = [];
  for (let i = 0; i < payload.history.length; i += 1) {
    const item = payload.history[i];
    if (!isPlainObject(item)) return null;
    if (!Number.isSafeInteger(item.t) || item.t < MIN_VALID_EPOCH_S || item.t >= 1e11) {
      return null;
    }
    const price = item.price_usd;
    if (
      typeof price !== "number" ||
      !Number.isFinite(price) ||
      price < MIN_POSITIVE_NUM ||
      price > MAX_USD_PRICE
    ) {
      return null;
    }
    parsed.push({ t: item.t, price, idx: i });
  }

  parsed.sort((a, b) => a.t - b.t || a.idx - b.idx);
  const deduped = [];
  for (const entry of parsed) {
    if (deduped.length > 0 && deduped[deduped.length - 1].t === entry.t) {
      deduped[deduped.length - 1] = entry;
    } else {
      deduped.push(entry);
    }
  }
  if (deduped.length < 2) return null;

  if (deduped.length <= PRICE_HISTORY_MAX_POINTS) {
    return deduped.map((entry) => [entry.t, roundPrice(entry.price)]);
  }

  const out = [];
  const lastIdx = deduped.length - 1;
  for (let i = 0; i < PRICE_HISTORY_MAX_POINTS; i += 1) {
    const idx = Math.round((i * lastIdx) / (PRICE_HISTORY_MAX_POINTS - 1));
    out.push([deduped[idx].t, roundPrice(deduped[idx].price)]);
  }
  return out;
}

/**
 * Parses a CoinGecko simple price response for a specific coin id (`payload[coinId].usd`).
 * @param {unknown} payload
 * @param {string} coinId
 * @returns {number|null}
 */
export function parseCoinGeckoAssetUsd(payload, coinId) {
  if (!isPlainObject(payload) || typeof coinId !== "string" || !Object.prototype.hasOwnProperty.call(payload, coinId)) {
    return null;
  }
  const entry = payload[coinId];
  if (!isPlainObject(entry)) return null;
  const usd = entry.usd;
  if (typeof usd !== "number" || !Number.isFinite(usd) || usd < MIN_POSITIVE_NUM || usd > MAX_USD_PRICE) {
    return null;
  }
  return usd;
}

/**
 * Parses CoinGecko simple price response (`ethereum.usd`).
 * @param {unknown} payload
 * @returns {number|null}
 */
export function parseCoinGeckoEthUsd(payload) {
  return parseCoinGeckoAssetUsd(payload, "ethereum");
}

/**
 * Parses Kraken Ticker response for an exact pair key (`result[pairKey].c[0]`) with no
 * fallback to arbitrary keys.
 * @param {unknown} payload
 * @param {string} pairKey
 * @returns {number|null}
 */
export function parseKrakenAssetUsd(payload, pairKey) {
  if (!isPlainObject(payload) || typeof pairKey !== "string") return null;
  if (Array.isArray(payload.error) && payload.error.length > 0) return null;
  if (!isPlainObject(payload.result) || !Object.prototype.hasOwnProperty.call(payload.result, pairKey)) {
    return null;
  }

  const ticker = payload.result[pairKey];
  if (!isPlainObject(ticker) || !Array.isArray(ticker.c) || ticker.c.length === 0) {
    return null;
  }

  const rawLast = ticker.c[0];
  let price = NaN;
  if (typeof rawLast === "number") {
    price = rawLast;
  } else if (typeof rawLast === "string" && /^\d+(?:\.\d+)?$/.test(rawLast.trim())) {
    price = Number(rawLast.trim());
  }
  if (!Number.isFinite(price) || price < MIN_POSITIVE_NUM || price > MAX_USD_PRICE) {
    return null;
  }
  return price;
}

/**
 * Parses Kraken Ticker response (`result.XETHZUSD.c[0]`). Requires the exact
 * `XETHZUSD` pair key with no fallback to arbitrary keys.
 * @param {unknown} payload
 * @returns {number|null}
 */
export function parseKrakenEthUsd(payload) {
  return parseKrakenAssetUsd(payload, "XETHZUSD");
}

/**
 * Cross-checks CoinGecko and Kraken USD quotes for any asset. Returns midpoint
 * rounded to `decimals` places and `"CoinGecko + Kraken"` ONLY when both quotes
 * are finite `>= MIN_POSITIVE_NUM` and agree within 2%.
 */
export function crossCheckAssetUsd(coinGeckoUsd, krakenUsd, decimals = 2) {
  if (
    typeof coinGeckoUsd !== "number" ||
    !Number.isFinite(coinGeckoUsd) ||
    coinGeckoUsd < MIN_POSITIVE_NUM ||
    coinGeckoUsd > MAX_USD_PRICE ||
    typeof krakenUsd !== "number" ||
    !Number.isFinite(krakenUsd) ||
    krakenUsd < MIN_POSITIVE_NUM ||
    krakenUsd > MAX_USD_PRICE
  ) {
    return { usd: null, source: null, agreed: false, diffRatio: null };
  }
  const diffRatio = Math.abs(coinGeckoUsd - krakenUsd) / Math.min(coinGeckoUsd, krakenUsd);
  if (!Number.isFinite(diffRatio) || diffRatio > ETH_CROSS_CHECK_MAX_DIFF) {
    return { usd: null, source: null, agreed: false, diffRatio };
  }
  const midpoint = roundTo((coinGeckoUsd + krakenUsd) / 2, decimals);
  if (!Number.isFinite(midpoint) || midpoint < MIN_POSITIVE_NUM) {
    return { usd: null, source: null, agreed: false, diffRatio };
  }
  return {
    usd: midpoint,
    source: "CoinGecko + Kraken",
    agreed: true,
    diffRatio,
  };
}

/**
 * Cross-checks CoinGecko and Kraken ETH/USD quotes. Returns midpoint rounded to
 * 2 decimals and `"CoinGecko + Kraken"` ONLY when both quotes are finite `>= MIN_POSITIVE_NUM`
 * and agree within 2% (`|a - b| / min(a, b) <= 0.02`).
 */
export function crossCheckEthUsd(coinGeckoUsd, krakenUsd) {
  const checked = crossCheckAssetUsd(coinGeckoUsd, krakenUsd, 2);
  return {
    ethUsd: checked.usd,
    source: checked.source,
    agreed: checked.agreed,
    diffRatio: checked.diffRatio,
  };
}

function extractNonNegativeInt(obj, keys) {
  if (!isPlainObject(obj)) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "number" && Number.isInteger(val) && val >= 0) {
      return val;
    }
  }
  return null;
}

function extractPositiveInt(obj, keys) {
  if (!isPlainObject(obj)) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "number" && Number.isInteger(val) && val > 0) {
      return val;
    }
  }
  return null;
}

/**
 * Parses the NoidExplorer miners payload
 * (`https://noidexplorer.org/api/premium/miners?range=4h`):
 * `{range, from, to, blocks, addresses, top: [{address, blocks, last}]}`.
 * Returns the window (`from`/`to` unix seconds), the declared block count, the
 * top address and its share (`top.blocks / blocks * 100`), and `measuredAt`
 * (the window's `to` as UTC ISO). Returns `null` if any field is malformed, if
 * the listed counts exceed the declared total, or if `to` is > 5 min in the
 * future or > 6 h old.
 */
export function parseNoidExplorerMiners(payload, nowMs = Date.now()) {
  const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  if (!isPlainObject(payload)) return null;

  const from = payload.from;
  const to = payload.to;
  const blocks = payload.blocks;
  if (!Number.isSafeInteger(from) || from <= 0 || !Number.isSafeInteger(to) || to < from) return null;
  if (!Number.isSafeInteger(blocks) || blocks <= 0) return null;
  if (!Array.isArray(payload.top) || payload.top.length === 0) return null;

  const measuredAt = normalizeUtcIso(to);
  if (!measuredAt) return null;
  const measuredMs = to * 1000;
  if (measuredMs > now + MAX_FUTURE_SKEW_MS || now - measuredMs > EXPIRE_AFTER_MS) return null;

  let sumBlocks = 0;
  let topBlocks = 0;
  let topAddress = null;
  const seen = new Set();
  for (const item of payload.top) {
    if (!isPlainObject(item)) return null;
    if (typeof item.address !== "string" || !MINER_ADDRESS_RE.test(item.address)) return null;
    if (seen.has(item.address)) return null;
    seen.add(item.address);
    if (!Number.isSafeInteger(item.blocks) || item.blocks < 0) return null;
    sumBlocks += item.blocks;
    if (item.blocks > topBlocks) {
      topBlocks = item.blocks;
      topAddress = item.address;
    }
  }
  if (topBlocks <= 0 || topAddress === null || sumBlocks > blocks) return null;

  const topPct = (topBlocks / blocks) * 100;
  if (!Number.isFinite(topPct) || topPct <= 0 || topPct > 100) return null;

  return {
    topProducerSharePct: roundTo(topPct, 2),
    windowBlocks: blocks,
    measuredAt,
    from,
    to,
    topAddress,
    topBlocks,
  };
}

/**
 * Strictly parses one page of the Noidium blocks list (an array, newest first).
 * Each entry needs a positive-integer `height` and `ts`, a `miner` matching
 * the address pattern and a boolean `canonical`. Invalid entries are skipped
 * and counted. Returns `null` if the payload is not an array.
 * @returns {{ blocks: Array<{height:number, ts:number, miner:string, canonical:boolean}>, invalid: number, total: number }|null}
 */
export function parseNoidiumBlocksPage(payload) {
  if (!Array.isArray(payload)) return null;
  const blocks = [];
  let invalid = 0;
  for (const item of payload) {
    if (
      !isPlainObject(item) ||
      !Number.isSafeInteger(item.height) ||
      item.height <= 0 ||
      !Number.isSafeInteger(item.ts) ||
      item.ts <= 0 ||
      typeof item.miner !== "string" ||
      !MINER_ADDRESS_RE.test(item.miner) ||
      typeof item.canonical !== "boolean"
    ) {
      invalid += 1;
      continue;
    }
    blocks.push({ height: item.height, ts: item.ts, miner: item.miner, canonical: item.canonical });
  }
  return { blocks, invalid, total: payload.length };
}

/**
 * Reads Noidium's recent blocks (at most `NOIDIUM_MAX_PAGES` pages of up to 500,
 * newest first, older pages via `&before=<lowest height seen>`) until the oldest
 * timestamp is older than the explorer window start, then counts canonical
 * blocks per miner inside `[from, to]`, deduplicated by height. Throws if a
 * page is malformed, if more than 5 % of all entries are invalid, or if the
 * window is not covered within the page limit.
 * @returns {Promise<{windowBlocks:number, topAddress:string, topBlocks:number, topProducerSharePct:number}>}
 */
export async function fetchNoidiumWindow(baseUrl, window, fetchOpts) {
  const byHeight = new Map();
  let newestTs = 0;
  let invalid = 0;
  let total = 0;
  let covered = false;
  let before = null;

  for (let page = 0; page < NOIDIUM_MAX_PAGES && !covered; page += 1) {
    const url = before === null ? baseUrl : `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}before=${before}`;
    const parsed = parseNoidiumBlocksPage(await fetchJsonStrict(url, fetchOpts));
    if (!parsed) throw new Error("Noidium blocks response is not an array.");
    invalid += parsed.invalid;
    total += parsed.total;
    if (parsed.total === 0) {
      covered = true; // no older blocks exist
      break;
    }
    if (parsed.blocks.length === 0) throw new Error("Noidium blocks page has no valid entries.");

    let lowestHeight = Infinity;
    let oldestTs = Infinity;
    for (const b of parsed.blocks) {
      if (b.height < lowestHeight) lowestHeight = b.height;
      if (b.ts < oldestTs) oldestTs = b.ts;
      if (b.canonical && b.ts >= window.from && b.ts <= window.to && !byHeight.has(b.height)) {
        byHeight.set(b.height, b.miner);
        if (b.ts > newestTs) newestTs = b.ts;
      }
    }
    if (before !== null && lowestHeight >= before) {
      throw new Error("Noidium blocks pagination did not advance.");
    }
    before = lowestHeight;
    if (oldestTs < window.from) covered = true;
  }

  if (total === 0 || invalid / total > NOIDIUM_MAX_INVALID_RATIO) {
    throw new Error("Noidium blocks response has too many invalid entries.");
  }
  if (!covered) throw new Error("Noidium blocks did not cover the explorer window.");

  const counts = new Map();
  for (const miner of byHeight.values()) counts.set(miner, (counts.get(miner) || 0) + 1);
  let topAddress = null;
  let topBlocks = 0;
  for (const [miner, n] of counts) {
    if (n > topBlocks) {
      topBlocks = n;
      topAddress = miner;
    }
  }
  const windowBlocks = byHeight.size;
  if (topAddress === null || windowBlocks <= 0) throw new Error("Noidium window has no canonical blocks.");
  return {
    windowBlocks,
    topAddress,
    topBlocks,
    topProducerSharePct: roundTo((topBlocks / windowBlocks) * 100, 2),
    newestTs,
  };
}

/**
 * Noidium alone, used only when the explorer cannot be read at all. Publishes
 * the share only for at least 300 canonical blocks in the last 4 hours, a
 * newest block no older than 30 minutes, and a share at or above
 * SINGLE_SOURCE_MIN_SHARE_PCT. Otherwise every field is null.
 */
export function singleSourceShare(noidiumResult, nowMs) {
  const none = { topProducerSharePct: null, windowBlocks: null, measuredAt: null, agreed: false, source: null };
  if (!noidiumResult || !Number.isInteger(noidiumResult.newestTs) || noidiumResult.newestTs <= 0) return none;
  if (noidiumResult.windowBlocks < MIN_WINDOW_BLOCKS_FOR_SHARE) return none;
  const newestMs = noidiumResult.newestTs * 1000;
  if (newestMs > nowMs + 5 * 60 * 1000 || nowMs - newestMs > 30 * 60 * 1000) return none;
  const pct = noidiumResult.topProducerSharePct;
  if (typeof pct !== "number" || !Number.isFinite(pct) || pct <= 0 || pct > 100) return none;
  if (pct < SINGLE_SOURCE_MIN_SHARE_PCT) return none;
  return {
    topProducerSharePct: pct,
    windowBlocks: noidiumResult.windowBlocks,
    measuredAt: new Date(newestMs).toISOString().replace(/\.\d{3}Z$/, "Z"),
    agreed: false,
    source: SHARE_SOURCES.noidiumOnly,
  };
}

/**
 * Cross-checks NoidExplorer's top-producer share against Noidium's block list
 * over the same window. The explorer's share is written only if both windows
 * hold at least 300 blocks, both name the same top address, and the two top
 * shares differ by at most 3 percentage points. Otherwise the share is
 * `null` (window and time of a valid explorer reading are kept). If the
 * explorer reading is unavailable everything is `null`.
 */
export function crossCheckProducerShare(explorerResult, noidiumResult) {
  if (!explorerResult) {
    return { topProducerSharePct: null, windowBlocks: null, measuredAt: null, agreed: false };
  }
  const base = {
    topProducerSharePct: null,
    windowBlocks: explorerResult.windowBlocks,
    measuredAt: explorerResult.measuredAt,
    agreed: false,
  };
  if (!noidiumResult) return base;
  if (
    explorerResult.windowBlocks < MIN_WINDOW_BLOCKS_FOR_SHARE ||
    noidiumResult.windowBlocks < MIN_WINDOW_BLOCKS_FOR_SHARE
  ) {
    return base;
  }
  if (explorerResult.topAddress !== noidiumResult.topAddress) return base;
  const diffPts = Math.abs(explorerResult.topProducerSharePct - noidiumResult.topProducerSharePct);
  if (!Number.isFinite(diffPts) || diffPts > PRODUCER_SHARE_MAX_DIFF_PTS) return base;
  return { ...base, topProducerSharePct: explorerResult.topProducerSharePct, agreed: true };
}

async function jsonRpcCall(rpcUrl, method, params, { fetchImpl, timeoutMs, maxBytes }) {
  const payload = await fetchJsonStrict(rpcUrl, {
    fetchImpl,
    timeoutMs,
    maxBytes,
    allowHttpLocal: true,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!isPlainObject(payload) || (payload.error !== undefined && payload.error !== null)) {
    throw new Error(`JSON-RPC ${method} returned an error.`);
  }
  return payload.result;
}

/**
 * Optionally fetches Ethereum base/gas price via explicit operator ETH RPC
 * (`eth_gasPrice`) and converts wei -> gwei. Returns `null` on failure.
 */
export async function fetchEthGasGwei(
  ethRpcUrl,
  { fetchImpl = globalThis.fetch, timeoutMs = FETCH_TIMEOUT_MS, maxBytes = MAX_RESPONSE_BYTES } = {},
) {
  const hexWei = await jsonRpcCall(ethRpcUrl, "eth_gasPrice", [], { fetchImpl, timeoutMs, maxBytes });
  if (typeof hexWei !== "string" || !/^0x[0-9a-fA-F]+$/.test(hexWei)) {
    return null;
  }
  const wei = BigInt(hexWei);
  if (wei <= 0n) return null;
  const gwei = roundTo(Number(wei) / 1e9, 3);
  if (!Number.isFinite(gwei) || gwei <= 0 || gwei > MAX_GAS_GWEI) {
    return null;
  }
  return gwei;
}

async function isRateLimited(outputPath, nowMs) {
  let raw;
  try {
    raw = await fs.readFile(outputPath, "utf8");
  } catch {
    return false;
  }
  let existing;
  try {
    existing = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!isPlainObject(existing) || typeof existing.generated_at !== "string") {
    return false;
  }
  const parsed = parseUtcIsoStrict(existing.generated_at);
  if (!parsed) {
    return false;
  }
  if (parsed.ms > nowMs + MAX_FUTURE_SKEW_MS) {
    return false;
  }
  return nowMs - parsed.ms < RATE_LIMIT_MS;
}

async function writeFileAtomic(targetPath, content) {
  const resolved = path.resolve(targetPath);
  const dir = path.dirname(resolved);
  const base = path.basename(resolved);
  await fs.mkdir(dir, { recursive: true });

  const tmpName = `.${base}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  let renamed = false;

  try {
    const handle = await fs.open(tmpPath, "wx", 0o644);
    try {
      await handle.writeFile(content, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(tmpPath, resolved);
    renamed = true;
  } finally {
    if (!renamed) {
      await fs.unlink(tmpPath).catch(() => {});
    }
  }
}

/**
 * Executes a single market snapshot update cycle.
 *
 * @param {object} options
 * @param {string} options.outputPath - Target `market.json` path.
 * @param {typeof fetch} [options.fetchImpl=globalThis.fetch] - Injectable fetch implementation.
 * @param {number} [options.nowMs=Date.now()] - Current UTC epoch ms.
 * @param {string|null} [options.ethRpcUrl=null] - Optional Ethereum JSON-RPC URL for `eth_gasPrice`.
 * @param {boolean} [options.rateLimit=true] - Skip the run when the existing file is under 10 minutes old.
 * @param {number} [options.timeoutMs=FETCH_TIMEOUT_MS] - Per-request timeout ms.
 * @param {number} [options.maxBytes=MAX_RESPONSE_BYTES] - Per-response byte cap.
 * @param {object} [options.endpoints=ENDPOINTS] - Endpoint URL map (must be HTTPS).
 * @param {Record<string, string|undefined>} [options.env=process.env] - Environment map for optional Noidium auth/partner headers.
 */
export async function runUpdate({
  outputPath,
  fetchImpl = globalThis.fetch,
  nowMs = Date.now(),
  ethRpcUrl = null,
  rateLimit = true,
  timeoutMs = FETCH_TIMEOUT_MS,
  maxBytes = MAX_RESPONSE_BYTES,
  endpoints = ENDPOINTS,
  env = process.env,
} = {}) {
  if (typeof outputPath !== "string" || !outputPath.trim()) {
    return { ok: false, skipped: false, reason: "invalid_output_path", error: "outputPath is required." };
  }

  const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
  const nowIso = toUtcIso(now);

  // 1. Rate-limit guard (at most once every 10 minutes based on existing market.json).
  if (rateLimit && (await isRateLimited(outputPath, now))) {
    return { ok: true, skipped: true, reason: "rate_limited", outputPath };
  }

  const fetchOpts = { fetchImpl, timeoutMs, maxBytes, allowHttpLocal: false, env };

  // 2. Fetch public sources concurrently; individual failures are isolated and fail closed.
  //    Order book, archive reorg metrics, and 7-day price history are strictly best-effort.
  const [noidiumRes, cgRes, krakenRes, explorerRes, bookRes, archiveRes, price7dRes] =
    await Promise.allSettled([
      fetchJsonStrict(endpoints.noidium, fetchOpts),
      fetchJsonStrict(endpoints.coingecko, fetchOpts),
      fetchJsonStrict(endpoints.kraken, fetchOpts),
      fetchJsonStrict(endpoints.noidexplorer, fetchOpts),
      endpoints.noidiumBook ? fetchJsonStrict(endpoints.noidiumBook, fetchOpts) : Promise.resolve(null),
      endpoints.noidiumArchive ? fetchJsonStrict(endpoints.noidiumArchive, fetchOpts) : Promise.resolve(null),
      endpoints.noidiumPrice7d ? fetchJsonStrict(endpoints.noidiumPrice7d, fetchOpts) : Promise.resolve(null),
    ]);

  let noidResult = noidiumRes.status === "fulfilled" ? parseNoidiumOverview(noidiumRes.value) : null;
  if (noidResult && Date.parse(noidResult.ts) > now + MAX_FUTURE_SKEW_MS) {
    noidResult = null;
  }
  const cgPayload = cgRes.status === "fulfilled" ? cgRes.value : null;
  const krakenPayload = krakenRes.status === "fulfilled" ? krakenRes.value : null;
  const cgPrice = parseCoinGeckoEthUsd(cgPayload);
  const krakenPrice = parseKrakenEthUsd(krakenPayload);
  const ethResult = crossCheckEthUsd(cgPrice, krakenPrice);
  const solResult = crossCheckAssetUsd(
    parseCoinGeckoAssetUsd(cgPayload, "solana"),
    parseKrakenAssetUsd(krakenPayload, "SOLUSD"),
    2,
  );
  const polResult = crossCheckAssetUsd(
    parseCoinGeckoAssetUsd(cgPayload, "polygon-ecosystem-token"),
    parseKrakenAssetUsd(krakenPayload, "POLUSD"),
    4,
  );
  const bnbResult = crossCheckAssetUsd(
    parseCoinGeckoAssetUsd(cgPayload, "binancecoin"),
    parseKrakenAssetUsd(krakenPayload, "BNBUSD"),
    2,
  );
  const btcResult = crossCheckAssetUsd(
    parseCoinGeckoAssetUsd(cgPayload, "bitcoin"),
    parseKrakenAssetUsd(krakenPayload, "XXBTZUSD"),
    2,
  );

  const explorerResult =
    explorerRes.status === "fulfilled" ? parseNoidExplorerMiners(explorerRes.value, now) : null;

  let bookResult = bookRes.status === "fulfilled" ? parseNoidiumBook(bookRes.value) : null;
  if (bookResult && Date.parse(bookResult.ts) > now + MAX_FUTURE_SKEW_MS) {
    bookResult = null;
  }

  let archiveResult = archiveRes.status === "fulfilled" ? parseNoidiumArchive(archiveRes.value) : null;
  if (
    archiveResult &&
    archiveResult.last_reorg_at !== null &&
    Date.parse(archiveResult.last_reorg_at) > now + MAX_FUTURE_SKEW_MS
  ) {
    archiveResult = null;
  }

  let historyResult =
    price7dRes.status === "fulfilled" ? parseNoidiumPriceHistory(price7dRes.value) : null;
  if (
    historyResult &&
    historyResult.length > 0 &&
    historyResult[historyResult.length - 1][0] * 1000 > now + MAX_FUTURE_SKEW_MS
  ) {
    historyResult = null;
  }

  // 3. Parano1d producer-share cross-check against a second public indexer (Noidium).
  let noidiumWindow = null;
  let noidiumError = null;
  if (explorerResult) {
    try {
      noidiumWindow = await fetchNoidiumWindow(endpoints.noidiumBlocks, explorerResult, fetchOpts);
    } catch (err) {
      noidiumWindow = null;
      noidiumError = err && err.message ? err.message : "error";
    }
  }
  let producerResult = crossCheckProducerShare(explorerResult, noidiumWindow);
  producerResult = {
    ...producerResult,
    source: producerResult.topProducerSharePct !== null ? SHARE_SOURCES.both : null,
  };
  // The explorer could not be read at all: fall back to Noidium alone over the last 4 hours.
  // (When both answered but disagreed, the share stays null: no fallback.)
  let singleSourceNote = null;
  if (!explorerResult) {
    try {
      const nowS = Math.floor(now / 1000);
      const solo = await fetchNoidiumWindow(
        endpoints.noidiumBlocks,
        { from: nowS - SINGLE_SOURCE_WINDOW_S, to: nowS },
        fetchOpts,
      );
      producerResult = singleSourceShare(solo, now);
      singleSourceNote =
        producerResult.topProducerSharePct !== null
          ? `noidium alone ${solo.topProducerSharePct}% of ${solo.windowBlocks}, published`
          : `noidium alone ${solo.topProducerSharePct}% of ${solo.windowBlocks}, withheld`;
    } catch (err) {
      singleSourceNote = `noidium alone failed: ${err && err.message ? err.message : "error"}`;
    }
  }
  // One plain line for the job log: why the share is or is not published (counts only, no URLs).
  const diagText = (v) => String(v).replace(/[^\x20-\x7e]/g, "").slice(0, 120);
  let shareDiag;
  if (explorerRes.status !== "fulfilled") {
    const reason = explorerRes.reason && explorerRes.reason.message ? explorerRes.reason.message : "error";
    shareDiag = diagText(`explorer failed: ${reason}; ${singleSourceNote}`);
  } else if (!explorerResult) {
    shareDiag = diagText(`explorer response rejected by validation; ${singleSourceNote}`);
  } else if (!noidiumWindow) {
    shareDiag = `noidium failed: ${diagText(noidiumError || "error")}`;
  } else {
    shareDiag =
      `explorer ${explorerResult.topProducerSharePct}% of ${explorerResult.windowBlocks}, ` +
      `noidium ${noidiumWindow.topProducerSharePct}% of ${noidiumWindow.windowBlocks}, ` +
      `same top address ${explorerResult.topAddress === noidiumWindow.topAddress}`;
  }

  // 4. Optional ETH gas price (only when operator explicitly configures --eth-rpc / ETH_RPC_URL).
  let ethGasGwei = null;
  if (typeof ethRpcUrl === "string" && ethRpcUrl.trim().length > 0) {
    try {
      ethGasGwei = await fetchEthGasGwei(ethRpcUrl.trim(), { fetchImpl, timeoutMs, maxBytes });
    } catch {
      ethGasGwei = null;
    }
  }

  // 5. Build candidate market.json object.
  const payload = {
    v: 1,
    generated_at: nowIso,
    sources: {
      eth_usd: ethResult.source,
      sol_usd: solResult.source,
      pol_usd: polResult.source,
      bnb_usd: bnbResult.source,
      btc_usd: btcResult.source,
      noid_usd: noidResult ? noidResult.source : null,
    },
    eth_usd: ethResult.ethUsd,
    sol_usd: solResult.usd,
    pol_usd: polResult.usd,
    bnb_usd: bnbResult.usd,
    btc_usd: btcResult.usd,
    noid_usd: noidResult ? noidResult.price : null,
    noid_usd_venue: noidResult ? noidResult.venue : null,
    noid_volume_24h_usd: noidResult ? noidResult.volume24hUsd : null,
    noid_price_ts: noidResult ? noidResult.ts : null,
    noid_price_stale: noidResult ? noidResult.stale : false,
    parano1d: {
      top_producer_share_pct: producerResult.topProducerSharePct,
      window_blocks: producerResult.windowBlocks,
      measured_at: producerResult.measuredAt,
      share_source: producerResult.source,
      reorgs: archiveResult,
    },
    eth_gas_gwei: ethGasGwei,
    safetrade_book: bookResult,
    noid_history_7d: historyResult,
  };

  // 6. Total failure check: if all core data failed, leave existing market.json untouched.
  if (
    payload.eth_usd === null &&
    payload.noid_usd === null &&
    payload.parano1d.top_producer_share_pct === null
  ) {
    return {
      ok: false,
      skipped: false,
      reason: "all_sources_failed",
      error: `All market sources failed or were rejected by cross-checks (share: ${shareDiag}).`,
    };
  }

  // 7. Strict output self-check via parseMarketSnapshot() before touching disk.
  const jsonText = `${JSON.stringify(payload, null, 2)}\n`;
  const validated = parseMarketSnapshot(jsonText, now);
  if (!validated || !validated.ok) {
    return {
      ok: false,
      skipped: false,
      reason: "validation_failed",
      error: validated && validated.error ? validated.error : "Snapshot failed parseMarketSnapshot().",
    };
  }

  // 8. Atomic write via same-directory temp file + fs.rename().
  await writeFileAtomic(outputPath, jsonText);

  return {
    ok: true,
    skipped: false,
    outputPath,
    payload,
    snapshot: validated,
    shareDiag,
  };
}

function parseCliArgs(argv) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const opts = {
    outputPath: path.resolve(__dirname, "..", "data", "market.json"),
    ethRpcUrl: process.env.ETH_RPC_URL || null,
    help: false,
    softFail: false,
    rateLimit: true,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
      return opts;
    }
    if (arg === "--out") {
      const val = argv[i + 1];
      if (!val || val.startsWith("--")) {
        throw new Error("Missing value for --out.");
      }
      opts.outputPath = val;
      i += 1;
      continue;
    }
    if (arg === "--soft-fail") {
      opts.softFail = true;
      continue;
    }
    if (arg === "--no-rate-limit") {
      opts.rateLimit = false;
      continue;
    }
    if (arg === "--eth-rpc") {
      const val = argv[i + 1];
      if (!val || val.startsWith("--")) {
        throw new Error("Missing value for --eth-rpc.");
      }
      opts.ethRpcUrl = val;
      i += 1;
      continue;
    }
    throw new Error(`Unknown CLI option: ${arg}`);
  }

  return opts;
}

async function main() {
  let opts;
  try {
    opts = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exitCode = 2;
    return;
  }

  if (opts.help) {
    process.stdout.write(
      [
        "Usage: node scripts/update-market.mjs [options]",
        "",
        "Options:",
        "  --out <path>           Output market.json path (default: data/market.json)",
        "  --eth-rpc <url>        Optional Ethereum JSON-RPC URL for eth_gasPrice (or ETH_RPC_URL)",
        "  --soft-fail            Exit 0 when all sources fail (any existing file is kept)",
        "  --no-rate-limit        Do not skip when the existing file is under 10 minutes old",
        "  -h, --help             Show this help message",
        "",
      ].join("\n"),
    );
    return;
  }

  const result = await runUpdate({
    outputPath: opts.outputPath,
    ethRpcUrl: opts.ethRpcUrl,
    rateLimit: opts.rateLimit,
  });

  if (!result.ok) {
    process.stderr.write(`Market snapshot update failed (${result.reason}): ${result.error}\n`);
    process.exitCode = opts.softFail ? 0 : 1;
    return;
  }

  if (result.skipped) {
    process.stdout.write(`${JSON.stringify({ skipped: true, reason: result.reason })}\n`);
    return;
  }

  process.stdout.write(
    `${JSON.stringify({
      ok: true,
      generated_at: result.payload.generated_at,
      eth_usd: result.payload.eth_usd,
      sol_usd: result.payload.sol_usd,
      pol_usd: result.payload.pol_usd,
      bnb_usd: result.payload.bnb_usd,
      btc_usd: result.payload.btc_usd,
      noid_usd: result.payload.noid_usd,
      top_producer_share_pct: result.payload.parano1d.top_producer_share_pct,
      share_check: result.shareDiag,
    })}\n`,
  );
}

const isDirectRun =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((err) => {
    process.stderr.write(`Fatal error: ${err && err.message ? err.message : String(err)}\n`);
    process.exitCode = 1;
  });
}
