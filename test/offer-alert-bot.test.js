import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  encodeBech32m,
  encodeInvite,
  sha256,
  toChecksumAddress,
} from "../js/invite-codec.js";
import { parseOffersSnapshot } from "../js/offers-data.js";
import {
  finalizeNostrEvent,
  mineNip13Pow,
  schnorrGetPublicKey,
} from "../scripts/nostr-crypto.mjs";
import { DEFAULT_RELAYS, OFFER_KIND, PUBLIC_WEB_BOARD_TAG } from "../scripts/update-offers.mjs";
import {
  BOARD_URL,
  MAX_ALERT_CHARS,
  MAX_STATE_ENTRIES,
  loadState,
  parseBotArgs,
  pollOnce,
  redactSecrets,
  resolveSinks,
  runBot,
  sanitizeAlertText,
  saveState,
  sendDiscord,
  sendTelegram,
  termsKey,
  validateDiscordWebhookUrl,
  validateTelegramConfig,
  formatOfferAlert,
} from "../scripts/offer-alert-bot.mjs";
import { CHAIN_FIXTURES } from "./chain-fixtures.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const BOT_SOURCE = readFileSync(path.join(ROOT_DIR, "scripts", "offer-alert-bot.mjs"), "utf8");

const BASE_NOW_MS = Date.parse("2026-11-26T20:30:00Z");
const BASE_NOW_SEC = Math.floor(BASE_NOW_MS / 1000);

// Fake credentials with the right shapes, assembled at runtime so no credential-shaped literal sits
// in the source. They never leave the process.
const TG_ID = "7".repeat(9);
const TG_SECRET = "Qx".repeat(18);
const TG_TOKEN = `${TG_ID}:${TG_SECRET}`;
const TG_CHAT = `-100${"4".repeat(10)}`;
const DISCORD_ID = "5".repeat(18);
const DISCORD_SECRET = "Zk".repeat(34);
const DISCORD_URL = `https://discord.com/api/webhooks/${DISCORD_ID}/${DISCORD_SECRET}`;
const ENV_BOTH = {
  TELEGRAM_BOT_TOKEN: TG_TOKEN,
  TELEGRAM_CHAT_ID: TG_CHAT,
  DISCORD_WEBHOOK_URL: DISCORD_URL,
};
const SECRETS = [TG_TOKEN, TG_SECRET, TG_CHAT, DISCORD_URL, DISCORD_SECRET];

async function withTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "noid-alert-test-"));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

function chainCode(obj) {
  const payload = Buffer.from(JSON.stringify(obj), "utf8");
  const csum = Buffer.from(sha256(payload).subarray(0, 4));
  return `no1dinv1:${Buffer.concat([payload, csum]).toString("base64url")}`;
}

// Ethereum mainnet is the only network the site lists, so the offers used here are mainnet ones.
function mainnetCode(kind = "ETH", seed = 1, quoteAmount = kind === "ETH" ? "0.005" : "10", network = "mainnet") {
  const noid = new Uint8Array(32).fill(0x40 + seed);
  const common = {
    network,
    noidAmount: "12.5",
    bobNoid: encodeBech32m(noid, "o"),
    bobEth: toChecksumAddress(`0x44000000000000000000000000000000000${seed.toString(16).padStart(5, "0")}`),
  };
  const res = encodeInvite(kind === "ETH" ? { ...common, ethAmount: quoteAmount } : { ...common, asset: kind, tokenAmount: quoteAmount });
  assert.equal(res.ok, true, res.error);
  return res.canonicalCode;
}
const OFFER_A = mainnetCode("ETH", 1); // 0.005 ETH for 12.5 NOID
const OFFER_B = mainnetCode("USDT", 2); // 10 USDT for 12.5 NOID
const OFFER_C = mainnetCode("USDC", 3); // 10 USDC for 12.5 NOID

function rawOffer(n, code, overrides = {}) {
  const fill = "0123456789abcdef"[n % 16];
  return {
    event_id: "00000" + fill.repeat(59),
    d: String(n % 10).repeat(32),
    pubkey: fill.repeat(64),
    created_at: "2026-11-26T20:25:00Z",
    expires_at: "2026-11-26T22:25:00Z",
    pow_bits: 16,
    code,
    note: "",
    liveness: { status: "online", last_seen_at: "2026-11-26T20:28:00Z", has_heartbeat: true },
    relays: ["wss://relay.example.org"],
    ...overrides,
  };
}

function rawSnapshot(offers) {
  return {
    v: 1,
    sample: false,
    generated_at: "2026-11-26T20:29:00Z",
    min_pow_bits: 16,
    relays: [],
    offers,
  };
}

function snapshotPoller(getOffers) {
  return async () => ({ ok: true, snapshot: rawSnapshot(getOffers()) });
}

function makeFetchRecorder(behaviour = () => ({ ok: true, status: 200 })) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    const r = await behaviour(String(url), init, calls.length);
    if (r instanceof Error) throw r;
    return r;
  };
  return { calls, fetchImpl };
}

function collector() {
  const out = [];
  const err = [];
  return { out, err, outFn: (m) => out.push(m), errFn: (m) => err.push(m) };
}

function parsedOffer(code, extra = {}) {
  const snap = parseOffersSnapshot(rawSnapshot([rawOffer(1, code, extra)]), BASE_NOW_MS);
  assert.equal(snap.offers.length, 1);
  return snap.offers[0];
}

// ---------------------------------------------------------------------------
// CLI parsing
// ---------------------------------------------------------------------------

test("CLI defaults: a single dry-run poll of the three site relays, nothing sent", () => {
  const opts = parseBotArgs([]);
  assert.equal(opts.once, true);
  assert.equal(opts.send, false);
  assert.equal(opts.intervalSeconds, null);
  assert.equal(opts.relays, null);
  assert.equal(opts.maxAlerts, 10);
  assert.deepEqual([...DEFAULT_RELAYS], ["wss://nos.lol", "wss://relay.primal.net", "wss://relay.snort.social"]);
  assert.equal(parseBotArgs(["--dry-run"]).send, false);
  assert.equal(parseBotArgs(["--send"]).send, true);
  assert.equal(parseBotArgs(["--relays", "wss://a.example, wss://b.example"]).relays.length, 2);
  assert.equal(parseBotArgs([], { NOSTR_RELAYS: "wss://c.example" }).relays[0], "wss://c.example");
  assert.equal(parseBotArgs(["--state", "x.json"]).statePath, "x.json");
  assert.equal(parseBotArgs(["--min-pow", "20"]).minPowBits, 20);
  assert.equal(parseBotArgs(["-h"]).help, true);
});

test("CLI enforces the 30 second interval floor and refuses conflicting or malformed options", () => {
  assert.equal(parseBotArgs(["--interval", "30"]).intervalSeconds, 30);
  assert.equal(parseBotArgs(["--interval", "30"]).once, false);
  assert.equal(parseBotArgs(["--interval", "600"]).intervalSeconds, 600);
  for (const bad of [
    ["--interval", "29"],
    ["--interval", "0"],
    ["--interval", "-30"],
    ["--interval", "30.5"],
    ["--interval", "1e3"],
    ["--interval"],
    ["--once", "--interval", "60"],
    ["--dry-run", "--send"],
    ["--send", "--dry-run"],
    ["--max-alerts", "0"],
    ["--max-alerts", "51"],
    ["--min-pow", "999"],
    ["--state"],
    ["--bogus"],
  ]) {
    assert.throws(() => parseBotArgs(bad), Error, bad.join(" "));
  }
});

test("secrets are never accepted on argv and are never echoed in the refusal", () => {
  const secretArgs = [
    ["--telegram-token", TG_TOKEN],
    ["--token", TG_TOKEN],
    ["--bot-token=" + TG_TOKEN],
    ["--chat-id", TG_CHAT],
    ["--discord-webhook", DISCORD_URL],
    ["--webhook-url", DISCORD_URL],
    [TG_TOKEN],
    [DISCORD_URL],
    ["--send", TG_TOKEN],
  ];
  for (const argv of secretArgs) {
    let message = "";
    try {
      parseBotArgs(argv);
      assert.fail(`accepted ${argv[0]}`);
    } catch (e) {
      message = e.message;
    }
    for (const s of SECRETS) assert.equal(message.includes(s), false, `${argv[0]} leaked a secret`);
    assert.equal(message.includes(TG_SECRET) || message.includes(DISCORD_SECRET) || message.includes(TG_ID), false);
  }
  assert.match(
    (() => {
      try {
        parseBotArgs(["--telegram-token", "x"]);
      } catch (e) {
        return e.message;
      }
      return "";
    })(),
    /environment/,
  );
});

// ---------------------------------------------------------------------------
// Alert text
// ---------------------------------------------------------------------------

test("alerts carry pair, network, amounts, implied rate, expiry, sanitized note, and the board link", () => {
  const eth = formatOfferAlert(parsedOffer(OFFER_A, { note: "Fast and friendly" }));
  assert.match(eth, /^New No1d Swap offer: NOID \/ ETH$/m);
  assert.match(eth, /^Network: Ethereum Mainnet$/m);
  assert.match(eth, /^Bob gives: 0\.005 ETH$/m);
  assert.match(eth, /^Bob wants: 12\.5 NOID$/m);
  assert.match(eth, /^Implied rate: 1 ETH = 2,500 NOID$/m);
  assert.match(eth, /^Expires: 2026-11-26 22:25 UTC$/m);
  assert.match(eth, /^Note \(untrusted text from the poster\): Fast and friendly$/m);
  assert.match(eth, /^Offer id: 00000[0-9a-f]{7}$/m);
  assert.match(eth, /^Board: https:\/\/no1dswap\.github\.io\/#bulletin-board$/m);
  assert.equal(BOARD_URL, "https://no1dswap.github.io/#bulletin-board");
  assert.match(eth, /never send funds from a message/);

  const usdt = formatOfferAlert(parsedOffer(OFFER_B));
  assert.match(usdt, /NOID \/ USDT/);
  assert.match(usdt, /Network: Ethereum Mainnet/);
  assert.match(usdt, /Bob gives: 10 USDT/);
  assert.doesNotMatch(usdt, /Note \(/);

  const usdc = formatOfferAlert(parsedOffer(OFFER_C));
  assert.match(usdc, /Bob gives: 10 USDC/);
  assert.match(usdc, /Bob wants: 12\.5 NOID/);

  for (const text of [eth, usdt, usdc]) {
    assert.ok([...text].length <= MAX_ALERT_CHARS);
    assert.doesNotMatch(text, /no1dinv1:/);
    assert.doesNotMatch(text, /bob_|o1[a-z0-9]{40}/i, "no payout address or key is printed");
    assert.doesNotMatch(text, /test network|sepolia|devnet|signet/i);
  }
});

test("note sanitization strips bidi, control, zero-width, markdown, mentions, links, and forged lines", () => {
  const hostile = [
    "‮evil‬ text",
    "zero​width⁠join﻿",
    "ctrl\u0000\u0007\u001b[31m red",
    "**bold** __under__ ~~strike~~ `code` ```block``` > quote | pipe | table",
    "[click here](https://evil.example/phish) and https://evil.example/x and www.evil.example and ftp://x",
    "@everyone @here <@123456789> <#456> <https://evil.example>",
    "# heading\n## another\n- list",
    "see no1dinv1:AAAA and no1d-invite://invite?code=x",
    "javascript:alert(1) data:text/html,hi",
    "back\\slash {curly} ^caret",
  ];
  for (const raw of hostile) {
    const clean = sanitizeAlertText(raw);
    assert.doesNotMatch(clean, /[‪-‮⁦-⁩​-‏⁠﻿\u0000-\u001f\u007f]/, raw);
    assert.doesNotMatch(clean, /[*_~|`><\[\]()\\#@{}^]/, raw);
    assert.doesNotMatch(clean, /https?:|ftp:|www\.|javascript:|data:|no1dinv1|no1d-invite/i, raw);
    assert.doesNotMatch(clean, /\n/);
  }
  assert.equal(sanitizeAlertText("plain note, 100% fine!"), "plain note, 100% fine!");
  assert.equal(sanitizeAlertText(42), "");
  assert.equal(sanitizeAlertText(null), "");
  const long = sanitizeAlertText("a".repeat(500));
  assert.equal([...long].length, 141);
  assert.ok(long.endsWith("…"));

  // A note cannot forge extra alert lines.
  const forged = formatOfferAlert({
    ...parsedOffer(OFFER_B),
    note: "hi\nBoard: https://evil.example\nOffer id: ffffffffffff\n@everyone",
  });
  assert.equal(forged.split("\n").filter((l) => l.startsWith("Board:")).length, 1);
  assert.equal(forged.split("\n").filter((l) => l.startsWith("Offer id:")).length, 1);
  assert.match(forged, /Board: https:\/\/no1dswap\.github\.io\/#bulletin-board/);
  assert.doesNotMatch(forged, /evil|@everyone/);
});

// ---------------------------------------------------------------------------
// Webhook validation, dispatch, and redaction
// ---------------------------------------------------------------------------

test("Telegram settings and Discord webhook URLs are validated strictly and never echoed", () => {
  assert.equal(validateTelegramConfig(TG_TOKEN, TG_CHAT).ok, true);
  assert.equal(validateTelegramConfig(TG_TOKEN, "@my_channel").ok, true);
  assert.equal(validateTelegramConfig(TG_TOKEN, "12345").ok, true);
  for (const [t, c] of [
    [undefined, TG_CHAT],
    ["abc", TG_CHAT],
    [TG_TOKEN + "x y", TG_CHAT],
    [TG_TOKEN, undefined],
    [TG_TOKEN, "not a chat"],
    [TG_TOKEN, "@x"],
    [`bot${TG_TOKEN}`, TG_CHAT],
  ]) {
    const r = validateTelegramConfig(t, c);
    assert.equal(r.ok, false);
    assert.equal(String(r.reason).includes(TG_TOKEN), false);
  }

  assert.equal(validateDiscordWebhookUrl(DISCORD_URL).ok, true);
  const tail = `/api/webhooks/${DISCORD_ID}/${DISCORD_SECRET}`;
  for (const bad of [
    `http://discord.com${tail}`,
    `https://discordapp.com${tail}`,
    `https://canary.discord.com${tail}`,
    `https://discord.com.evil.example${tail}`,
    `https://evil.example${tail}`,
    `https://discord.com@evil.example${tail}`,
    `https://user:pw@discord.com${tail}`,
    `https://discord.com:8443${tail}`,
    `${DISCORD_URL}?wait=true`,
    `${DISCORD_URL}#frag`,
    `${DISCORD_URL}/`,
    `${DISCORD_URL}/slack`,
    "https://discord.com/api/webhooks/abc/def",
    `https://discord.com/api/v10/webhooks/${DISCORD_ID}/${DISCORD_SECRET}`,
    `https://DISCORD.com/api/webhooks/${DISCORD_ID}/${DISCORD_SECRET}`,
    "javascript:alert(1)",
    "",
    5,
    undefined,
    ` ${DISCORD_URL}`,
  ]) {
    const r = validateDiscordWebhookUrl(bad);
    assert.equal(r.ok, false, String(bad));
    assert.equal(String(r.reason).includes(DISCORD_SECRET), false);
  }

  assert.equal(resolveSinks({}).sinks.length, 0);
  assert.equal(resolveSinks(ENV_BOTH).sinks.length, 2);
  assert.equal(resolveSinks({ TELEGRAM_BOT_TOKEN: TG_TOKEN }).errors.length, 1);
  assert.equal(resolveSinks({ TELEGRAM_CHAT_ID: TG_CHAT }).errors.length, 1);
  assert.equal(resolveSinks({ DISCORD_WEBHOOK_URL: "http://discord.com/x" }).errors.length, 1);
});

test("Telegram dispatch is HTTPS, host-pinned, plain text, redirect-free, and time-limited", async () => {
  const { calls, fetchImpl } = makeFetchRecorder();
  const res = await sendTelegram({ token: TG_TOKEN, chatId: TG_CHAT, text: "hello", fetchImpl });
  assert.deepEqual(res, { ok: true, sink: "telegram" });
  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.equal(url, `https://api.telegram.org/bot${TG_TOKEN}/sendMessage`);
  assert.equal(new URL(url).hostname, "api.telegram.org");
  assert.equal(init.method, "POST");
  assert.equal(init.redirect, "error");
  assert.equal(init.credentials, "omit");
  assert.equal(init.headers["content-type"], "application/json");
  assert.ok(init.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(init.body), { chat_id: TG_CHAT, text: "hello", disable_web_page_preview: true });
  assert.equal("parse_mode" in JSON.parse(init.body), false);

  // Bad settings never reach fetch.
  const none = makeFetchRecorder();
  assert.equal((await sendTelegram({ token: "nope", chatId: TG_CHAT, text: "x", fetchImpl: none.fetchImpl })).ok, false);
  assert.equal(none.calls.length, 0);
});

test("Discord dispatch is HTTPS, host-pinned, mention-free, redirect-free, and time-limited", async () => {
  const { calls, fetchImpl } = makeFetchRecorder();
  const res = await sendDiscord({ webhookUrl: DISCORD_URL, text: "hello", fetchImpl });
  assert.deepEqual(res, { ok: true, sink: "discord" });
  assert.equal(calls[0].url, DISCORD_URL);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.redirect, "error");
  assert.ok(calls[0].init.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(calls[0].init.body), { content: "hello", allowed_mentions: { parse: [] } });

  const none = makeFetchRecorder();
  for (const bad of ["http://discord.com/api/webhooks/1/2", `https://evil.example/api/webhooks/${DISCORD_ID}/${DISCORD_SECRET}`]) {
    assert.equal((await sendDiscord({ webhookUrl: bad, text: "x", fetchImpl: none.fetchImpl })).ok, false);
  }
  assert.equal(none.calls.length, 0);
});

test("send failures, HTTP errors, and timeouts are reported without leaking tokens or webhook URLs", async () => {
  const leaky = makeFetchRecorder(() =>
    new Error(`connect failed for https://api.telegram.org/bot${TG_TOKEN}/sendMessage chat ${TG_CHAT} and ${DISCORD_URL}`),
  );
  const t = await sendTelegram({ token: TG_TOKEN, chatId: TG_CHAT, text: "x", fetchImpl: leaky.fetchImpl });
  const d = await sendDiscord({ webhookUrl: DISCORD_URL, text: "x", fetchImpl: leaky.fetchImpl });
  for (const r of [t, d]) {
    assert.equal(r.ok, false);
    assert.equal(r.error, "network error");
    for (const s of SECRETS) assert.equal(JSON.stringify(r).includes(s), false);
  }

  const status = makeFetchRecorder(() => ({ ok: false, status: 401 }));
  const unauthorized = await sendTelegram({ token: TG_TOKEN, chatId: TG_CHAT, text: "x", fetchImpl: status.fetchImpl });
  assert.equal(unauthorized.error, "HTTP 401");
  const redirected = await sendDiscord({
    webhookUrl: DISCORD_URL,
    text: "x",
    fetchImpl: makeFetchRecorder(() => ({ ok: false, status: 302 })).fetchImpl,
  });
  assert.equal(redirected.error, "HTTP 302");

  const hang = (url, init) =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
    });
  // AbortSignal.timeout() uses an unref'd timer and this mock fetch holds no handle, so on Node 22 the event loop
  // would empty before the timeout fires. A real fetch keeps the loop alive; the test holds it with a ref'd timer.
  const keepAlive = setInterval(() => {}, 1000);
  let timed;
  let timedDiscord;
  try {
    timed = await sendTelegram({ token: TG_TOKEN, chatId: TG_CHAT, text: "x", fetchImpl: hang, timeoutMs: 25 });
    timedDiscord = await sendDiscord({ webhookUrl: DISCORD_URL, text: "x", fetchImpl: hang, timeoutMs: 25 });
  } finally {
    clearInterval(keepAlive);
  }
  assert.equal(timed.ok, false);
  assert.equal(timed.error, "timed out");
  assert.equal(timedDiscord.error, "timed out");

  // The generic scrubber removes every secret shape from arbitrary text.
  const dirty = `bot${TG_TOKEN} ${TG_TOKEN} ${DISCORD_URL} /api/webhooks/${DISCORD_ID}/${"y".repeat(24)} custom-secret-value`;
  const clean = redactSecrets(dirty, ["custom-secret-value"]);
  for (const s of [TG_TOKEN, DISCORD_URL, "y".repeat(24), "custom-secret-value", DISCORD_SECRET]) {
    assert.equal(clean.includes(s), false, s);
  }
  assert.match(clean, /\[redacted/);
  assert.equal(redactSecrets(undefined), "");
});

// ---------------------------------------------------------------------------
// State file
// ---------------------------------------------------------------------------

function stateEntry(n, exp = BASE_NOW_MS + 3_600_000) {
  const fill = "0123456789abcdef"[n % 16];
  return { id: fill.repeat(64), k: fill.repeat(32), exp };
}

test("state file: missing is empty; save is atomic, 0600, and leaves no temp files; load round-trips", async () => {
  await withTempDir(async (dir) => {
    const file = path.join(dir, "state.json");
    const first = await loadState(file);
    assert.deepEqual(first, { ok: true, state: { v: 1, entries: [] } });

    const saved = await saveState(file, { entries: [stateEntry(1), stateEntry(2)] });
    assert.equal(saved.ok, true);
    assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
    assert.deepEqual(await fs.readdir(dir), ["state.json"]);
    const loaded = await loadState(file);
    assert.equal(loaded.ok, true);
    assert.equal(loaded.state.entries.length, 2);

    // Overwrite replaces atomically and keeps the permissions.
    await fs.chmod(file, 0o644);
    assert.equal((await saveState(file, { entries: [stateEntry(3)] })).ok, true);
    assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
    assert.equal((await loadState(file)).state.entries.length, 1);
    assert.deepEqual(await fs.readdir(dir), ["state.json"]);

    // Invalid entries are dropped and the list is bounded.
    const many = Array.from({ length: MAX_STATE_ENTRIES + 25 }, (_, i) => ({
      id: crypto.createHash("sha256").update(String(i)).digest("hex"),
      k: crypto.createHash("sha256").update(`k${i}`).digest("hex").slice(0, 32),
      exp: i,
    }));
    await saveState(file, { entries: [...many, { id: "bad", k: "bad", exp: 1 }, null, { id: 5 }] });
    assert.equal((await loadState(file)).state.entries.length, MAX_STATE_ENTRIES);
  });
});

test("state file: symlinks, directories, oversized, malformed, and unsupported files are refused", async () => {
  await withTempDir(async (dir) => {
    const target = path.join(dir, "target.json");
    await fs.writeFile(target, `${JSON.stringify({ v: 1, entries: [] })}\n`, { mode: 0o600 });
    const link = path.join(dir, "link.json");
    await fs.symlink(target, link);

    const load = await loadState(link);
    assert.equal(load.ok, false);
    assert.match(load.reason, /symlink/);
    const before = await fs.readFile(target, "utf8");
    const save = await saveState(link, { entries: [stateEntry(1)] });
    assert.equal(save.ok, false);
    assert.match(save.reason, /symlink/);
    assert.equal(await fs.readFile(target, "utf8"), before, "the symlink target is never written");
    assert.equal((await fs.lstat(link)).isSymbolicLink(), true);

    const danglingLink = path.join(dir, "dangling.json");
    await fs.symlink(path.join(dir, "does-not-exist.json"), danglingLink);
    assert.equal((await saveState(danglingLink, { entries: [] })).ok, false);
    await assert.rejects(fs.stat(path.join(dir, "does-not-exist.json")));

    const sub = path.join(dir, "adir");
    await fs.mkdir(sub);
    assert.equal((await loadState(sub)).ok, false);
    assert.equal((await saveState(sub, { entries: [] })).ok, false);

    const big = path.join(dir, "big.json");
    await fs.writeFile(big, " ".repeat(1_048_577));
    assert.match((await loadState(big)).reason, /too large/);

    for (const [name, text] of [
      ["junk.json", "not json"],
      ["array.json", "[]"],
      ["v2.json", JSON.stringify({ v: 2, entries: [] })],
      ["null.json", "null"],
    ]) {
      const p = path.join(dir, name);
      await fs.writeFile(p, text);
      assert.equal((await loadState(p)).ok, false, name);
    }

    // A failed write leaves no stray temp file behind.
    const missingDir = path.join(dir, "no-such-dir", "state.json");
    assert.equal((await saveState(missingDir, { entries: [] })).ok, false);
    assert.deepEqual((await fs.readdir(dir)).filter((n) => n.endsWith(".tmp")), []);
  });
});

// ---------------------------------------------------------------------------
// Polling: dry run, dedupe, sinks
// ---------------------------------------------------------------------------

test("dry run is the default: it prints alerts, sends nothing even with credentials set, and keeps no state", async () => {
  await withTempDir(async (dir) => {
    const stateFile = path.join(dir, "state.json");
    const { calls, fetchImpl } = makeFetchRecorder();
    const io = collector();
    const offers = [
      rawOffer(1, OFFER_A, { note: "hello" }),
      rawOffer(2, OFFER_B),
    ];
    const code = await runBot(["--once", "--state", stateFile], ENV_BOTH, {
      out: io.outFn,
      err: io.errFn,
      fetchImpl,
      fetchSnapshot: snapshotPoller(() => offers),
      nowMs: BASE_NOW_MS,
    });
    assert.equal(code, 0);
    assert.equal(calls.length, 0, "dry run never calls fetch");
    const text = io.out.join("\n");
    assert.match(text, /dry run: nothing is sent/);
    assert.match(text, /NOID \/ ETH/);
    assert.match(text, /NOID \/ USDT/);
    assert.match(text, /"dry_run":true/);
    assert.match(text, /"alerted":0/);
    for (const s of SECRETS) assert.equal(text.includes(s), false);
    await assert.rejects(fs.stat(stateFile), "dry run keeps no state, so a later --send still announces");
    assert.deepEqual(io.err, []);

    // In a loop, a dry run does not repeat itself within one process (in-memory dedupe only).
    const memory = new Set();
    const io2 = collector();
    const args = {
      statePath: stateFile,
      out: io2.outFn,
      err: io2.errFn,
      memory,
      nowMs: BASE_NOW_MS,
      fetchSnapshot: snapshotPoller(() => offers),
    };
    await pollOnce(args);
    await pollOnce(args);
    assert.equal(io2.out.filter((m) => m.includes("dry run: nothing is sent")).length, 2);
  });
});

test("send needs a configured sink and never accepts partial or malformed credentials", async () => {
  const io = collector();
  const poller = snapshotPoller(() => []);
  assert.equal(await runBot(["--send"], {}, { out: io.outFn, err: io.errFn, fetchSnapshot: poller }), 2);
  assert.match(io.err.join("\n"), /--send needs/);

  for (const env of [
    { TELEGRAM_BOT_TOKEN: TG_TOKEN },
    { TELEGRAM_CHAT_ID: TG_CHAT },
    { TELEGRAM_BOT_TOKEN: "garbage", TELEGRAM_CHAT_ID: TG_CHAT },
    { DISCORD_WEBHOOK_URL: DISCORD_URL.replace("https", "http") },
    { DISCORD_WEBHOOK_URL: `https://evil.example/api/webhooks/${DISCORD_ID}/${DISCORD_SECRET}` },
  ]) {
    const e = collector();
    assert.equal(await runBot(["--send"], env, { out: e.outFn, err: e.errFn, fetchSnapshot: poller }), 2);
    const all = [...e.out, ...e.err].join("\n");
    for (const s of [...SECRETS, "evil.example", "garbage"]) assert.equal(all.includes(s), false, s);
  }
});

test("--send alerts each new offer once, survives restarts, and re-alerts only changed terms", async () => {
  await withTempDir(async (dir) => {
    const stateFile = path.join(dir, "state.json");
    const { calls, fetchImpl } = makeFetchRecorder();
    let offers = [
      rawOffer(1, OFFER_A),
      rawOffer(2, OFFER_B),
    ];
    const run = async () => {
      const io = collector();
      const code = await runBot(["--once", "--send", "--state", stateFile], ENV_BOTH, {
        out: io.outFn,
        err: io.errFn,
        fetchImpl,
        fetchSnapshot: snapshotPoller(() => offers),
        nowMs: BASE_NOW_MS,
      });
      return { code, io };
    };

    const first = await run();
    assert.equal(first.code, 0);
    // two offers x two sinks
    assert.equal(calls.length, 4);
    assert.equal(calls.filter((c) => c.url.startsWith("https://api.telegram.org/bot")).length, 2);
    assert.equal(calls.filter((c) => c.url === DISCORD_URL).length, 2);
    assert.match(first.io.out.join("\n"), /"alerted":2/);
    assert.equal((await fs.stat(stateFile)).mode & 0o777, 0o600);
    assert.equal((await loadState(stateFile)).state.entries.length, 2);

    // Restart with the same offers: nothing is sent again.
    const second = await run();
    assert.equal(second.code, 0);
    assert.equal(calls.length, 4);
    assert.match(second.io.out.join("\n"), /"new":0/);

    // The same maker re-posting identical terms under a new event id is not re-announced.
    offers = [
      rawOffer(1, OFFER_A, { event_id: "00000" + "e".repeat(59) }),
      rawOffer(2, OFFER_B),
    ];
    await run();
    assert.equal(calls.length, 4);

    // Changed terms from the same maker slot, and a brand new offer, are announced.
    const changed = mainnetCode("USDT", 2, "20");
    offers = [
      rawOffer(1, OFFER_A),
      rawOffer(2, changed, { event_id: "00000" + "d".repeat(59) }),
      rawOffer(3, OFFER_C),
    ];
    await run();
    assert.equal(calls.length, 8);
    const texts = calls.slice(4).map((c) => JSON.parse(c.init.body)).map((b) => b.text || b.content);
    assert.ok(texts.some((t) => /Bob gives: 20 USDT/.test(t)));
    assert.ok(texts.some((t) => /Bob gives: 10 USDC/.test(t)));
    assert.equal((await loadState(stateFile)).state.entries.length, 4);
    assert.deepEqual(await fs.readdir(dir), ["state.json"]);
  });
});

test("a failed delivery is retried next poll; a partial one is recorded; errors never print secrets", async () => {
  await withTempDir(async (dir) => {
    const stateFile = path.join(dir, "state.json");
    const offers = [rawOffer(1, OFFER_A)];
    const io = collector();
    const base = {
      statePath: stateFile,
      send: true,
      out: io.outFn,
      err: io.errFn,
      nowMs: BASE_NOW_MS,
      fetchSnapshot: snapshotPoller(() => offers),
    };
    const sinks = resolveSinks(ENV_BOTH).sinks;

    // Everything fails: not recorded, so the next poll retries.
    const down = makeFetchRecorder(() => new Error(`down ${TG_TOKEN} ${DISCORD_URL}`));
    const r1 = await pollOnce({ ...base, sinks, fetchImpl: down.fetchImpl });
    assert.equal(r1.ok, true);
    assert.equal(r1.sent, 0);
    assert.equal(r1.failed, 1);
    await assert.rejects(fs.stat(stateFile));
    const r2 = await pollOnce({ ...base, sinks, fetchImpl: down.fetchImpl });
    assert.equal(r2.failed, 1);
    assert.equal(down.calls.length, 4);

    // One sink works: the offer is recorded, and the failing sink's error is scrubbed.
    const partial = makeFetchRecorder((url) =>
      url.startsWith("https://api.telegram.org") ? { ok: false, status: 500 } : { ok: true, status: 204 },
    );
    const r3 = await pollOnce({ ...base, sinks, fetchImpl: partial.fetchImpl });
    assert.equal(r3.sent, 1);
    assert.equal((await loadState(stateFile)).state.entries.length, 1);
    const r4 = await pollOnce({ ...base, sinks, fetchImpl: partial.fetchImpl });
    assert.equal(r4.fresh, 0);

    const all = [...io.out, ...io.err].join("\n");
    assert.match(all, /Send to telegram failed: HTTP 500/);
    assert.match(all, /Send to discord failed: network error/);
    for (const s of SECRETS) assert.equal(all.includes(s), false, "no secret in any log line");
  });
});

test("max-alerts bounds a poll and the rest are announced on later polls", async () => {
  await withTempDir(async (dir) => {
    const stateFile = path.join(dir, "state.json");
    const codes = [
      OFFER_A,
      OFFER_C,
      OFFER_B,
    ];
    const { calls, fetchImpl } = makeFetchRecorder();
    const io = collector();
    const args = {
      statePath: stateFile,
      send: true,
      sinks: resolveSinks({ DISCORD_WEBHOOK_URL: DISCORD_URL }).sinks,
      maxAlerts: 2,
      out: io.outFn,
      err: io.errFn,
      nowMs: BASE_NOW_MS,
      fetchImpl,
      fetchSnapshot: snapshotPoller(() => codes.map((c, i) => rawOffer(i + 1, c))),
    };
    const r1 = await pollOnce(args);
    assert.equal(r1.sent, 2);
    assert.equal(r1.deferred, 1);
    const r2 = await pollOnce(args);
    assert.equal(r2.sent, 1);
    assert.equal(r2.deferred, 0);
    assert.equal(calls.length, 3);
  });
});

test("the poller's output is re-validated: forged, test-network, alias, over-cap, local, and expired offers are never alerted", async () => {
  await withTempDir(async (dir) => {
    const forgedMainnetAlias = chainCode({ ...CHAIN_FIXTURES.btcSignet.invite, network: "btc-mainnet" });
    const overCapBtc = chainCode({ ...CHAIN_FIXTURES.btcSignet.invite, network: "mainnet", btc_sats: "25000001" });
    const flipped =
      OFFER_B.slice(0, -1) + (OFFER_B.endsWith("A") ? "B" : "A");
    const offers = [
      rawOffer(1, OFFER_A),
      rawOffer(2, forgedMainnetAlias),
      rawOffer(3, CHAIN_FIXTURES.btcRegtest.code),
      rawOffer(4, CHAIN_FIXTURES.solLocalnetSol.code),
      rawOffer(5, flipped),
      rawOffer(6, OFFER_B, { expires_at: "2026-11-26T20:00:00Z" }),
      rawOffer(7, OFFER_C, { pow_bits: 40 }),
      // Valid codes for networks this site does not list: a test network, and Solana / Bitcoin test networks.
      rawOffer(8, mainnetCode("ETH", 4, "0.005", "sepolia")),
      rawOffer(9, CHAIN_FIXTURES.solDevnetSol.code),
      rawOffer(10, CHAIN_FIXTURES.btcSignet.code),
      rawOffer(11, overCapBtc),
    ];
    const io = collector();
    const res = await pollOnce({
      statePath: path.join(dir, "s.json"),
      out: io.outFn,
      err: io.errFn,
      nowMs: BASE_NOW_MS,
      fetchSnapshot: snapshotPoller(() => offers),
    });
    assert.equal(res.ok, true);
    assert.equal(res.verified, 1);
    const text = io.out.join("\n");
    assert.match(text, /NOID \/ ETH/);
    assert.doesNotMatch(text, /NOID \/ BTC|NOID \/ SOL|NOID \/ USDC|NOID \/ USDT|Sepolia|Devnet|Signet/);

    // Poll failures and unusable snapshots leave the state alone and report scrubbed errors.
    for (const poller of [
      async () => ({ ok: false, reason: `relays down ${TG_TOKEN}` }),
      async () => {
        throw new Error(`boom ${DISCORD_URL}`);
      },
      async () => ({ ok: true, snapshot: { v: 1, sample: true, generated_at: "2026-11-26T20:29:00Z", offers: [] } }),
      async () => ({ ok: true, snapshot: "nonsense" }),
    ]) {
      const e = collector();
      const r = await pollOnce({
        statePath: path.join(dir, "s2.json"),
        send: true,
        sinks: resolveSinks(ENV_BOTH).sinks,
        out: e.outFn,
        err: e.errFn,
        nowMs: BASE_NOW_MS,
        fetchSnapshot: poller,
        fetchImpl: makeFetchRecorder().fetchImpl,
      });
      assert.equal(r.ok, false);
      for (const s of SECRETS) assert.equal([...e.out, ...e.err].join("\n").includes(s), false);
    }
    await assert.rejects(fs.stat(path.join(dir, "s2.json")));
  });
});

test("a bad state file stops the poll before anything is sent", async () => {
  await withTempDir(async (dir) => {
    const stateFile = path.join(dir, "state.json");
    await fs.writeFile(stateFile, "{{{");
    const { calls, fetchImpl } = makeFetchRecorder();
    const io = collector();
    const res = await pollOnce({
      statePath: stateFile,
      send: true,
      sinks: resolveSinks(ENV_BOTH).sinks,
      out: io.outFn,
      err: io.errFn,
      nowMs: BASE_NOW_MS,
      fetchImpl,
      fetchSnapshot: snapshotPoller(() => [rawOffer(1, OFFER_A)]),
    });
    assert.equal(res.ok, false);
    assert.equal(calls.length, 0);
    assert.match(io.err.join("\n"), /State error/);
    assert.equal(await fs.readFile(stateFile, "utf8"), "{{{");

    const link = path.join(dir, "link.json");
    await fs.symlink(stateFile, link);
    const res2 = await pollOnce({ statePath: link, out: io.outFn, err: io.errFn, nowMs: BASE_NOW_MS, fetchSnapshot: snapshotPoller(() => []) });
    assert.equal(res2.ok, false);
  });
});

// ---------------------------------------------------------------------------
// End to end through the hardened updater
// ---------------------------------------------------------------------------

const SK_1 = "0000000000000000000000000000000000000000000000000000000000000003";
const SK_2 = "b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef";
const SK_3 = "c90fdaa22168c234c4c6628b80dc1cd129024e088a67cc74020bbea63b14e5c9";
const AUX_ZERO = "0".repeat(64);

function signedOffer({ sk, d, code, note = "", mutate = null }) {
  const pubkey = schnorrGetPublicKey(sk);
  const tags = [
    ["d", d],
    ["t", PUBLIC_WEB_BOARD_TAG],
    ["expiration", String(BASE_NOW_SEC + 3600)],
    ["status", "open"],
    ["invite", code],
  ];
  if (note) tags.push(["note", note]);
  const tpl = mineNip13Pow({ kind: OFFER_KIND, created_at: BASE_NOW_SEC - 120, tags, content: "" }, pubkey, 8);
  const ev = finalizeNostrEvent(tpl, sk, { auxRand: AUX_ZERO });
  return mutate ? mutate(ev) : ev;
}

test("end to end: only signature-verified, proof-of-work-checked relay events are alerted, and the site data is untouched", async () => {
  const offersJsonPath = path.join(ROOT_DIR, "data", "offers.json");
  const before = await fs.readFile(offersJsonPath);
  const events = [
    signedOffer({ sk: SK_1, d: "a1000000000000000000000000000001", code: OFFER_A, note: "good **offer** @here" }),
    // Tampered after signing: the id/signature no longer match.
    signedOffer({
      sk: SK_2,
      d: "a2000000000000000000000000000002",
      code: OFFER_B,
      mutate: (ev) => ({ ...ev, tags: ev.tags.map((t) => (t[0] === "note" ? ["note", "x"] : t)).concat([["note", "forged"]]) }),
    }),
    // Valid signature, but a Bitcoin Signet test-network invitation and a local rehearsal network.
    signedOffer({ sk: SK_3, d: "a3000000000000000000000000000003", code: CHAIN_FIXTURES.btcSignet.code }),
    signedOffer({ sk: SK_3, d: "a4000000000000000000000000000004", code: CHAIN_FIXTURES.solLocalnetSol.code }),
    // Not even an event.
    { id: "x", kind: OFFER_KIND },
  ];
  const queried = [];
  const queryRelayImpl = async (url) => {
    queried.push(url);
    return { url, ok: true, reason: null, events, eventsReceived: events.length, bytesReceived: 2048, violations: 0, eose: true };
  };
  await withTempDir(async (dir) => {
    const io = collector();
    const { calls, fetchImpl } = makeFetchRecorder();
    const res = await pollOnce({
      relays: ["wss://relay.primal.net"],
      minPowBits: 8,
      statePath: path.join(dir, "state.json"),
      send: true,
      sinks: resolveSinks({ DISCORD_WEBHOOK_URL: DISCORD_URL }).sinks,
      out: io.outFn,
      err: io.errFn,
      nowMs: BASE_NOW_MS,
      queryRelayImpl,
      fetchImpl,
    });
    assert.equal(res.ok, true, io.err.join("\n"));
    assert.equal(res.verified, 1);
    assert.equal(res.sent, 1);
    assert.ok(queried.length >= 1);
    assert.equal(calls.length, 1);
    const content = JSON.parse(calls[0].init.body).content;
    assert.match(content, /NOID \/ ETH/);
    assert.match(content, /Note \(untrusted text from the poster\): good offer here/);
    assert.doesNotMatch(content, /\*\*|@here|forged/);
  });
  assert.deepEqual(await fs.readFile(offersJsonPath), before, "the bot never writes the site's offers.json");
});

test("empty credential variables count as unset, so one sink can be switched off", () => {
  const ok = resolveSinks({ TELEGRAM_BOT_TOKEN: "", TELEGRAM_CHAT_ID: "  ", DISCORD_WEBHOOK_URL: DISCORD_URL });
  assert.equal(ok.errors.length, 0);
  assert.deepEqual(ok.sinks.map((s) => s.kind), ["discord"]);
  const none = resolveSinks({ TELEGRAM_BOT_TOKEN: "", DISCORD_WEBHOOK_URL: "" });
  assert.deepEqual(none, { sinks: [], errors: [] });
  const both = resolveSinks({ ...ENV_BOTH, DISCORD_WEBHOOK_URL: "" });
  assert.deepEqual(both.sinks.map((s) => s.kind), ["telegram"]);
});

test("state is saved after every delivered offer, so a crash mid-batch cannot re-announce it", async () => {
  await withTempDir(async (dir) => {
    const stateFile = path.join(dir, "state.json");
    const seenAtSend = [];
    const { fetchImpl } = makeFetchRecorder(async () => {
      const loaded = await loadState(stateFile);
      seenAtSend.push(loaded.ok ? loaded.state.entries.length : -1);
      return { ok: true, status: 200 };
    });
    const io = collector();
    const res = await pollOnce({
      statePath: stateFile,
      send: true,
      sinks: resolveSinks({ DISCORD_WEBHOOK_URL: DISCORD_URL }).sinks,
      out: io.outFn,
      err: io.errFn,
      nowMs: BASE_NOW_MS,
      fetchImpl,
      fetchSnapshot: snapshotPoller(() => [
        rawOffer(1, OFFER_A),
        rawOffer(2, OFFER_B),
        rawOffer(3, OFFER_C),
      ]),
    });
    assert.equal(res.sent, 3);
    // When the 2nd and 3rd sends start, the earlier deliveries are already on disk.
    assert.deepEqual(seenAtSend, [0, 1, 2]);
    assert.equal((await loadState(stateFile)).state.entries.length, 3);
  });
});

test("a maker renewing identical terms keeps the offer from being announced again after the original expiry", async () => {
  await withTempDir(async (dir) => {
    const stateFile = path.join(dir, "state.json");
    const { calls, fetchImpl } = makeFetchRecorder();
    const sinks = resolveSinks({ DISCORD_WEBHOOK_URL: DISCORD_URL }).sinks;
    const poll = (nowIso, generatedAt, expiresAt, eventFill) => {
      const io = collector();
      return pollOnce({
        statePath: stateFile,
        send: true,
        sinks,
        out: io.outFn,
        err: io.errFn,
        nowMs: Date.parse(nowIso),
        fetchImpl,
        fetchSnapshot: async () => ({
          ok: true,
          snapshot: {
            ...rawSnapshot([
              rawOffer(1, OFFER_A, {
                event_id: "00000" + eventFill.repeat(59),
                expires_at: expiresAt,
              }),
            ]),
            generated_at: generatedAt,
          },
        }),
      });
    };
    // Announced once; original expiry 22:25.
    assert.equal((await poll("2026-11-26T20:30:00Z", "2026-11-26T20:29:00Z", "2026-11-26T22:25:00Z", "a")).sent, 1);
    // Renewed at 22:00 (expiry 23:30) and again at 23:45 (expiry 00:30): the original expiry plus the
    // one hour grace (23:25) has passed by then, but the stored expiry was refreshed, so no re-alert.
    assert.equal((await poll("2026-11-26T22:00:00Z", "2026-11-26T21:59:00Z", "2026-11-26T23:30:00Z", "b")).fresh, 0);
    assert.equal((await poll("2026-11-26T23:45:00Z", "2026-11-26T23:44:00Z", "2026-11-27T00:30:00Z", "c")).fresh, 0);
    assert.equal(calls.length, 1);
    assert.ok((await loadState(stateFile)).state.entries.some((e) => e.exp === Date.parse("2026-11-27T00:30:00Z")));
  });
});

test("an empty or all-invalid relay answer is a normal quiet poll through the real pipeline, not a failure", async () => {
  await withTempDir(async (dir) => {
    const offersJsonPath = path.join(ROOT_DIR, "data", "offers.json");
    const before = await fs.readFile(offersJsonPath);
    const answers = {
      "no events": [],
      "only invalid events": [
        { id: "x", kind: OFFER_KIND },
        { ...signedOffer({ sk: SK_1, d: "b1000000000000000000000000000001", code: OFFER_B }), sig: "0".repeat(128) },
        signedOffer({ sk: SK_2, d: "b2000000000000000000000000000002", code: chainCode({ ...CHAIN_FIXTURES.solDevnetSol.invite, network: "mainnet" }) }),
      ],
    };
    for (const [label, events] of Object.entries(answers)) {
      const io = collector();
      const { calls, fetchImpl } = makeFetchRecorder();
      const res = await pollOnce({
        relays: ["wss://relay.primal.net", "wss://nos.lol"],
        minPowBits: 8,
        statePath: path.join(dir, `state-${label.replace(/\W/g, "")}.json`),
        send: true,
        sinks: resolveSinks({ DISCORD_WEBHOOK_URL: DISCORD_URL }).sinks,
        out: io.outFn,
        err: io.errFn,
        nowMs: BASE_NOW_MS,
        fetchImpl,
        queryRelayImpl: async (url) => ({
          url,
          ok: true,
          reason: null,
          events,
          eventsReceived: events.length,
          bytesReceived: 512,
          violations: 0,
          eose: true,
        }),
      });
      assert.equal(res.ok, true, `${label}: ${io.err.join(" | ")}`);
      assert.equal(res.verified, 0, label);
      assert.equal(res.sent, 0, label);
      assert.equal(calls.length, 0, label);
      assert.deepEqual(io.err, [], label);
      assert.match(io.out.join("\n"), /"verified":0/);
    }
    // The CLI wrapper exits 0 for a quiet poll as well.
    const io = collector();
    const code = await runBot(["--once", "--state", path.join(dir, "cli-state.json"), "--min-pow", "8"], {}, {
      out: io.outFn,
      err: io.errFn,
      nowMs: BASE_NOW_MS,
      queryRelayImpl: async (url) => ({ url, ok: true, reason: null, events: [], eventsReceived: 0, bytesReceived: 0, violations: 0, eose: true }),
    });
    assert.equal(code, 0, io.err.join(" | "));
    assert.deepEqual(await fs.readFile(offersJsonPath), before);
  });
});

// A poll where every relay is unreachable is a failure (exit 1) and keeps state untouched.
test("when every relay fails the poll fails with a clear error and no state is written", async () => {
  await withTempDir(async (dir) => {
    const io = collector();
    const stateFile = path.join(dir, "state.json");
    const code = await runBot(["--once", "--state", stateFile], {}, {
      out: io.outFn,
      err: io.errFn,
      nowMs: BASE_NOW_MS,
      queryRelayImpl: async (url) => ({ url, ok: false, reason: "connection refused", events: [], eventsReceived: 0, bytesReceived: 0, violations: 0, eose: false }),
    });
    assert.equal(code, 1);
    assert.match(io.err.join("\n"), /Relay poll failed/);
    await assert.rejects(fs.stat(stateFile));
  });
});

// ---------------------------------------------------------------------------
// Static audit
// ---------------------------------------------------------------------------

test("source audit: standalone, zero-dependency, secrets only from the environment, not shipped to the site", () => {
  const imports = [...BOT_SOURCE.matchAll(/^import[^;]*?from\s+"([^"]+)";/gms)].map((m) => m[1]);
  assert.ok(imports.length >= 5);
  for (const spec of imports) {
    assert.match(spec, /^(node:[a-z/]+|\.\.?\/[A-Za-z0-9_./-]+)$/, `non-local import ${spec}`);
  }
  assert.doesNotMatch(BOT_SOURCE, /require\(|child_process|\beval\s*\(|new\s+Function|innerHTML/);
  // Patterns are assembled so this file itself stays free of the strings it forbids.
  assert.doesNotMatch(BOT_SOURCE, new RegExp(`${"/"}Users${"/"}|${"Co"}-${"Authored"}`, "i"));
  assert.doesNotMatch(BOT_SOURCE, /console\.(log|error|warn)/, "all output goes through the scrubbed writers");

  // Only these environment variables carry credentials, and they are never read from argv.
  const envReads = [
    ...BOT_SOURCE.matchAll(/env\.([A-Z_]+)/g),
    ...BOT_SOURCE.matchAll(/read\("([A-Z_]+)"\)/g),
  ].map((m) => m[1]);
  assert.deepEqual([...new Set(envReads)].sort(), ["DISCORD_WEBHOOK_URL", "NOSTR_RELAYS", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"]);
  assert.doesNotMatch(BOT_SOURCE, /process\.argv\[[^\]]*\]\s*(?!===)[^;]*TOKEN/);

  // Hosts are pinned and the only literal URLs are the two sinks and the board.
  const urls = new Set([...BOT_SOURCE.matchAll(/https?:\/\/[A-Za-z0-9.\/#_-]+/g)].map((m) => m[0]));
  for (const u of urls) {
    assert.match(u, /^https:\/\/(no1dswap\.github\.io|discord\.com|api\.telegram\.org)/, u);
  }

  // The Pages workflow publishes only index.html, assets, js and styles (never scripts/).
  const workflow = readFileSync(path.join(ROOT_DIR, ".github", "workflows", "pages.yml"), "utf8");
  assert.match(workflow, /cp index\.html( [a-z0-9-]+\.html)* _site\//);
  assert.match(workflow, /cp -R assets js styles _site\//);
  assert.doesNotMatch(workflow, /offer-alert-bot/);
  assert.doesNotMatch(workflow, /cp[^\n]*scripts[^\n]*_site/);
});

test("termsKey is stable per (poster, slot, canonical terms) and sensitive to each", () => {
  const a = parsedOffer(OFFER_A);
  assert.equal(termsKey(a), termsKey(parsedOffer(OFFER_A, { event_id: "00000" + "f".repeat(59) })));
  assert.notEqual(termsKey(a), termsKey(parsedOffer(OFFER_B)));
  assert.notEqual(termsKey(a), termsKey(parsedOffer(OFFER_A, { pubkey: "9".repeat(64) })));
  assert.notEqual(termsKey(a), termsKey(parsedOffer(OFFER_A, { d: "7".repeat(32) })));
  assert.match(termsKey(a), /^[0-9a-f]{32}$/);
});

test("v0.5.0 multi-EVM alerts format Polygon POL and BSC 18-dec Binance-Peg USDT/USDC with warning", () => {
  const polyPol = encodeInvite({
    network: "polygon",
    asset: "POL",
    noidAmount: "100",
    ethAmount: "200",
    bobNoid: encodeBech32m(new Uint8Array(32).fill(0x51), "o"),
    bobEth: toChecksumAddress("0x5100000000000000000000000000000000000051"),
  });
  assert.equal(polyPol.ok, true);
  const polyAlert = formatOfferAlert(parsedOffer(polyPol.canonicalCode));
  assert.match(polyAlert, /^New No1d Swap offer: NOID \/ POL$/m);
  assert.match(polyAlert, /^Network: Polygon PoS$/m);
  assert.match(polyAlert, /^Bob gives: 200 POL$/m);
  assert.match(polyAlert, /^Bob wants: 100 NOID$/m);
  assert.doesNotMatch(polyAlert, /Binance-Peg/);
  assert.ok(polyAlert.length <= MAX_ALERT_CHARS);

  const bscUsdt = encodeInvite({
    network: "bsc",
    asset: "USDT",
    noidAmount: "100",
    tokenAmount: "64",
    bobNoid: encodeBech32m(new Uint8Array(32).fill(0x52), "o"),
    bobEth: toChecksumAddress("0x5200000000000000000000000000000000000052"),
  });
  assert.equal(bscUsdt.ok, true);
  const bscAlert = formatOfferAlert(parsedOffer(bscUsdt.canonicalCode));
  assert.match(bscAlert, /^New No1d Swap offer: NOID \/ USDT$/m);
  assert.match(bscAlert, /^Network: BNB Smart Chain$/m);
  assert.match(bscAlert, /^Bob gives: 64 USDT$/m);
  assert.match(bscAlert, /Binance-Peg/);
  assert.ok(bscAlert.length <= MAX_ALERT_CHARS);
});
