#!/usr/bin/env node
/**
 * Read-only, zero-key Nostr offer alert bot for the No1d Swap public bulletin board.
 *
 * Pure Node.js ESM with zero external dependencies. A standalone operator tool: it is NOT part of
 * the published site (the Pages workflow copies only index.html, assets, js and styles).
 *
 * What it does:
 * - Polls the Nostr relays (default: the three site relays) once (`--once`, the default) or every
 *   `--interval <sec>` seconds (minimum 30), through the site's hardened updater
 *   (`runUpdateOffers` in `update-offers.mjs`): every event's NIP-01 id, BIP-340 signature, NIP-13
 *   proof of work, NIP-40 expiry, and `no1dinv1:` invitation is verified there, and the result is
 *   re-validated through `parseOffersSnapshot()` before anything is alerted. No unverified relay
 *   event is ever trusted.
 * - Remembers which verified offers it has already announced in a local state file (`--state`,
 *   mode 0600, written atomically, symlinks refused) so a restart never alerts twice.
 * - Formats a short plain-text alert for each new offer (pair, network, amounts, implied rate,
 *   expiry, a sanitized note, and the board link). Amounts and addresses come only from the decoded
 *   invitation; the only free relay text shown is the note, stripped of control, bidi, markdown,
 *   mention, and link characters.
 * - `--dry-run` (the default) prints alerts to stdout and sends nothing. `--send` pushes them to
 *   Telegram (`TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID`) and/or Discord (`DISCORD_WEBHOOK_URL`).
 *
 * Secrets are read ONLY from those environment variables, never from the command line, and are
 * scrubbed from every log line and error. Sinks are HTTPS-only and host-pinned
 * (`https://api.telegram.org/`, `https://discord.com/api/webhooks/`) with a 10 second timeout and
 * no redirects. The bot holds no keys, signs nothing, and never touches funds.
 *
 * Alerts are information only. Never send funds because of a message: every term is checked inside
 * the desktop program.
 */

import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { sanitizeDisplayText } from "../js/invite-codec.js";
import { parseOffersSnapshot } from "../js/offers-data.js";
import {
  DEFAULT_MIN_POW_BITS,
  DEFAULT_RELAYS,
  PUBLIC_WEB_BOARD_TAG,
  runUpdateOffers,
} from "./update-offers.mjs";

export const BOARD_URL = "https://no1dswap.github.io/#bulletin-board";
export const MIN_INTERVAL_SECONDS = 30;
export const SEND_TIMEOUT_MS = 10_000;
export const DEFAULT_STATE_FILE = "offer-alert-state.json";
export const DEFAULT_MAX_ALERTS = 10;
export const MAX_ALERTS_LIMIT = 50;
export const MAX_STATE_BYTES = 1_048_576;
export const MAX_STATE_ENTRIES = 2000;
export const STATE_GRACE_MS = 60 * 60 * 1000;
export const MAX_ALERT_CHARS = 1500;
export const MAX_NOTE_CHARS = 140;
export const TELEGRAM_HOST = "api.telegram.org";
export const DISCORD_HOST = "discord.com";

const TELEGRAM_TOKEN_RE = /^[0-9]{5,16}:[A-Za-z0-9_-]{30,64}$/;
const TELEGRAM_CHAT_ID_RE = /^(?:-?[0-9]{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/;
const DISCORD_PATH_RE = /^\/api\/webhooks\/[0-9]{15,25}\/[A-Za-z0-9_-]{20,100}$/;
const HEX64_RE = /^[0-9a-f]{64}$/;

const SECRET_OPTION_RE = /token|webhook|secret|password|chat|key|bot|discord|telegram/i;

// ---------------------------------------------------------------------------
// Secret scrubbing
// ---------------------------------------------------------------------------

/**
 * Removes Telegram bot tokens, Discord webhook URLs and any caller-supplied secret strings from
 * `text`. Used on every log line and error the bot prints.
 * @param {unknown} text
 * @param {Array<string|undefined|null>} [secrets]
 * @returns {string}
 */
export function redactSecrets(text, secrets = []) {
  let out = String(text === undefined || text === null ? "" : text);
  for (const s of secrets) {
    if (typeof s === "string" && s.length >= 4) out = out.split(s).join("[redacted]");
  }
  return out
    .replace(/\bbot[0-9]{5,16}:[A-Za-z0-9_-]{20,}/gi, "bot[redacted]")
    .replace(/\b[0-9]{5,16}:[A-Za-z0-9_-]{30,}/g, "[redacted]")
    .replace(/https?:\/\/(?:[A-Za-z0-9-]+\.)?discord(?:app)?\.com\/api\/webhooks\/[^\s"'<>)]*/gi, "[redacted webhook]")
    .replace(/\/api\/webhooks\/[0-9]+\/[A-Za-z0-9_-]+/g, "/api/webhooks/[redacted]");
}

// ---------------------------------------------------------------------------
// Alert text
// ---------------------------------------------------------------------------

/**
 * Sanitizes free relay text for a plain-text chat message: strips control, bidi, zero-width, and
 * other invisible characters, links, mentions, and the characters Markdown or Discord render
 * (`* _ ~ | ` > < [ ] ( ) \ # @`), collapses whitespace, and caps the length.
 * @param {unknown} text
 * @param {number} [maxLen]
 * @returns {string}
 */
export function sanitizeAlertText(text, maxLen = MAX_NOTE_CHARS) {
  if (typeof text !== "string") return "";
  const noLinks = text
    .replace(/\b(?:https?|ftp|wss?|file|data|javascript|no1d-invite):[^\s]*/gi, "")
    .replace(/\bwww\.[^\s]*/gi, "")
    .replace(/no1dinv1:[^\s]*/gi, "");
  const safe = sanitizeDisplayText(noLinks, Math.max(maxLen * 2, maxLen))
    .replace(/[*_~|`><\[\]()\\#@{}^]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = [...safe];
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join("").trim()}…` : safe;
}

function groupedDecimal(decimalStr) {
  const [w, f] = String(decimalStr).split(".");
  const grouped = w.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return f === undefined ? grouped : `${grouped}.${f}`;
}

function formatExpiry(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "unknown";
  const d = new Date(ms);
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(d.getUTCFullYear(), 4)}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

/**
 * Builds the plain-text alert for one validated offer (an entry of `parseOffersSnapshot().offers`).
 * Every amount, asset, network, and rate is taken from the decoded invitation; only the note is
 * relay-supplied free text and it is sanitized.
 * @param {object} offer
 * @returns {string}
 */
export function formatOfferAlert(offer) {
  const f = offer.decoded.fields;
  // Asset, network label, and rate text are produced by the invitation codec (fixed constants and
  // exact decimals), not by the relay: strip only control and bidi characters, keep the wording.
  const asset = sanitizeDisplayText(f.asset || "ETH", 8) || "?";
  const label = sanitizeDisplayText(f.network_label || f.network || "unknown network", 60);
  const rate = offer.decoded.rate;
  const rateText =
    rate && rate.quoteInNoidLabel ? sanitizeDisplayText(rate.quoteInNoidLabel, 80) : "n/a";
  const lines = [
    `New No1d Swap offer: NOID / ${asset}`,
    `Network: ${label}`,
    `Bob gives: ${groupedDecimal(f.quote_amount || f.eth_amount || "?")} ${asset}`,
    `Bob wants: ${groupedDecimal(f.noid_amount)} NOID`,
    `Implied rate: ${rateText}`,
    `Expires: ${formatExpiry(offer.expiresAtUtc)}`,
  ];
  if (f.network === "bsc" && (asset === "USDT" || asset === "USDC")) {
    lines.push(
      `Warning: ${asset} on BNB Smart Chain is a Binance-Peg bridged token custodied by Binance (custody, bridge, freeze, and depeg risk).`,
    );
  }
  const note = sanitizeAlertText(offer.note, MAX_NOTE_CHARS);
  if (note) lines.push(`Note (untrusted text from the poster): ${note}`);
  const id = typeof offer.eventId === "string" && HEX64_RE.test(offer.eventId) ? offer.eventId.slice(0, 12) : "unknown";
  lines.push(`Offer id: ${id}`);
  lines.push(`Board: ${BOARD_URL}`);
  lines.push("Alert only. Check every term inside the desktop program; never send funds from a message.");
  const text = lines.join("\n");
  const chars = [...text];
  return chars.length > MAX_ALERT_CHARS ? chars.slice(0, MAX_ALERT_CHARS).join("") : text;
}

// ---------------------------------------------------------------------------
// State file (seen offers)
// ---------------------------------------------------------------------------

/** Stable key for an offer's terms, so a maker re-posting identical terms is not re-announced. */
export function termsKey(offer) {
  return crypto
    .createHash("sha256")
    .update(`${offer.pubkey}\n${offer.d}\n${offer.decoded.canonicalCode}`)
    .digest("hex")
    .slice(0, 32);
}

function emptyState() {
  return { v: 1, entries: [] };
}

function normalizeEntries(rawEntries) {
  const out = [];
  for (const e of Array.isArray(rawEntries) ? rawEntries : []) {
    if (!e || typeof e !== "object") continue;
    if (typeof e.id !== "string" || !HEX64_RE.test(e.id)) continue;
    if (typeof e.k !== "string" || !/^[0-9a-f]{32}$/.test(e.k)) continue;
    if (typeof e.exp !== "number" || !Number.isSafeInteger(e.exp) || e.exp < 0) continue;
    out.push({ id: e.id, k: e.k, exp: e.exp });
  }
  return out;
}

/**
 * Loads the seen-offers state. A missing file is an empty state; a symlink, non-regular file,
 * oversized file, or malformed JSON is refused (never silently reset, which could re-alert).
 * @param {string} statePath
 * @returns {Promise<{ok:true, state:{v:1, entries:Array}}|{ok:false, reason:string}>}
 */
export async function loadState(statePath) {
  let st;
  try {
    st = await fs.lstat(statePath);
  } catch (err) {
    if (err && err.code === "ENOENT") return { ok: true, state: emptyState() };
    return { ok: false, reason: "state file could not be inspected" };
  }
  if (st.isSymbolicLink()) return { ok: false, reason: "state file is a symlink (refused)" };
  if (!st.isFile()) return { ok: false, reason: "state path is not a regular file (refused)" };
  if (st.size > MAX_STATE_BYTES) return { ok: false, reason: "state file is too large (refused)" };
  let text;
  try {
    text = await fs.readFile(statePath, "utf8");
  } catch {
    return { ok: false, reason: "state file could not be read" };
  }
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return { ok: false, reason: "state file is not valid JSON (delete it to start fresh)" };
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj) || obj.v !== 1) {
    return { ok: false, reason: "state file has an unsupported format (delete it to start fresh)" };
  }
  return { ok: true, state: { v: 1, entries: normalizeEntries(obj.entries) } };
}

/**
 * Atomically writes the state (temp file created exclusively with mode 0600 in the same
 * directory, flushed, then renamed). Refuses to write through a symlink or onto a non-regular file.
 * @param {string} statePath
 * @param {{entries:Array}} state
 * @returns {Promise<{ok:true}|{ok:false, reason:string}>}
 */
export async function saveState(statePath, state) {
  try {
    const st = await fs.lstat(statePath);
    if (st.isSymbolicLink()) return { ok: false, reason: "state file is a symlink (refused)" };
    if (!st.isFile()) return { ok: false, reason: "state path is not a regular file (refused)" };
  } catch (err) {
    if (!err || err.code !== "ENOENT") return { ok: false, reason: "state file could not be inspected" };
  }
  const entries = normalizeEntries(state.entries)
    .sort((a, b) => b.exp - a.exp)
    .slice(0, MAX_STATE_ENTRIES);
  const body = `${JSON.stringify({ v: 1, entries }, null, 1)}\n`;
  const dir = path.dirname(statePath);
  const tmp = path.join(dir, `.${path.basename(statePath)}.${crypto.randomBytes(8).toString("hex")}.tmp`);
  let handle;
  try {
    handle = await fs.open(tmp, "wx", 0o600);
    await handle.writeFile(body, "utf8");
    await handle.sync();
    await handle.close();
    handle = null;
    await fs.chmod(tmp, 0o600);
    await fs.rename(tmp, statePath);
    return { ok: true };
  } catch {
    if (handle) await handle.close().catch(() => {});
    await fs.rm(tmp, { force: true }).catch(() => {});
    return { ok: false, reason: "state file could not be written" };
  }
}

// ---------------------------------------------------------------------------
// Webhook sinks (HTTPS only, host-pinned, scrubbed errors)
// ---------------------------------------------------------------------------

/**
 * Validates Telegram settings from the environment values. Returns `{ok:true, token, chatId}` or
 * `{ok:false, reason}`; the reason never contains the values.
 */
export function validateTelegramConfig(token, chatId) {
  if (typeof token !== "string" || !TELEGRAM_TOKEN_RE.test(token)) {
    return { ok: false, reason: "TELEGRAM_BOT_TOKEN is missing or malformed" };
  }
  if (typeof chatId !== "string" || !TELEGRAM_CHAT_ID_RE.test(chatId)) {
    return { ok: false, reason: "TELEGRAM_CHAT_ID is missing or malformed" };
  }
  return { ok: true, token, chatId };
}

/**
 * Validates a Discord webhook URL: HTTPS, exactly `discord.com/api/webhooks/<id>/<token>`, no
 * credentials, port, query, or fragment. The reason never contains the URL.
 */
export function validateDiscordWebhookUrl(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 300) {
    return { ok: false, reason: "DISCORD_WEBHOOK_URL is missing or malformed" };
  }
  let u;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, reason: "DISCORD_WEBHOOK_URL is missing or malformed" };
  }
  if (
    u.protocol !== "https:" ||
    u.hostname !== DISCORD_HOST ||
    u.port !== "" ||
    u.username !== "" ||
    u.password !== "" ||
    u.search !== "" ||
    u.hash !== "" ||
    !DISCORD_PATH_RE.test(u.pathname) ||
    raw !== `https://${DISCORD_HOST}${u.pathname}`
  ) {
    return { ok: false, reason: "DISCORD_WEBHOOK_URL must be https://discord.com/api/webhooks/<id>/<token>" };
  }
  return { ok: true, url: raw };
}

/**
 * Reads and validates the sinks configured in `env`. Partial or malformed configuration is an
 * error (it would otherwise silently send nothing).
 * @param {Record<string, string|undefined>} env
 */
export function resolveSinks(env) {
  const sinks = [];
  const errors = [];
  // An empty variable counts as unset (a common way to switch one sink off).
  const read = (name) => (typeof env[name] === "string" && env[name].trim() !== "" ? env[name] : undefined);
  const tg = read("TELEGRAM_BOT_TOKEN");
  const chat = read("TELEGRAM_CHAT_ID");
  const hook = read("DISCORD_WEBHOOK_URL");
  if (tg !== undefined || chat !== undefined) {
    const v = validateTelegramConfig(tg, chat);
    if (v.ok) sinks.push({ kind: "telegram", token: v.token, chatId: v.chatId });
    else errors.push(v.reason);
  }
  if (hook !== undefined) {
    const v = validateDiscordWebhookUrl(hook);
    if (v.ok) sinks.push({ kind: "discord", url: v.url });
    else errors.push(v.reason);
  }
  return { sinks, errors };
}

async function postJson(url, payload, { fetchImpl, timeoutMs }) {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    redirect: "error",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response || response.ok !== true) {
    const status = response && Number.isInteger(response.status) ? response.status : "error";
    throw Object.assign(new Error(`HTTP ${status}`), { safe: true });
  }
}

function describeSendFailure(err, secrets) {
  if (err && err.safe === true && typeof err.message === "string") return redactSecrets(err.message, secrets);
  if (err && (err.name === "TimeoutError" || err.name === "AbortError")) return "timed out";
  return "network error";
}

/**
 * Sends `text` to Telegram as plain text (no parse mode, link previews off).
 * @returns {Promise<{ok:boolean, sink:"telegram", error?:string}>}
 */
export async function sendTelegram({ token, chatId, text, fetchImpl = globalThis.fetch, timeoutMs = SEND_TIMEOUT_MS }) {
  const cfg = validateTelegramConfig(token, chatId);
  if (!cfg.ok) return { ok: false, sink: "telegram", error: cfg.reason };
  const url = `https://${TELEGRAM_HOST}/bot${token}/sendMessage`;
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.hostname !== TELEGRAM_HOST || parsed.port !== "") {
    return { ok: false, sink: "telegram", error: "refused non-Telegram host" };
  }
  try {
    await postJson(url, { chat_id: chatId, text, disable_web_page_preview: true }, { fetchImpl, timeoutMs });
    return { ok: true, sink: "telegram" };
  } catch (err) {
    return { ok: false, sink: "telegram", error: describeSendFailure(err, [token, chatId, url]) };
  }
}

/**
 * Sends `text` to a Discord webhook with all mentions disabled.
 * @returns {Promise<{ok:boolean, sink:"discord", error?:string}>}
 */
export async function sendDiscord({ webhookUrl, text, fetchImpl = globalThis.fetch, timeoutMs = SEND_TIMEOUT_MS }) {
  const cfg = validateDiscordWebhookUrl(webhookUrl);
  if (!cfg.ok) return { ok: false, sink: "discord", error: cfg.reason };
  try {
    await postJson(
      webhookUrl,
      { content: text, allowed_mentions: { parse: [] } },
      { fetchImpl, timeoutMs },
    );
    return { ok: true, sink: "discord" };
  } catch (err) {
    return { ok: false, sink: "discord", error: describeSendFailure(err, [webhookUrl]) };
  }
}

// ---------------------------------------------------------------------------
// Polling
// ---------------------------------------------------------------------------

async function defaultFetchSnapshot({ relays, minPowBits, boardTag, nowMs, queryRelayImpl }) {
  // The hardened updater writes its result to a path; use a private scratch directory and read the
  // validated payload back from its return value. Nothing is written to the site's data folder.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "noid-alert-"));
  try {
    const result = await runUpdateOffers({
      outputPath: path.join(dir, "offers.json"),
      relays,
      minPowBits,
      boardTag,
      nowMs,
      force: true,
      queryRelayImpl,
    });
    if (!result.ok) return { ok: false, reason: result.reason || "relay poll failed" };
    return { ok: true, snapshot: result.payload };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Runs one poll: fetch and verify offers, drop those already announced, alert (or print) the rest,
 * and persist the state.
 *
 * Dry run prints and never persists, so a later `--send` run still announces those offers.
 * An offer is recorded as seen once at least one sink accepted it; if every sink fails it is
 * retried on the next poll.
 *
 * @param {object} opts
 * @param {string[]} [opts.relays]
 * @param {number} [opts.minPowBits]
 * @param {string} [opts.boardTag]
 * @param {string} opts.statePath
 * @param {boolean} [opts.send]
 * @param {Array<object>} [opts.sinks] result of `resolveSinks().sinks`
 * @param {number} [opts.maxAlerts]
 * @param {number} [opts.nowMs]
 * @param {(msg: string) => void} [opts.out] stdout writer
 * @param {(msg: string) => void} [opts.err] stderr writer
 * @param {Set<string>} [opts.memory] in-process dedupe set for dry-run loops
 * @param {Function} [opts.fetchSnapshot] injectable poller (tests)
 * @param {Function} [opts.fetchImpl] injectable fetch (tests)
 * @param {Function} [opts.queryRelayImpl] injectable relay query (tests)
 */
export async function pollOnce({
  relays = DEFAULT_RELAYS,
  minPowBits = DEFAULT_MIN_POW_BITS,
  boardTag = PUBLIC_WEB_BOARD_TAG,
  statePath,
  send = false,
  sinks = [],
  maxAlerts = DEFAULT_MAX_ALERTS,
  nowMs = Date.now(),
  out = (m) => process.stdout.write(`${m}\n`),
  err = (m) => process.stderr.write(`${m}\n`),
  memory = new Set(),
  fetchSnapshot = defaultFetchSnapshot,
  fetchImpl = globalThis.fetch,
  queryRelayImpl = null,
} = {}) {
  const secrets = sinks.flatMap((s) => [s.token, s.chatId, s.url]);
  const loaded = await loadState(statePath);
  if (!loaded.ok) {
    err(`State error: ${loaded.reason}`);
    return { ok: false, reason: "state" };
  }

  let polled;
  try {
    polled = await fetchSnapshot({ relays, minPowBits, boardTag, nowMs, queryRelayImpl });
  } catch (e) {
    err(`Relay poll failed: ${redactSecrets(e && e.message, secrets)}`);
    return { ok: false, reason: "poll" };
  }
  if (!polled || polled.ok !== true) {
    err(`Relay poll failed: ${redactSecrets(polled && polled.reason, secrets)}`);
    return { ok: false, reason: "poll" };
  }

  // Never trust the poller's output: re-validate every offer from its invitation code.
  const snap = parseOffersSnapshot(polled.snapshot, nowMs);
  if (!snap.ok || !snap.offersVisible || snap.isSample) {
    err("Relay poll produced no usable offers snapshot.");
    return { ok: false, reason: "snapshot" };
  }

  const entries = loaded.state.entries.filter((e) => e.exp >= nowMs - STATE_GRACE_MS);
  const seenIds = new Set(entries.map((e) => e.id));
  const seenTerms = new Set(entries.map((e) => e.k));

  // A maker renewing the same terms keeps the stored entry alive: extend its expiry so the still
  // live offer is not announced again once the original expiry (plus the grace period) has passed.
  const entryByTerms = new Map(entries.map((e) => [e.k, e]));
  let needsSave = false;
  for (const o of snap.offers) {
    const known = entryByTerms.get(termsKey(o));
    if (known && o.expiresAtMs > known.exp) {
      known.exp = o.expiresAtMs;
      needsSave = true;
    }
  }

  const fresh = snap.offers.filter((o) => {
    const k = termsKey(o);
    return !seenIds.has(o.eventId) && !seenTerms.has(k) && !memory.has(o.eventId) && !memory.has(k);
  });

  const batch = fresh.slice(0, Math.max(1, Math.min(maxAlerts, MAX_ALERTS_LIMIT)));
  let sent = 0;
  let failed = 0;

  for (const offer of batch) {
    const text = formatOfferAlert(offer);
    if (!send) {
      out(`--- dry run: nothing is sent ---\n${text}\n`);
      memory.add(offer.eventId);
      memory.add(termsKey(offer));
      continue;
    }
    const results = [];
    for (const sink of sinks) {
      if (sink.kind === "telegram") {
        results.push(await sendTelegram({ token: sink.token, chatId: sink.chatId, text, fetchImpl }));
      } else if (sink.kind === "discord") {
        results.push(await sendDiscord({ webhookUrl: sink.url, text, fetchImpl }));
      }
    }
    for (const r of results) {
      if (!r.ok) err(`Send to ${r.sink} failed: ${redactSecrets(r.error, secrets)}`);
    }
    if (results.some((r) => r.ok)) {
      sent += 1;
      // Persist after every delivered offer so a crash mid-batch never re-announces it.
      entries.push({ id: offer.eventId, k: termsKey(offer), exp: offer.expiresAtMs });
      const saved = await saveState(statePath, { entries });
      if (!saved.ok) {
        err(`State error: ${saved.reason}`);
        return { ok: false, reason: "state-write", sent, failed };
      }
      needsSave = false;
    } else {
      failed += 1;
    }
  }

  if (send && needsSave) {
    const saved = await saveState(statePath, { entries });
    if (!saved.ok) {
      err(`State error: ${saved.reason}`);
      return { ok: false, reason: "state-write", sent, failed };
    }
  }

  const deferred = fresh.length - batch.length;
  out(
    JSON.stringify({
      verified: snap.offers.length,
      new: fresh.length,
      alerted: send ? sent : 0,
      dry_run: !send,
      failed,
      deferred,
    }),
  );
  return { ok: true, verified: snap.offers.length, fresh: fresh.length, sent, failed, deferred };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function safeOptionName(arg) {
  return /^--[a-z][a-z0-9-]{0,30}$/.test(arg) && !SECRET_OPTION_RE.test(arg) ? arg : "(value hidden)";
}

/**
 * Parses CLI arguments. Secrets are never accepted on the command line; any option or value that
 * could carry one is refused without being echoed.
 * @param {string[]} argv
 * @param {Record<string, string|undefined>} [env]
 */
export function parseBotArgs(argv, env = {}) {
  const opts = {
    once: true,
    intervalSeconds: null,
    relays: null,
    statePath: DEFAULT_STATE_FILE,
    minPowBits: DEFAULT_MIN_POW_BITS,
    send: false,
    maxAlerts: DEFAULT_MAX_ALERTS,
    help: false,
  };
  let sawDryRun = false;
  let sawOnce = false;
  const envRelays = typeof env.NOSTR_RELAYS === "string" && env.NOSTR_RELAYS.trim()
    ? env.NOSTR_RELAYS.split(",").map((s) => s.trim()).filter(Boolean)
    : null;
  opts.relays = envRelays;

  const value = (i, name) => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) throw new Error(`Missing value for ${name}.`);
    return v;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
      return opts;
    }
    if (arg === "--once") {
      sawOnce = true;
      opts.once = true;
      continue;
    }
    if (arg === "--dry-run") {
      sawDryRun = true;
      continue;
    }
    if (arg === "--send") {
      opts.send = true;
      continue;
    }
    if (arg === "--interval") {
      const v = value(i, "--interval");
      if (!/^\d{1,6}$/.test(v)) throw new Error("--interval must be a whole number of seconds.");
      const n = Number(v);
      if (n < MIN_INTERVAL_SECONDS) throw new Error(`--interval must be at least ${MIN_INTERVAL_SECONDS} seconds.`);
      opts.intervalSeconds = n;
      opts.once = false;
      i += 1;
      continue;
    }
    if (arg === "--relays") {
      opts.relays = value(i, "--relays").split(",").map((s) => s.trim()).filter(Boolean);
      i += 1;
      continue;
    }
    if (arg === "--state") {
      const v = value(i, "--state");
      if (!v.trim() || v.includes("\0")) throw new Error("--state needs a file path.");
      opts.statePath = v;
      i += 1;
      continue;
    }
    if (arg === "--min-pow") {
      const v = value(i, "--min-pow");
      if (!/^\d{1,3}$/.test(v) || Number(v) > 256) throw new Error("--min-pow must be between 0 and 256.");
      opts.minPowBits = Number(v);
      i += 1;
      continue;
    }
    if (arg === "--max-alerts") {
      const v = value(i, "--max-alerts");
      if (!/^\d{1,3}$/.test(v) || Number(v) < 1 || Number(v) > MAX_ALERTS_LIMIT) {
        throw new Error(`--max-alerts must be between 1 and ${MAX_ALERTS_LIMIT}.`);
      }
      opts.maxAlerts = Number(v);
      i += 1;
      continue;
    }
    if (arg.startsWith("--") && SECRET_OPTION_RE.test(arg)) {
      throw new Error(
        "Secrets are never accepted on the command line. Set TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, and/or DISCORD_WEBHOOK_URL in the environment.",
      );
    }
    throw new Error(`Unknown option: ${safeOptionName(arg)}.`);
  }

  if (sawDryRun && opts.send) throw new Error("--dry-run and --send cannot be combined.");
  if (sawOnce && opts.intervalSeconds !== null) throw new Error("--once and --interval cannot be combined.");
  return opts;
}

const HELP_TEXT = [
  "Usage: node scripts/offer-alert-bot.mjs [options]",
  "",
  "Read-only alerts for new verified offers on the No1d Swap bulletin board.",
  "",
  "Options:",
  "  --once                 Poll once and exit (default)",
  "  --interval <sec>       Poll every <sec> seconds (minimum 30)",
  "  --relays <csv>         Comma-separated wss:// relays (or NOSTR_RELAYS; default: the 3 site relays)",
  "  --state <file>         Seen-offers state file, mode 0600 (default: ./offer-alert-state.json)",
  "  --min-pow <bits>       Minimum NIP-13 proof of work (default: 16)",
  "  --max-alerts <n>       Most alerts per poll, 1-50 (default: 10)",
  "  --dry-run              Print alerts, send nothing, keep no state (default)",
  "  --send                 Send alerts to the sinks configured in the environment",
  "  -h, --help             Show this help",
  "",
  "Environment (secrets are never read from the command line):",
  "  TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID    Telegram sink (api.telegram.org only)",
  "  DISCORD_WEBHOOK_URL                      Discord sink (discord.com/api/webhooks only)",
  "",
].join("\n");

function sleep(ms, signal) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true },
    );
  });
}

/**
 * CLI entry point. Returns the process exit code.
 * @param {string[]} argv
 * @param {Record<string, string|undefined>} env
 * @param {object} [deps] injectable `out`, `err`, `fetchImpl`, `fetchSnapshot`, `signal`
 */
export async function runBot(argv, env, deps = {}) {
  const out = deps.out || ((m) => process.stdout.write(`${m}\n`));
  const err = deps.err || ((m) => process.stderr.write(`${m}\n`));
  let opts;
  try {
    opts = parseBotArgs(argv, env);
  } catch (e) {
    err(`Error: ${e.message}`);
    return 2;
  }
  if (opts.help) {
    out(HELP_TEXT.trimEnd());
    return 0;
  }

  let sinks = [];
  if (opts.send) {
    const resolved = resolveSinks(env);
    if (resolved.errors.length > 0) {
      err(`Error: ${resolved.errors.join("; ")}`);
      return 2;
    }
    if (resolved.sinks.length === 0) {
      err("Error: --send needs TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID and/or DISCORD_WEBHOOK_URL in the environment.");
      return 2;
    }
    sinks = resolved.sinks;
  }

  const memory = new Set();
  const controller = new AbortController();
  const signal = deps.signal || controller.signal;
  if (!deps.signal) {
    for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, () => controller.abort());
  }

  const pollArgs = {
    relays: opts.relays || [...DEFAULT_RELAYS],
    minPowBits: opts.minPowBits,
    statePath: path.resolve(opts.statePath),
    send: opts.send,
    sinks,
    maxAlerts: opts.maxAlerts,
    out,
    err,
    memory,
    fetchImpl: deps.fetchImpl || globalThis.fetch,
    ...(deps.fetchSnapshot ? { fetchSnapshot: deps.fetchSnapshot } : {}),
    ...(deps.queryRelayImpl ? { queryRelayImpl: deps.queryRelayImpl } : {}),
  };

  if (opts.once) {
    const res = await pollOnce({ ...pollArgs, nowMs: deps.nowMs ?? Date.now() });
    return res.ok ? 0 : 1;
  }

  while (!signal.aborted) {
    await pollOnce({ ...pollArgs, nowMs: deps.nowMs ?? Date.now() });
    if (signal.aborted) break;
    await sleep(opts.intervalSeconds * 1000, signal);
  }
  return 0;
}

const isDirectRun =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runBot(process.argv.slice(2), process.env).then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      process.stderr.write(`Error: ${redactSecrets(e && e.message)}\n`);
      process.exitCode = 1;
    },
  );
}
