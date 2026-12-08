/* No1d Swap Explorer: page wiring (explorer.html)
 *
 * Security notes:
 *  - Read-only. No wallet probe, no key or secret input, no transaction, no cookies, no storage.
 *  - Everything that comes back from an RPC is untrusted: it is shown only through textContent on
 *    explicit DOM nodes (see el()). There is no HTML-string sink anywhere in this file.
 *  - The page calls the chosen RPC only when the person presses a button.
 */

import {
  EXPLORER_NETWORKS,
  ExplorerError,
  STATUS,
  countdownState,
  formatLockAmount,
  formatUtc,
  lookupLock,
  normalizeLockId,
  scanRecentEvents,
  validateRpcUrl,
  verifyContracts,
} from "./explorer-core.js";

/* Frame guard (same behaviour as js/site.js): the CSS keeps the body hidden until this runs. */
function isFramed() {
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
}

if (isFramed()) {
  const body = document.body;
  while (body.firstChild) body.removeChild(body.firstChild);
  const note = document.createElement("p");
  note.className = "frame-guard-note";
  note.textContent = "This page cannot be shown inside another page. ";
  const link = document.createElement("a");
  link.href = window.location.href;
  link.target = "_top";
  link.rel = "noopener noreferrer";
  link.textContent = "Open it directly";
  note.appendChild(link);
  body.appendChild(note);
  document.documentElement.setAttribute("data-frame-check", "framed");
} else {
  document.documentElement.setAttribute("data-frame-check", "ok");
  start();
}

// ---------------------------------------------------------------------------
// DOM helpers (textContent only)
// ---------------------------------------------------------------------------

function el(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = String(options.text);
  if (options.attrs) for (const [k, v] of Object.entries(options.attrs)) node.setAttribute(k, String(v));
  for (const child of children) if (child) node.appendChild(child);
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function byId(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`explorer.html is missing #${id}`);
  return node;
}

function setError(node, message) {
  if (message) {
    node.textContent = message;
    node.hidden = false;
  } else {
    node.textContent = "";
    node.hidden = true;
  }
}

function chip(text, tone) {
  return el("span", { className: `chip chip-${tone}`, text });
}

const CHAIN_LOGO_FILES = Object.freeze({
  mainnet: "ethereum.svg",
  eth: "ethereum.svg",
  ethereum: "ethereum.svg",
  base: "base.svg",
  optimism: "optimism.svg",
  arbitrum: "arbitrum.svg",
  polygon: "polygon.svg",
  bsc: "bsc.svg",
  sol: "solana.svg",
  solana: "solana.svg",
  btc: "bitcoin.svg",
  bitcoin: "bitcoin.svg",
});

function chainLogoSrc(networkKey) {
  if (typeof networkKey !== "string") return null;
  const key = networkKey.trim().toLowerCase();
  const file = Object.hasOwn(CHAIN_LOGO_FILES, key) ? CHAIN_LOGO_FILES[key] : null;
  return file ? `./assets/chains/${file}` : null;
}

function chainLogo(networkKey, size = 16) {
  const src = chainLogoSrc(networkKey);
  if (!src) return null;
  return el("img", {
    className: "chain-logo",
    attrs: { src, alt: "", width: size, height: size, decoding: "async" },
  });
}

function errorText(err) {
  if (err instanceof ExplorerError && err.code === "all-failed" && Array.isArray(err.attempts)) {
    const detail = err.attempts.map((a) => a.message).join(" ");
    return `No RPC endpoint could answer. ${detail}`.trim();
  }
  if (err instanceof ExplorerError) return err.message;
  return "Something went wrong while reading the chain.";
}

function copyButton(text, label) {
  const button = el("button", { className: "btn btn-copy", text: "Copy", attrs: { type: "button", "aria-label": `Copy ${label}` } });
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copied";
      button.classList.add("is-copied");
    } catch {
      button.textContent = "Copy failed";
    }
    setTimeout(() => {
      button.textContent = "Copy";
      button.classList.remove("is-copied");
    }, 1600);
  });
  return button;
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

function start() {
  const state = { network: "mainnet", jobs: { lookup: 0, verify: 0, scan: 0 }, ticker: null };

  const rpcInput = byId("rpc-url");
  const rpcHint = byId("rpc-hint");
  const rpcError = byId("rpc-error");
  const lockInput = byId("lock-id");
  const lockError = byId("lock-id-error");
  const lookupForm = byId("lookup-form");
  const lookupButton = byId("lookup-button");
  const lookupResult = byId("lookup-result");
  const verifyButton = byId("verify-button");
  const verifyHint = byId("verify-network-hint");
  const verifyBanner = byId("verify-banner");
  const verifyCaveat = byId("verify-caveat");
  const verifyCards = byId("verify-cards");
  const scanButton = byId("scan-button");
  const eventsResult = byId("events-result");

  const network = () => EXPLORER_NETWORKS[state.network];

  /** Custom URL only when the person typed one (their node, no fallback to public servers). */
  function resolveRpcUrls() {
    const typed = rpcInput.value.trim();
    if (typed === "") {
      setError(rpcError, "");
      rpcInput.removeAttribute("aria-invalid");
      return network().rpcDefaults.slice();
    }
    const checked = validateRpcUrl(typed);
    if (!checked.ok) {
      setError(rpcError, checked.error);
      rpcInput.setAttribute("aria-invalid", "true");
      return null;
    }
    setError(rpcError, "");
    rpcInput.removeAttribute("aria-invalid");
    return [checked.url];
  }

  function describeRpcHint() {
    const hosts = network().rpcDefaults.map((u) => new URL(u).host).join(", ");
    rpcHint.textContent = `Leave empty to use the public defaults, tried in order: ${hosts}. A URL you type here is used alone, with no fallback.`;
  }

  // -------------------------------------------------------------------------
  // Contract cards
  // -------------------------------------------------------------------------

  function codeStateView(result) {
    switch (result.state) {
      case "match":
        return { tone: "safe", text: "Match: the live runtime code hashes to the pinned value." };
      case "mismatch":
        return { tone: "alarm", text: "MISMATCH: the live runtime code is not the pinned code. Do not rely on this contract." };
      case "no-code":
        return { tone: "alarm", text: "No contract code at this address on this chain." };
      default:
        return { tone: "neutral", text: "No pinned hash to compare against." };
    }
  }

  function renderVerifyCards(results) {
    clear(verifyCards);
    const net = network();
    for (const contract of net.contracts) {
      const live = results ? results.find((r) => r.contract.address === contract.address) : null;
      const view = live ? codeStateView(live) : { tone: "neutral", text: "Not checked yet. Press “Verify live”." };
      const card = el("article", { className: "contract-box", attrs: { "aria-label": `${contract.name} on ${net.label}` } }, [
        el("div", { className: "contract-row" }, [
          chip(`${contract.name} · ${contract.role}`, "safe"),
          el("span", { className: "badge badge-mainnet" }, [
            chainLogo(net.key, 16),
            el("span", {
              text: net.sourcifyExactMatch ? `${net.label} · Sourcify exact match` : net.label,
            }),
          ]),
        ]),
        el("div", { className: "contract-row" }, [
          el("span", { className: "dim", text: "Address" }),
          copyButton(contract.address, `${contract.name} address`),
        ]),
        el("code", { className: "contract-val", text: contract.address }),
        el("div", { className: "contract-row" }, [
          el("span", { className: "dim", text: "Pinned runtime code hash (keccak256)" }),
          copyButton(contract.expectedCodeHash, `${contract.name} pinned code hash`),
        ]),
        el("code", { className: "contract-val", text: contract.expectedCodeHash }),
        live && live.actual && live.state !== "match"
          ? el("code", { className: "contract-val contract-val-alarm", text: `Live: ${live.actual}` })
          : null,
        el("div", { className: "contract-row" }, [chip(view.text, view.tone)]),
        el("a", {
          className: "contract-link",
          text: "View source on Sourcify",
          attrs: { href: contract.sourcifyUrl, target: "_blank", rel: "noopener noreferrer" },
        }),
      ]);
      verifyCards.appendChild(card);
    }
  }

  function showVerifyBanner(tone, text) {
    clear(verifyBanner);
    verifyBanner.className = `verify-banner verify-banner-${tone}`;
    verifyBanner.appendChild(el("p", { text }));
    verifyBanner.hidden = false;
  }

  // -------------------------------------------------------------------------
  // Lookup rendering
  // -------------------------------------------------------------------------

  function stopTicker() {
    if (state.ticker !== null) {
      clearInterval(state.ticker);
      state.ticker = null;
    }
  }

  function row(label, valueNode) {
    return el("div", { className: "kv-row" }, [el("dt", { text: label }), el("dd", {}, [valueNode])]);
  }

  function mono(text) {
    return el("code", { className: "kv-mono", text });
  }

  function statusTone(status) {
    if (status === STATUS.LOCKED) return "due";
    if (status === STATUS.CLAIMED) return "safe";
    if (status === STATUS.REFUNDED) return "neutral";
    if (status === STATUS.NOT_FOUND) return "neutral";
    return "alarm";
  }

  function lockCard(result, anchor) {
    const { contract, lock, asset, status, codeCheck } = result;
    const net = network();
    const timelockText = formatUtc(lock.timelock);

    const countdownNode = el("span", { className: "countdown" });
    // The countdown rewrites itself every second; keep it out of the polite live region so it is not read out repeatedly.
    const countdownChip = el("span", { className: "chip chip-neutral", attrs: { "aria-live": "off" } });
    countdownChip.appendChild(countdownNode);

    function refreshCountdown() {
      const elapsed = Math.floor((performance.now() - anchor.perf) / 1000);
      const nowSec = anchor.chainSec + BigInt(elapsed);
      const c = countdownState({ status, timelock: lock.timelock, nowSec });
      countdownNode.textContent = c.text;
      countdownChip.className = `chip chip-${c.tone}`;
      return c;
    }
    refreshCountdown();
    anchor.tickers.push(refreshCountdown);

    const assetColorClass = (sym) => {
      if (sym === "USDT") return "c-usdt";
      if (sym === "USDC") return "c-usdc";
      if (sym === "POL") return "c-pol";
      if (sym === "BNB") return "c-bnb";
      return "c-eth";
    };
    const assetNode = asset.known
      ? el("span", {}, [
          el("span", { className: assetColorClass(asset.symbol), text: asset.symbol }),
          asset.token ? el("span", { className: "dim", text: " · token " }) : null,
          asset.token ? mono(asset.token) : null,
        ])
      : el("span", {}, [chip("Token is not on this network's allowlist", "alarm"), mono(String(asset.token))]);

    const binancePegRow =
      net.key === "bsc" && asset.known && (asset.symbol === "USDT" || asset.symbol === "USDC")
        ? row(
            "Binance-Peg risk",
            chip(
              `${asset.symbol} on BNB Smart Chain is a Binance-Peg bridged token custodied by Binance (custodian, bridge, freeze, and depeg risk).`,
              "due",
            ),
          )
        : null;

    const code = codeStateView(codeCheck);

    return el("article", { className: "contract-box lock-card", attrs: { "aria-label": `Lock found on ${contract.name}` } }, [
      el("div", { className: "contract-row" }, [
        chip(status, statusTone(status)),
        el("span", { className: "badge badge-mainnet" }, [
          chainLogo(net.key, 16),
          el("span", { text: `${contract.name} · ${net.label}` }),
        ]),
      ]),
      el("dl", { className: "kv" }, [
        row("Sender", mono(lock.sender)),
        row("Receiver", mono(lock.receiver)),
        row("Asset", assetNode),
        binancePegRow,
        row("Amount", el("strong", { className: "kv-amount", text: formatLockAmount(lock.amount, asset) })),
        asset.known ? null : row("Raw amount", mono(`${lock.amount.toString()} base units`)),
        row("Hashlock (A)", mono(lock.lockAddr)),
        row("Timelock (T_reveal)", el("span", {}, [el("span", { text: timelockText }), el("span", { className: "dim", text: ` · Unix ${lock.timelock.toString()}` })])),
        row("Refund", countdownChip),
        row("Contract code", chip(code.text, code.tone)),
      ]),
    ]);
  }

  function renderLookup(outcome) {
    stopTicker();
    clear(lookupResult);
    const net = network();

    const anchor = {
      chainSec: outcome.blockTimestamp,
      perf: performance.now(),
      tickers: [],
    };

    const found = outcome.results.filter((r) => r.lock);
    const errors = outcome.results.filter((r) => r.status === "Error");

    lookupResult.appendChild(
      el("p", { className: "lookup-meta" }, [
        el("span", { className: "dim", text: "Lock ID " }),
        mono(outcome.lockId),
        el("span", { className: "dim", text: ` · ${net.label} · via ${outcome.rpcHost} · chain time ${formatUtc(outcome.blockTimestamp)}` }),
      ]),
    );

    for (const r of found) lookupResult.appendChild(lockCard(r, anchor));

    for (const r of errors) {
      lookupResult.appendChild(
        el("div", { className: "lookup-note lookup-note-alarm", attrs: { role: "alert" } }, [
          chip(`${r.contract.name}: error`, "alarm"),
          el("span", { text: ` ${r.message}` }),
        ]),
      );
    }

    if (found.length === 0 && errors.length === 0) {
      lookupResult.appendChild(
        el("div", { className: "lookup-note" }, [
          chip(STATUS.NOT_FOUND, "neutral"),
          el("span", {
            text: ` No lock with this ID on ${net.label}: both ${net.contracts[0].name} and ${net.contracts[1].name} reverted with LockNotFound. Check the network toggle and the ID.`,
          }),
        ]),
      );
    } else if (found.length > 0) {
      const absent = outcome.results.filter((r) => r.status === STATUS.NOT_FOUND).map((r) => r.contract.name);
      if (absent.length > 0) {
        lookupResult.appendChild(el("p", { className: "form-hint", text: `Not found on ${absent.join(", ")}.` }));
      }
    }

    const wrong = outcome.results.filter((r) => r.codeCheck && r.codeCheck.state !== "match");
    if (wrong.length > 0) {
      lookupResult.appendChild(
        el("div", { className: "lookup-note lookup-note-alarm", attrs: { role: "alert" } }, [
          chip("Code check failed", "alarm"),
          el("span", {
            text: ` ${wrong.map((r) => r.contract.name).join(", ")}: the live runtime code does not match the pinned hash on this RPC. Treat the result above as untrusted.`,
          }),
        ]),
      );
    }

    if (anchor.tickers.length > 0) {
      state.ticker = setInterval(() => {
        let anyPending = false;
        for (const tick of anchor.tickers) if (tick().state === "pending") anyPending = true;
        if (!anyPending) stopTicker();
      }, 1000);
    }
  }

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------

  function busy(button, working, idleText, busyText) {
    button.disabled = working;
    button.textContent = working ? busyText : idleText;
  }

  async function runLookup() {
    const id = normalizeLockId(lockInput.value);
    if (!id.ok) {
      setError(lockError, id.error);
      lockInput.setAttribute("aria-invalid", "true");
      return;
    }
    setError(lockError, "");
    lockInput.removeAttribute("aria-invalid");
    const urls = resolveRpcUrls();
    if (!urls) return;

    const job = ++state.jobs.lookup;
    stopTicker();
    busy(lookupButton, true, "Look up", "Looking up…");
    clear(lookupResult);
    lookupResult.appendChild(el("p", { className: "form-hint", text: "Reading the chain…" }));
    try {
      const outcome = await lookupLock({ networkKey: state.network, lockId: id.value, rpcUrls: urls });
      if (job !== state.jobs.lookup) return;
      renderLookup(outcome);
    } catch (err) {
      if (job !== state.jobs.lookup) return;
      clear(lookupResult);
      lookupResult.appendChild(el("div", { className: "lookup-note lookup-note-alarm", attrs: { role: "alert" } }, [chip("Could not read the chain", "alarm"), el("span", { text: ` ${errorText(err)}` })]));
    } finally {
      if (job === state.jobs.lookup) busy(lookupButton, false, "Look up", "Looking up…");
    }
  }

  async function runVerify() {
    const urls = resolveRpcUrls();
    if (!urls) return;
    const job = ++state.jobs.verify;
    busy(verifyButton, true, "Verify live on the chosen network", "Verifying…");
    verifyBanner.hidden = true;
    verifyCaveat.hidden = true;
    try {
      const outcome = await verifyContracts({ networkKey: state.network, rpcUrls: urls });
      if (job !== state.jobs.verify) return;
      renderVerifyCards(outcome.results);
      if (outcome.allMatch) {
        showVerifyBanner(
          "safe",
          `No owner, no admin key, no pause, no upgrade, no fee — verified live. Both runtime code hashes match the pinned values (read ${new Date().toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC")} via ${outcome.rpcHost}).`,
        );
        verifyCaveat.hidden = false;
      } else {
        showVerifyBanner("alarm", "NOT verified: at least one contract did not match its pinned code hash. Do not rely on it, and check the desktop program.");
      }
    } catch (err) {
      if (job !== state.jobs.verify) return;
      showVerifyBanner("alarm", `Could not verify. ${errorText(err)}`);
    } finally {
      if (job === state.jobs.verify) busy(verifyButton, false, "Verify live on the chosen network", "Verifying…");
    }
  }

  async function runScan() {
    const urls = resolveRpcUrls();
    if (!urls) return;
    const job = ++state.jobs.scan;
    busy(scanButton, true, "Scan recent events", "Scanning…");
    clear(eventsResult);
    try {
      const outcome = await scanRecentEvents({ networkKey: state.network, rpcUrls: urls });
      if (job !== state.jobs.scan) return;
      renderEvents(outcome);
    } catch (err) {
      if (job !== state.jobs.scan) return;
      clear(eventsResult);
      eventsResult.appendChild(el("div", { className: "lookup-note lookup-note-alarm", attrs: { role: "alert" } }, [chip("Scan failed", "alarm"), el("span", { text: ` ${errorText(err)}` })]));
    } finally {
      if (job === state.jobs.scan) busy(scanButton, false, "Scan recent events", "Scanning…");
    }
  }

  function renderEvents(outcome) {
    clear(eventsResult);
    eventsResult.appendChild(
      el("p", {
        className: "form-hint",
        text: `Window: blocks ${outcome.fromBlock.toString()} to ${outcome.toBlock.toString()} on ${network().label} (via ${outcome.rpcHost}). Locked ${outcome.counts.Locked} · Claimed ${outcome.counts.Claimed} · Refunded ${outcome.counts.Refunded}. A recent window only, not a total.`,
      }),
    );
    if (outcome.listed.length === 0) {
      eventsResult.appendChild(el("p", { className: "form-hint", text: "No events in this window." }));
      return;
    }
    const list = el("ul", { className: "events-list" });
    for (const ev of outcome.listed) {
      const open = el("button", { className: "btn btn-ghost btn-sm", text: "Look up", attrs: { type: "button" } });
      open.addEventListener("click", () => {
        lockInput.value = ev.lockId;
        runLookup();
        byId("lookup").scrollIntoView({ block: "start" });
      });
      list.appendChild(
        el("li", { className: "events-item" }, [
          chip(ev.event, ev.event === "Locked" ? "due" : ev.event === "Claimed" ? "safe" : "neutral"),
          el("span", { className: "dim", text: `${ev.kind === "eth" ? network().nativeSymbol : "ERC-20"} · block ${ev.blockNumber.toString()}` }),
          mono(ev.lockId),
          open,
        ]),
      );
    }
    eventsResult.appendChild(list);
  }

  // -------------------------------------------------------------------------
  // Wiring
  // -------------------------------------------------------------------------

  let selectedNetLogo = null;

  function onNetworkChange(next) {
    state.network = next;
    state.jobs.lookup++;
    state.jobs.verify++;
    state.jobs.scan++;
    stopTicker();
    describeRpcHint();
    const net = network();
    if (selectedNetLogo) {
      const logoSrc = chainLogoSrc(net.key);
      if (logoSrc) selectedNetLogo.setAttribute("src", logoSrc);
    }
    clear(verifyHint);
    verifyHint.className = "form-hint chain-inline";
    const hintIcon = chainLogo(net.key, 16);
    if (hintIcon) verifyHint.appendChild(hintIcon);
    verifyHint.appendChild(el("span", { text: `Network: ${net.label}` }));
    verifyBanner.hidden = true;
    verifyCaveat.hidden = true;
    clear(lookupResult);
    clear(eventsResult);
    renderVerifyCards(null);
    busy(lookupButton, false, "Look up", "Looking up…");
    busy(verifyButton, false, "Verify live on the chosen network", "Verifying…");
    busy(scanButton, false, "Scan recent events", "Scanning…");
  }

  const networkRadios = Array.from(document.querySelectorAll('input[name="network"]'));
  const networkButtons = Array.from(document.querySelectorAll("button[data-network]"));
  let networkSelect =
    document.querySelector('select[name="network"]') ||
    document.getElementById("network-select") ||
    document.getElementById("explorer-network");

  if (networkRadios.length === 0 && networkButtons.length === 0 && !networkSelect) {
    const netFixed = document.getElementById("net-mainnet");
    if (netFixed && netFixed.parentNode) {
      const options = Object.values(EXPLORER_NETWORKS).map((net) =>
        el("option", { text: `${net.label} (chain ${net.chainId})`, attrs: { value: net.key } }),
      );
      networkSelect = el(
        "select",
        {
          className: "form-select",
          attrs: { id: "explorer-network", name: "network", "aria-label": "EVM mainnet network" },
        },
        options,
      );
      selectedNetLogo = chainLogo("mainnet", 16);
      const selectWrap = el("div", { className: "chain-inline" }, [selectedNetLogo, networkSelect]);
      netFixed.hidden = true;
      netFixed.parentNode.appendChild(selectWrap);
    }
  }

  function syncNetworkControls(active) {
    for (const btn of networkButtons) {
      btn.setAttribute("aria-pressed", btn.dataset.network === active ? "true" : "false");
    }
    if (networkSelect && networkSelect.value !== active) {
      networkSelect.value = active;
    }
  }

  for (const radio of networkRadios) {
    radio.addEventListener("change", () => {
      if (radio.checked && Object.hasOwn(EXPLORER_NETWORKS, radio.value)) {
        onNetworkChange(radio.value);
        syncNetworkControls(radio.value);
      }
    });
  }
  if (networkSelect) {
    networkSelect.addEventListener("change", () => {
      if (Object.hasOwn(EXPLORER_NETWORKS, networkSelect.value)) {
        onNetworkChange(networkSelect.value);
        syncNetworkControls(networkSelect.value);
      }
    });
  }
  for (const btn of networkButtons) {
    btn.addEventListener("click", () => {
      const next = btn.dataset.network;
      if (next && Object.hasOwn(EXPLORER_NETWORKS, next)) {
        onNetworkChange(next);
        syncNetworkControls(next);
      }
    });
  }
  rpcInput.addEventListener("input", () => {
    if (rpcInput.value.trim() === "") {
      setError(rpcError, "");
      rpcInput.removeAttribute("aria-invalid");
    }
  });
  lookupForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runLookup();
  });
  verifyButton.addEventListener("click", runVerify);
  scanButton.addEventListener("click", runScan);

  const initialRadio = document.querySelector('input[name="network"]:checked');
  const initialBtn = networkButtons.find((b) => b.getAttribute("aria-pressed") === "true");
  const initialKey =
    initialRadio && Object.hasOwn(EXPLORER_NETWORKS, initialRadio.value)
      ? initialRadio.value
      : networkSelect && Object.hasOwn(EXPLORER_NETWORKS, networkSelect.value)
        ? networkSelect.value
        : initialBtn && Object.hasOwn(EXPLORER_NETWORKS, initialBtn.dataset.network)
          ? initialBtn.dataset.network
          : "mainnet";
  onNetworkChange(initialKey);
  syncNetworkControls(initialKey);
}
