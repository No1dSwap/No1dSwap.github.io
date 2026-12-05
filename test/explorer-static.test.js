import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(ROOT, rel), "utf8");

const html = read("explorer.html");
const ui = read("js/explorer-ui.js");
const core = read("js/explorer-core.js");
const css = read("styles/explorer.css");

test("explorer.html: strict CSP, no inline code or styles, only same-origin assets", () => {
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html);
  assert.ok(csp, "CSP meta tag present");
  const directives = Object.fromEntries(csp[1].split(";").map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
  assert.deepEqual(directives["default-src"], ["'none'"]);
  assert.deepEqual(directives["script-src"], ["'self'"]);
  assert.deepEqual(directives["style-src"], ["'self'"]);
  assert.deepEqual(directives["object-src"], ["'none'"]);
  assert.deepEqual(directives["base-uri"], ["'none'"]);
  assert.deepEqual(directives["form-action"], ["'none'"]);
  // The RPC is user-editable, so connect-src is https plus the local machine, and nothing broader.
  assert.deepEqual(directives["connect-src"], ["https:", "http://localhost:*", "http://127.0.0.1:*"]);
  assert.doesNotMatch(csp[1], /unsafe-inline|unsafe-eval|(?:^|[\s;])\*(?:[\s;]|$)|\sdata:|\sblob:|\shttp:(?:\s|;|$)/);

  assert.doesNotMatch(html, /\sstyle\s*=/i, "no inline style attributes");
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, "no inline event handlers");
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/i, "no inline scripts");
  assert.doesNotMatch(html, /<style\b/i, "no inline style blocks");
  assert.doesNotMatch(html, /<iframe|<object|<embed|<form[^>]*\saction=/i);

  const srcs = [...html.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  for (const s of srcs) {
    if (/rel="canonical"/.test(s)) continue;
    assert.ok(s.startsWith("./") || s.startsWith("https://no1dswap.github.io/"), `asset must be same-origin: ${s}`);
  }
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ["./js/explorer-ui.js"]);
  for (const rel of [...scripts, "./styles/tokens.css", "./styles/main.css", "./styles/explorer.css", "./styles/noscript.css"]) {
    assert.ok(existsSync(path.join(ROOT, rel)), `${rel} exists`);
  }
  for (const a of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) assert.match(a[0], /rel="noopener noreferrer"/);
});

test("explorer.html: read-only notice, both pinned contracts reachable, no settled-swaps headline counter", () => {
  assert.match(html, /100% read-only/);
  assert.match(html, /never asks you to connect a wallet/);
  assert.match(html, /private key, seed phrase, or swap secret/);
  for (const id of ["net-mainnet", "net-sepolia", "rpc-url", "lock-id", "lookup-form", "lookup-result", "verify-button", "verify-cards", "scan-button", "events-result"]) {
    assert.ok(html.includes(`id="${id}"`), `#${id}`);
  }
  assert.match(html, /<details class="events-box"/, "event scan stays behind an opt-in disclosure");
  assert.doesNotMatch(html + ui, /swaps?\s+settled/i, "no headline settled-swaps counter");
  assert.doesNotMatch(html, /type="password"|window\.ethereum|>\s*connect(?:\s+your)?\s+wallet\s*</i);
  assert.doesNotMatch(html + ui + core, /window\.ethereum|eth_sendTransaction|eth_sendRawTransaction|personal_sign|eth_requestAccounts|eth_sign\b/);
});

test("explorer scripts: no HTML sinks, no inline style mutation, no storage, no automatic network call", () => {
  for (const [name, src] of [["explorer-ui.js", ui], ["explorer-core.js", core]]) {
    assert.doesNotMatch(src, /\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write|\beval\s*\(|\bnew\s+Function\b/, name);
    assert.doesNotMatch(src, /\.style\.|setAttribute\(\s*["']style["']/, name);
    assert.doesNotMatch(src, /localStorage|sessionStorage|indexedDB|document\.cookie/, name);
    assert.doesNotMatch(src, /<script|javascript:/i, name);
  }
  // Every network call goes through createRpcClient in the core; the UI never calls fetch itself.
  assert.doesNotMatch(ui, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/);
  assert.equal((core.match(/\bdoFetch\s*\(/g) || []).length, 1);
  // The only read-only JSON-RPC methods in use.
  const methods = new Set([...core.matchAll(/(?:request|client\.request)\(\s*"(eth_[A-Za-z]+)"/g)].map((m) => m[1]));
  assert.deepEqual([...methods].sort(), ["eth_blockNumber", "eth_call", "eth_chainId", "eth_getBlockByNumber", "eth_getCode", "eth_getLogs"]);
  // Network traffic starts only from a button handler or form submit, never at load.
  const afterWiring = ui.slice(ui.indexOf("// Wiring"));
  assert.match(afterWiring, /lookupForm\.addEventListener\("submit"/);
  assert.match(afterWiring, /verifyButton\.addEventListener\("click", runVerify\)/);
  assert.match(afterWiring, /scanButton\.addEventListener\("click", runScan\)/);
  assert.doesNotMatch(ui, /^  (?:await\s+)?(?:runLookup|runVerify|runScan)\(/m, "no query is run at load");
  assert.doesNotMatch(core + ui, new RegExp(["/Us" + "ers/", "/ho" + "me/", "\\.cla" + "ude", "noid-swap/" + "eth"].join("|")));
});

test("explorer.css: no external URLs or imports", () => {
  assert.doesNotMatch(css, /url\(|@import|https?:\/\//i);
});

test("pages workflow publishes every page at the top of the repository and its assets", () => {
  const workflow = read(".github/workflows/pages.yml");
  const copy = workflow.match(/^\s*cp ((?:[a-z0-9-]+\.html )+)_site\//m);
  assert.ok(copy, "one cp line lists the pages");
  const published = copy[1].trim().split(/\s+/).sort();
  const onDisk = readdirSync(ROOT).filter((f) => f.endsWith(".html")).sort();
  assert.deepEqual(published, onDisk, "every .html page in the repository root is published, and nothing else is named");
  assert.match(workflow, /node --check js\/\*\.js/);
  assert.match(workflow, /node --test test\/\*\.test\.js/);
});
