/**
 * No1d Swap Public Website — Asset Prices, Small Facts Strip & Local Rate Calculator
 *
 * Mounts into `#market-strip-root` using `document.createElement` and
 * `textContent` exclusively (zero HTML-string sinks, zero inline styles,
 * zero external hosts).
 *
 * Security & honesty invariants:
 * - Same-origin ONLY: loads `./data/market.json` via `loadSameOriginSnapshot()`.
 * - Fails closed to `"Prices unavailable"` on fetch failure, >1 MB, or invalid fields.
 * - Age thresholds: <= 30 min fresh; > 30 min..6 h greyed out with "stale";
 *   > 6 h hides prices ("Prices unavailable").
 * - When `noid_usd === null`, renders no NOID USD price and never invents one.
 * - Display only: prices never enter invitation codes, `no1d-invite:` links,
 *   the Inspector, or any copy text.
 */

import {
  MARKET_SNAPSHOT_URL,
  computeSwapEstimate,
  formatAgeLabel,
  formatQuoteNumber,
  formatUsd,
  formatUsdVolume,
  loadSameOriginSnapshot,
  setCurrentSnapshot,
} from "./market-data.js";
import { PROTOCOL_CONSTANTS } from "./protocol-constants.js";

const DISCLAIMER_TEXT =
  "Reference only — No1d Swap does not set a price; agree on terms with your counterparty.";

// ---------------------------------------------------------------------------
// Safe DOM helpers (createElement + textContent only)
// ---------------------------------------------------------------------------

function el(tag, attrs = null, children = null) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "className") {
        node.className = v;
      } else if (k === "text") {
        node.textContent = String(v);
      } else if (k === "hidden") {
        node.hidden = Boolean(v);
      } else if (k === "disabled") {
        node.disabled = Boolean(v);
      } else if (k === "value") {
        node.value = String(v);
      } else if (k === "type") {
        node.type = String(v);
      } else if (k === "on" && typeof v === "object") {
        for (const [ev, handler] of Object.entries(v)) {
          node.addEventListener(ev, handler);
        }
      } else {
        node.setAttribute(k, v === true ? "" : String(v));
      }
    }
  }
  if (children !== null && children !== undefined) {
    const list = Array.isArray(children) ? children : [children];
    for (const child of list) {
      if (child === null || child === undefined || child === false) continue;
      if (typeof child === "string" || typeof child === "number") {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
  }
  return node;
}

function clearNode(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = null, children = null) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      node.setAttribute(k, String(v));
    }
  }
  if (children !== null && children !== undefined) {
    const list = Array.isArray(children) ? children : [children];
    for (const child of list) {
      if (child) node.appendChild(child);
    }
  }
  return node;
}

function buildNoidSparkline(history, muted) {
  if (!history || !Array.isArray(history.points) || history.points.length < 2) {
    return null;
  }
  if (typeof document.createElementNS !== "function") {
    return null;
  }

  const pts = history.points;
  const roundedChange = Math.round(history.change7dPct * 10) / 10;
  let dirClass = "sparkline-flat";
  let changeStr = "0.0%";
  if (roundedChange > 0) {
    dirClass = "sparkline-up";
    changeStr = `+${roundedChange.toFixed(1)}%`;
  } else if (roundedChange < 0) {
    dirClass = "sparkline-down";
    changeStr = `${roundedChange.toFixed(1)}%`;
  }

  const lowText = formatUsd(history.minUsd);
  const highText = formatUsd(history.maxUsd);
  const ariaLabel = `NOID 7-day USD trend: ${changeStr}, low ${lowText}, high ${highText}`;

  const width = 180;
  const height = 42;
  const padX = 3;
  const padY = 4;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const bottomY = (padY + plotH).toFixed(1);

  const tMin = pts[0][0];
  const tMax = pts[pts.length - 1][0];
  const tSpan = tMax - tMin;
  const pMin = history.minUsd;
  const pMax = history.maxUsd;
  const pSpan = pMax - pMin;

  const coords = pts.map(([t, price]) => {
    const x = tSpan > 0 ? padX + ((t - tMin) / tSpan) * plotW : padX;
    const y = pSpan > 0 ? padY + (1 - (price - pMin) / pSpan) * plotH : padY + plotH / 2;
    return [x.toFixed(1), y.toFixed(1)];
  });

  const polylinePts = coords.map(([x, y]) => `${x},${y}`).join(" ");
  const areaPath =
    `M ${coords[0][0]},${coords[0][1]} ` +
    coords
      .slice(1)
      .map(([x, y]) => `L ${x},${y}`)
      .join(" ") +
    ` L ${coords[coords.length - 1][0]},${bottomY} L ${coords[0][0]},${bottomY} Z`;
  const lastCoord = coords[coords.length - 1];

  const staleCls = muted ? " is-stale" : "";
  const svg = svgEl(
    "svg",
    {
      class: `sparkline-svg ${dirClass}${staleCls}`,
      viewBox: `0 0 ${width} ${height}`,
      role: "img",
      "aria-label": ariaLabel,
      focusable: "false",
    },
    [
      svgEl("path", { class: "sparkline-area", d: areaPath }),
      svgEl("polyline", { class: "sparkline-line", fill: "none", points: polylinePts }),
      svgEl("circle", {
        class: "sparkline-dot",
        cx: lastCoord[0],
        cy: lastCoord[1],
        r: "2.2",
      }),
    ],
  );

  return el("div", { className: `asset-sparkline ${dirClass}${staleCls}` }, [
    el("div", { className: "sparkline-head" }, [
      el("span", { className: "sparkline-label", text: "7d USD trend" }),
      el("span", {
        className: `sparkline-meta num ${dirClass}`,
        text: `${changeStr} · ${lowText}–${highText}`,
      }),
    ]),
    svg,
  ]);
}

function formatBookSimLine(label, sim) {
  if (!sim || sim.filledNoid <= 0) {
    return `${label}: no visible liquidity`;
  }
  const slipStr =
    sim.slippagePct !== null ? `${formatQuoteNumber(sim.slippagePct, 2)}% vs mid` : "—";
  if (sim.fullFill) {
    return `${label}: full fill at ${formatUsd(sim.avgPrice)} (${slipStr})`;
  }
  const pctFilled = Math.round((sim.filledNoid / sim.targetNoid) * 100);
  return `${label}: partial ${formatQuoteNumber(sim.filledNoid, 0)} / ${formatQuoteNumber(sim.targetNoid, 0)} NOID (${pctFilled}%) · avg ${formatUsd(sim.avgPrice)} (${slipStr})`;
}

function formatCompactSim(sim) {
  if (!sim || sim.filledNoid <= 0) return "no liquidity";
  if (sim.fullFill) {
    return `${formatQuoteNumber(sim.slippagePct, 2)}% vs mid`;
  }
  return `partial ${formatQuoteNumber(sim.filledNoid, 0)} NOID (${formatQuoteNumber(sim.slippagePct, 2)}% vs mid)`;
}

function buildSafeTradeBookPanel(book, isSample) {
  const badges = [
    el("span", { className: "badge badge-neutral", text: "Exchange reference" }),
  ];
  if (book.isStale) {
    badges.push(el("span", { className: "badge badge-due", text: "book stale" }));
  }
  if (isSample) {
    badges.push(el("span", { className: "badge badge-due", text: "Sample data" }));
  }

  const isThin20k = !book.simSell20000.fullFill || !book.simBuy20000.fullFill;
  const spreadText = `${formatQuoteNumber(book.spreadPct, 2)}%`;

  const panel = el(
    "div",
    {
      className: `book-panel${book.isStale ? " is-stale" : ""}`,
      role: "region",
      "aria-label": "SafeTrade NOID/USDT order book depth",
    },
    [
      el("div", { className: "book-head" }, [
        el("h3", {
          className: "book-title",
          text: "SafeTrade NOID/USDT order book (top 50 levels)",
        }),
        el("div", { className: "offer-badges" }, badges),
      ]),
      el("div", { className: "book-grid" }, [
        el("div", { className: "book-cell" }, [
          el("span", { className: "asset-fact-label", text: "Best bid / ask" }),
          el("span", {
            className: "asset-fact-val num",
            text: `${formatUsd(book.bestBid)} / ${formatUsd(book.bestAsk)}`,
          }),
          el("span", {
            className: "book-subnote num",
            text: `Mid ${formatUsd(book.mid)} · spread ${spreadText}`,
          }),
        ]),
        el("div", { className: "book-cell" }, [
          el("span", {
            className: "asset-fact-label",
            text: `Visible bids (top ${book.levelsBid})`,
          }),
          el("span", {
            className: "asset-fact-val num",
            text: `${formatQuoteNumber(book.bidDepthNoid, 0)} NOID`,
          }),
          el("span", {
            className: "book-subnote num",
            text: `${formatUsdVolume(book.bidDepthUsd)} total bid depth`,
          }),
        ]),
        el("div", { className: "book-cell" }, [
          el("span", {
            className: "asset-fact-label",
            text: `Visible asks (top ${book.levelsAsk})`,
          }),
          el("span", {
            className: "asset-fact-val num",
            text: `${formatQuoteNumber(book.askDepthNoid, 0)} NOID`,
          }),
          el("span", {
            className: "book-subnote num",
            text: `${formatUsdVolume(book.askDepthUsd)} total ask depth`,
          }),
        ]),
        el("div", { className: `book-cell book-cell-impact${isThin20k ? " is-thin" : ""}` }, [
          el("span", {
            className: "asset-fact-label",
            text: "Illustrative 20,000 NOID book impact (mainnet cap)",
          }),
          el("span", {
            className: "book-impact-line num",
            text: formatBookSimLine("Sell 20,000", book.simSell20000),
          }),
          el("span", {
            className: "book-impact-line num",
            text: formatBookSimLine("Buy 20,000", book.simBuy20000),
          }),
          el("span", {
            className: "book-subnote num",
            text: `5,000 NOID: sell ${formatCompactSim(book.simSell5000)} · buy ${formatCompactSim(book.simBuy5000)}`,
          }),
        ]),
      ]),
    ],
  );

  return el("details", { className: "book-details" }, [
    el("summary", {
      className: "book-details-summary",
      text: `Market depth · SafeTrade NOID/USDT (${formatUsd(book.bestBid)} / ${formatUsd(book.bestAsk)})`,
    }),
    panel,
  ]);
}

function formatUtcShort(isoStr) {
  if (!isoStr || typeof isoStr !== "string") return "—";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "—";
  const yyyy = String(d.getUTCFullYear()).padStart(4, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const min = String(d.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min} UTC`;
}

// ---------------------------------------------------------------------------
// Mount Market Strip & Local Rate Calculator
// ---------------------------------------------------------------------------

const STATIC_PRODUCER_WARNING =
  "Measured on 2026-11-27: one producer mined about 82 % of recent Parano1d blocks.";

/**
 * Mounts `#market-strip-root` and loads the same-origin `./data/market.json` snapshot.
 * Optional `options` allows injecting a pre-parsed snapshot or custom `fetchImpl`/`nowMs`
 * for deterministic testing.
 * @param {{ snapshot?: object, fetchImpl?: typeof fetch, nowMs?: number }} [options]
 */
export async function mountMarketStrip(options = {}) {
  const root = document.getElementById("market-strip-root");
  if (!root) return null;

  const state = {
    snapshot: null,
    loading: false,
    calcAsset: "ETH",
    userEditedQuoteUsd: { ETH: false, POL: false, BNB: false, SOL: false, BTC: false },
    userEditedNoidUsd: false,
    savedQuoteUsdInputs: { ETH: "", POL: "", BNB: "", SOL: "", BTC: "" },
  };

  clearNode(root);

  const strip = el("div", { className: "market-strip" });

  // 1. Header row (status badges, timestamp, refresh button)
  const statusBadgesBox = el("div", { className: "market-status-row" });
  const updatedText = el("span", {
    className: "market-updated num",
    text: "Loading prices…",
  });
  const refreshBtn = el("button", {
    type: "button",
    className: "btn btn-ghost btn-sm",
    text: "Refresh prices",
  });
  const head = el("div", { className: "market-head" }, [
    statusBadgesBox,
    el("div", { className: "market-status-row" }, [updatedText, refreshBtn]),
  ]);

  // 2. Asset Cards container (NOID & ETH)
  const assetGrid = el("div", { className: "asset-grid" });

  // 2b. Optional SafeTrade order-book depth slot (hidden when unavailable)
  const bookSlot = el("div", { className: "book-slot", hidden: true });

  // 3. Small Facts Bar (Parano1d top producer, ETH gas, swap time, refund deadlines)
  const factsBar = el("div", {
    className: "market-facts-bar",
    role: "region",
    "aria-label": "Network and swap timing facts",
  });

  // 4. Local Rate Calculator (100% local, zero network calls)
  const optNoidToQuote = el("option", { value: "noid", text: "Enter NOID → estimate ETH" });
  const optQuoteToNoid = el("option", { value: "eth", text: "Enter ETH → estimate NOID" });
  const sideSelect = el(
    "select",
    {
      id: "calc-side",
      className: "form-select",
    },
    [optNoidToQuote, optQuoteToNoid],
  );
  sideSelect.value = "noid";

  const amountInput = el("input", {
    id: "calc-amount",
    type: "text",
    inputmode: "decimal",
    autocomplete: "off",
    spellcheck: "false",
    className: "form-input mono",
    value: "100",
    placeholder: "100",
  });

  const ethUsdInput = el("input", {
    id: "calc-eth-usd",
    type: "text",
    inputmode: "decimal",
    autocomplete: "off",
    spellcheck: "false",
    className: "form-input mono",
    placeholder: "Reference ETH USD",
  });

  const noidUsdInput = el("input", {
    id: "calc-noid-usd",
    type: "text",
    inputmode: "decimal",
    autocomplete: "off",
    spellcheck: "false",
    className: "form-input mono",
    placeholder: "Reference NOID USD",
  });

  const quoteUsdLabel = el("label", {
    className: "form-label",
    for: "calc-eth-usd",
    text: "ETH price (USD)",
  });

  const calcPairButtons = new Map();
  const calcPairSeg = el("div", {
    className: "seg",
    role: "group",
    "aria-label": "Calculator pair",
  });
  const isStableAsset = (sym) => sym === "USDT" || sym === "USDC";
  for (const pairOpt of [
    { id: "ETH", label: "NOID / ETH", cls: "c-eth" },
    { id: "USDT", label: "NOID / USDT", cls: "c-usdt" },
    { id: "USDC", label: "NOID / USDC", cls: "c-usdc" },
    { id: "POL", label: "NOID / POL", cls: "c-pol" },
    { id: "BNB", label: "NOID / BNB", cls: "c-bnb" },
    { id: "SOL", label: "NOID / SOL", cls: "c-sol" },
    { id: "BTC", label: "NOID / BTC", cls: "c-btc" },
  ]) {
    const pBtn = el("button", {
      type: "button",
      className: `seg-btn ${pairOpt.cls}`,
      "aria-pressed": pairOpt.id === state.calcAsset ? "true" : "false",
      text: pairOpt.label,
    });
    pBtn.addEventListener("click", () => {
      const prevAsset = state.calcAsset;
      const prevIsStable = isStableAsset(prevAsset);
      if (!prevIsStable) {
        state.savedQuoteUsdInputs[prevAsset] = ethUsdInput.value;
      }
      state.calcAsset = pairOpt.id;
      for (const [k, b] of calcPairButtons.entries()) {
        b.setAttribute("aria-pressed", k === state.calcAsset ? "true" : "false");
      }
      const sym = state.calcAsset;
      const isStable = isStableAsset(sym);
      const prevWasQuote = sideSelect.value !== "noid";
      optNoidToQuote.textContent = `Enter NOID → estimate ${sym}`;
      optQuoteToNoid.value = sym.toLowerCase();
      optQuoteToNoid.textContent = `Enter ${sym} → estimate NOID`;
      sideSelect.value = prevWasQuote ? optQuoteToNoid.value : "noid";
      if (isStable) {
        ethUsdInput.value = "";
        quoteUsdLabel.textContent = "ETH price (USD)";
        ethUsdInput.setAttribute("placeholder", "$1 peg assumed");
      } else {
        ethUsdInput.value = state.savedQuoteUsdInputs[sym] || "";
        quoteUsdLabel.textContent = `${sym} price (USD)`;
        ethUsdInput.setAttribute("placeholder", `${sym} USD price`);
      }
      ethUsdInput.disabled = isStable;
      renderCalculator();
    });
    calcPairButtons.set(pairOpt.id, pBtn);
    calcPairSeg.appendChild(pBtn);
  }

  const calcPrimary = el("span", { className: "calc-primary-val num" });
  const calcSecondary = el("span", { className: "calc-secondary-val num" });
  const calcCapNote = el("span", { className: "calc-cap-note" });

  const calcResultRow = el(
    "div",
    { className: "calc-result-row", "aria-live": "polite" },
    [
      el("div", { className: "calc-output" }, [calcPrimary, calcSecondary]),
      calcCapNote,
    ],
  );

  const calcPanel = el("div", { className: "calc-panel" }, [
    el("div", { className: "calc-head" }, [
      el("h3", { className: "calc-title", text: "Swap calculator" }),
      el("div", { className: "filter-group" }, [
        calcPairSeg,
        el("span", {
          className: "badge badge-neutral",
          text: "Calculated locally in your browser",
        }),
      ]),
    ]),
    el("div", { className: "calc-grid" }, [
      el("div", { className: "calc-field" }, [
        el("label", { className: "form-label", for: "calc-side", text: "Direction" }),
        sideSelect,
      ]),
      el("div", { className: "calc-field" }, [
        el("label", { className: "form-label", for: "calc-amount", text: "Amount" }),
        amountInput,
      ]),
      el("div", { className: "calc-field" }, [quoteUsdLabel, ethUsdInput]),
      el("div", { className: "calc-field" }, [
        el("label", {
          className: "form-label",
          for: "calc-noid-usd",
          text: "NOID price (USD)",
        }),
        noidUsdInput,
      ]),
    ]),
    calcResultRow,
  ]);

  // 5. Disclaimer footer
  const disclaimer = el("p", {
    className: "market-disclaimer",
    text: `${DISCLAIMER_TEXT} Display only — prices never enter no1dinv1: codes, the Inspector, or copied text.`,
  });

  strip.appendChild(head);
  strip.appendChild(assetGrid);
  strip.appendChild(calcPanel);
  strip.appendChild(factsBar);
  strip.appendChild(bookSlot);
  strip.appendChild(disclaimer);
  root.appendChild(strip);

  // -------------------------------------------------------------------------
  // Render helpers
  // -------------------------------------------------------------------------

  const CALC_CAP_FALLBACKS = Object.freeze({
    ETH: "Caps: 20,000 NOID / 1 ETH mainnet",
    POL: "Caps: 20,000 NOID / 5,000 POL mainnet",
    BNB: "Caps: 20,000 NOID / 5 BNB mainnet",
    SOL: "Caps: 500 NOID / 25 SOL mainnet",
    BTC: "Caps: 500 NOID / 0.25 BTC mainnet",
    USDT: "Caps: 20,000 NOID / 2,500 USDT mainnet",
    USDC: "Caps: 20,000 NOID / 2,500 USDC mainnet",
  });

  function renderCalculator() {
    const asset = state.calcAsset;
    const isStable = isStableAsset(asset);
    const est = computeSwapEstimate({
      amount: amountInput.value,
      side: sideSelect.value,
      quoteUsd: ethUsdInput.value,
      noidUsd: noidUsdInput.value,
      asset,
    });

    calcCapNote.className = "calc-cap-note";
    if (!est.ok) {
      calcPrimary.textContent = "—";
      calcSecondary.textContent = est.error;
      calcCapNote.textContent = CALC_CAP_FALLBACKS[asset] || CALC_CAP_FALLBACKS.ETH;
      return;
    }

    if (isStable) {
      if (est.side === "noid") {
        calcPrimary.textContent = `${formatQuoteNumber(est.noidAmount, 6)} NOID ≈ ${formatQuoteNumber(est.quoteAmount, 2)} ${asset}`;
      } else {
        calcPrimary.textContent = `${formatQuoteNumber(est.quoteAmount, 2)} ${asset} ≈ ${formatQuoteNumber(est.noidAmount, 6)} NOID`;
      }
      calcSecondary.textContent = `Indicative value ${formatUsd(est.usdValue)} ($1 peg assumed) · 1 ${asset} ≈ ${formatQuoteNumber(est.impliedNoidPerQuote, 4)} NOID`;
    } else {
      const quoteDigits = asset === "BTC" ? 8 : asset === "POL" ? 4 : 6;
      if (est.side === "noid") {
        calcPrimary.textContent = `${formatQuoteNumber(est.noidAmount, 6)} NOID ≈ ${formatQuoteNumber(est.quoteAmount, quoteDigits)} ${asset}`;
      } else {
        calcPrimary.textContent = `${formatQuoteNumber(est.quoteAmount, quoteDigits)} ${asset} ≈ ${formatQuoteNumber(est.noidAmount, 6)} NOID`;
      }
      calcSecondary.textContent = `Indicative value ${formatUsd(est.usdValue)} · 1 ${asset} ≈ ${formatQuoteNumber(est.impliedNoidPerQuote, 2)} NOID`;
    }
    calcCapNote.textContent = est.capLabel;
    if (est.capStatus === "exceeds_mainnet") {
      calcCapNote.classList.add("is-over");
    }
  }

  function makeFactCell(label, value) {
    return el("div", { className: "asset-fact" }, [
      el("span", { className: "asset-fact-label", text: label }),
      el("span", { className: "asset-fact-val num", text: value }),
    ]);
  }

  function renderSnapshot(snap) {
    state.snapshot = snap;
    setCurrentSnapshot(snap);

    const isStaleDisplay = Boolean(snap && snap.ok && snap.isStale && !snap.isExpired);
    const isHidden = !snap || !snap.ok || snap.isExpired;

    strip.className = isStaleDisplay ? "market-strip is-stale" : "market-strip";

    // Header badges
    clearNode(statusBadgesBox);
    statusBadgesBox.appendChild(
      el("span", { className: "badge badge-neutral", text: "Reference only" }),
    );
    if (snap && snap.ok && snap.isSample) {
      statusBadgesBox.appendChild(
        el("span", { className: "badge badge-due", text: "Sample data" }),
      );
    }
    if (isStaleDisplay) {
      statusBadgesBox.appendChild(
        el("span", { className: "badge badge-due", text: "stale" }),
      );
    }
    if (isHidden) {
      statusBadgesBox.appendChild(
        el("span", {
          className: "badge badge-alarm",
          text: "Prices unavailable",
        }),
      );
    }

    // Header timestamp
    if (!snap || !snap.ok) {
      updatedText.textContent = "Prices unavailable";
    } else if (snap.isExpired) {
      updatedText.textContent = `Prices unavailable — snapshot older than 6 h (${formatUtcShort(snap.generatedAtUtc)})`;
    } else {
      const ageText = formatAgeLabel(snap.ageMs);
      const staleSuffix = isStaleDisplay ? " · stale" : "";
      updatedText.textContent = `Updated ${formatUtcShort(snap.generatedAtUtc)} · ${ageText}${staleSuffix}`;
    }

    // Asset Cards (NOID + ETH)
    clearNode(assetGrid);

    const staleCls = isStaleDisplay ? " is-stale" : "";
    const shareUnconfirmed = Boolean(
      snap &&
        snap.ok &&
        snap.parano1d &&
        (snap.parano1d.topProducerSharePct === null ||
          snap.parano1d.shareUnavailable),
    );
    const shareStale = Boolean(
      snap &&
        snap.ok &&
        snap.parano1d &&
        !shareUnconfirmed &&
        snap.parano1d.shareStale,
    );
    const topProducerFact = shareUnconfirmed
      ? "Unconfirmed"
      : snap && snap.ok && snap.parano1d
        ? `${formatQuoteNumber(snap.parano1d.topProducerSharePct, 1)}% / ${snap.parano1d.windowBlocks} blk${snap.parano1d.shareSingleSource ? " (1 source)" : ""}${shareStale ? " (stale)" : ""}`
        : `${PROTOCOL_CONSTANTS.minerConcentration.recentProducerPct} (${PROTOCOL_CONSTANTS.minerConcentration.recentProducerDateUtc})`;

    // --- NOID Card ---
    const noidMuted = Boolean(
      snap && snap.ok && (isStaleDisplay || snap.noidPriceMuted),
    );
    const noidMutedCls = noidMuted ? " is-stale" : "";

    const noidHeadBadges = [];
    if (snap && snap.ok && snap.hasNoidPrice && snap.noidLowVolume) {
      noidHeadBadges.push(
        el("span", {
          className: "badge badge-due",
          text: "thin 24 h volume (< $10,000)",
        }),
      );
    }
    if (snap && snap.ok && snap.hasNoidPrice && snap.noidPriceStale) {
      noidHeadBadges.push(
        el("span", {
          className: "badge badge-due",
          text: isStaleDisplay ? "stale" : "venue stale",
        }),
      );
    } else if (isStaleDisplay) {
      noidHeadBadges.push(
        el("span", { className: "badge badge-due", text: "stale" }),
      );
    }
    if (noidHeadBadges.length === 0 && snap && snap.ok && snap.isSample) {
      noidHeadBadges.push(
        el("span", { className: "badge badge-neutral", text: "Sample data" }),
      );
    }

    const noidPriceChildren = [];
    if (isHidden) {
      noidPriceChildren.push(
        el("span", { className: "asset-price", text: "Prices unavailable" }),
        el("span", {
          className: "asset-subprice",
          text:
            snap && snap.isExpired
              ? "Snapshot older than 6 h — prices hidden"
              : "Same-origin snapshot unavailable",
        }),
      );
    } else if (!snap.hasNoidPrice) {
      // noid_usd === null or NOID venue quote > 6 h: show NO NOID USD price and NEVER invent one
      noidPriceChildren.push(
        el("span", { className: "asset-price", text: "—" }),
        el("span", {
          className: "asset-subprice",
          text: snap.noidPriceExpired
            ? "NOID venue quote older than 6 h — hidden"
            : "No NOID USD quote in snapshot",
        }),
      );
    } else {
      const noidUsdText = formatUsd(snap.noidUsd);
      const noidSubText =
        snap.impliedNoidPerEth !== null
          ? `1 ETH ≈ ${formatQuoteNumber(snap.impliedNoidPerEth, 2)} NOID`
          : "Implied NOID/ETH unavailable (no ETH quote)";
      const venuePart = snap.noidUsdVenue || snap.sources.noidUsd;
      const volPart = `24 h vol ${formatUsdVolume(snap.noidVolume24hUsd)}`;
      const tsAgePart =
        snap.noidPriceAgeMs !== null
          ? `${formatAgeLabel(snap.noidPriceAgeMs)} (${formatUtcShort(snap.noidPriceTsUtc)})`
          : formatAgeLabel(snap.ageMs);

      noidPriceChildren.push(
        el("span", {
          className: `asset-price${noidMutedCls}`,
          text: noidUsdText,
        }),
        el("span", {
          className: "asset-subprice num",
          text: noidSubText,
        }),
        el("span", {
          className: "asset-source",
          text: `${venuePart} · ${volPart} · ${tsAgePart}`,
        }),
        el("span", {
          className: "asset-source",
          text: "One small exchange; the price can move fast",
        }),
      );
    }

    const noidSparkline =
      !isHidden && snap && snap.ok && snap.hasNoidPrice && snap.noidHistory7d
        ? buildNoidSparkline(snap.noidHistory7d, noidMuted)
        : null;

    const noidCard = el(
      "article",
      { className: `asset-card asset-card-noid${noidMutedCls}` },
      [
        el("div", { className: "asset-card-head" }, [
          el("div", { className: "asset-id" }, [
            el("span", { className: "asset-symbol c-noid", text: "NOID" }),
            el("span", { className: "asset-chain", text: "Parano1d" }),
          ]),
          el("div", { className: "offer-badges" }, noidHeadBadges),
        ]),
        el("div", { className: `asset-price-row${noidMutedCls}` }, noidPriceChildren),
        noidSparkline,
        el("div", { className: "asset-facts" }, [
          makeFactCell("Address starts with", "o1…"),
          makeFactCell("Block time", `~${PROTOCOL_CONSTANTS.parano1d.blockNomSeconds} s`),
          makeFactCell("Finality", `${PROTOCOL_CONSTANTS.parano1d.finalityBlocks} blocks`),
          makeFactCell("Mainnet cap", "20,000 NOID"),
          makeFactCell("Top producer", topProducerFact),
          makeFactCell("Swap lock", "One built-in step"),
        ]),
      ],
    );

    // --- ETH Card ---
    const ethHeadBadges = [];
    if (isStaleDisplay) {
      ethHeadBadges.push(el("span", { className: "badge badge-due", text: "stale" }));
    } else if (snap && snap.ok && snap.isSample) {
      ethHeadBadges.push(
        el("span", { className: "badge badge-neutral", text: "Sample data" }),
      );
    }

    const ethPriceChildren = [];
    if (isHidden) {
      ethPriceChildren.push(
        el("span", { className: "asset-price", text: "Prices unavailable" }),
        el("span", {
          className: "asset-subprice",
          text:
            snap && snap.isExpired
              ? "Snapshot older than 6 h — prices hidden"
              : "Same-origin snapshot unavailable",
        }),
      );
    } else if (snap.ethUsd === null) {
      ethPriceChildren.push(
        el("span", { className: "asset-price", text: "ETH price unavailable" }),
        el("span", {
          className: "asset-subprice",
          text: "Two-source ETH quote unavailable or disagreed (> 2%)",
        }),
      );
    } else {
      const ethUsdText = formatUsd(snap.ethUsd);
      const ethSubText =
        snap.impliedEthPerNoid !== null
          ? `1 NOID ≈ ${formatQuoteNumber(snap.impliedEthPerNoid, 6)} ETH`
          : "Implied NOID/ETH unavailable (no NOID quote)";
      ethPriceChildren.push(
        el("span", {
          className: `asset-price${staleCls}`,
          text: ethUsdText,
        }),
        el("span", {
          className: "asset-subprice num",
          text: ethSubText,
        }),
        el("span", {
          className: "asset-source",
          text: `ETH ${ethUsdText} · ${snap.sources.ethUsd} · ${formatAgeLabel(snap.ageMs)}${isStaleDisplay ? " · stale" : ""}`,
        }),
      );
    }

    const gasFactText =
      snap && snap.ok && snap.ethGasGwei !== null
        ? `${formatQuoteNumber(snap.ethGasGwei, 2)} gwei`
        : "—";

    const ethCard = el(
      "article",
      { className: `asset-card asset-card-eth${staleCls}` },
      [
        el("div", { className: "asset-card-head" }, [
          el("div", { className: "asset-id" }, [
            el("span", { className: "asset-symbol c-eth", text: "ETH" }),
            el("span", { className: "asset-chain", text: "Ethereum" }),
          ]),
          el("div", { className: "offer-badges" }, ethHeadBadges),
        ]),
        el("div", { className: `asset-price-row${staleCls}` }, ethPriceChildren),
        el("div", { className: "asset-facts" }, [
          makeFactCell("Address starts with", "0x…"),
          makeFactCell("Block time", "~12 s"),
          makeFactCell("Finality", "~15–19 min"),
          makeFactCell("Mainnet cap", "1 ETH"),
          makeFactCell("Swap contract", "No fee · cannot be changed"),
          makeFactCell("Gas", gasFactText),
        ]),
      ],
    );

    assetGrid.appendChild(noidCard);
    assetGrid.appendChild(ethCard);

    // Optional reference cards for POL (Polygon PoS), BNB (BNB Smart Chain), SOL (Solana), and BTC (Bitcoin)
    const buildExtraAssetCard = ({
      symbol,
      slug,
      chainName,
      usd,
      impliedQuotePerNoid,
      sourceLabel,
      capText,
      addrPrefix,
      contractText,
    }) => {
      if (isHidden || usd === null) return null;
      const usdText = formatUsd(usd);
      const subText =
        impliedQuotePerNoid !== null
          ? `1 NOID ≈ ${formatQuoteNumber(impliedQuotePerNoid, symbol === "BTC" ? 8 : symbol === "POL" ? 4 : 6)} ${symbol}`
          : `Implied NOID/${symbol} unavailable (no NOID quote)`;
      const src = sourceLabel || (snap && snap.sources ? snap.sources.ethUsd : null) || "Reference";
      return el("article", { className: `asset-card asset-card-${slug}${staleCls}` }, [
        el("div", { className: "asset-card-head" }, [
          el("div", { className: "asset-id" }, [
            el("span", { className: `asset-symbol c-${slug}`, text: symbol }),
            el("span", { className: "asset-chain", text: chainName }),
          ]),
          el("div", { className: "offer-badges" }, ethHeadBadges.map((b) => b.cloneNode ? b.cloneNode(true) : el("span", { className: b.className, text: b.textContent }))),
        ]),
        el("div", { className: `asset-price-row${staleCls}` }, [
          el("span", { className: `asset-price${staleCls}`, text: usdText }),
          el("span", { className: "asset-subprice num", text: subText }),
          el("span", {
            className: "asset-source",
            text: `${symbol} ${usdText} · ${src} · ${formatAgeLabel(snap.ageMs)}${isStaleDisplay ? " · stale" : ""}`,
          }),
        ]),
        el("div", { className: "asset-facts" }, [
          makeFactCell("Address starts with", addrPrefix),
          makeFactCell("Mainnet cap", capText),
          makeFactCell("Swap contract", contractText),
        ]),
      ]);
    };

    if (!isHidden && snap && snap.ok) {
      const extraSpecs = [
        {
          symbol: "POL",
          slug: "pol",
          chainName: "Polygon PoS",
          usd: snap.polUsd,
          impliedQuotePerNoid: snap.impliedPolPerNoid,
          sourceLabel: snap.sources && snap.sources.polUsd,
          capText: "5,000 POL",
          addrPrefix: "0x…",
          contractText: "Pinned · cannot be changed",
        },
        {
          symbol: "BNB",
          slug: "bnb",
          chainName: "BNB Smart Chain",
          usd: snap.bnbUsd,
          impliedQuotePerNoid: snap.impliedBnbPerNoid,
          sourceLabel: snap.sources && snap.sources.bnbUsd,
          capText: "5 BNB",
          addrPrefix: "0x…",
          contractText: "Pinned · cannot be changed",
        },
        {
          symbol: "SOL",
          slug: "sol",
          chainName: "Solana",
          usd: snap.solUsd,
          impliedQuotePerNoid: snap.impliedSolPerNoid,
          sourceLabel: snap.sources && snap.sources.solUsd,
          capText: "25 SOL",
          addrPrefix: "Base58",
          contractText: "Pinned immutable program",
        },
        {
          symbol: "BTC",
          slug: "btc",
          chainName: "Bitcoin",
          usd: snap.btcUsd,
          impliedQuotePerNoid: snap.impliedBtcPerNoid,
          sourceLabel: snap.sources && snap.sources.btcUsd,
          capText: "0.25 BTC",
          addrPrefix: "bc1q…",
          contractText: "P2WSH SegWit v0 HTLC",
        },
      ];
      for (const spec of extraSpecs) {
        const card = buildExtraAssetCard(spec);
        if (card) assetGrid.appendChild(card);
      }
    }

    // Optional SafeTrade order-book depth panel
    clearNode(bookSlot);
    if (!isHidden && snap && snap.ok && snap.safetradeBook) {
      bookSlot.hidden = false;
      bookSlot.appendChild(buildSafeTradeBookPanel(snap.safetradeBook, snap.isSample));
    } else {
      bookSlot.hidden = true;
    }

    // Small Facts Bar (prominent miner warning + observed reorgs, gas, usual swap time, worst-case deadlines)
    clearNode(factsBar);
    const producerDetail = shareUnconfirmed
      ? `Unconfirmed — the program only warns about the mining share`
      : snap && snap.ok && snap.parano1d
        ? `${formatQuoteNumber(snap.parano1d.topProducerSharePct, 1)}% over ${snap.parano1d.windowBlocks} blocks · measured ${formatUtcShort(snap.parano1d.measuredAtUtc)}${shareStale ? " · stale" : ""}${snap.parano1d.shareSingleSource ? " · one source (Noidium); the desktop app checks your own node before Bob locks" : ""} · the program warns Bob above 35%, loudly above 50%`
        : `${PROTOCOL_CONSTANTS.minerConcentration.recentProducerPct} · measured ${PROTOCOL_CONSTANTS.minerConcentration.recentProducerDateUtc} UTC · the program warns Bob above 35%, loudly above 50%`;

    let reorgNode = null;
    if (!isHidden && snap && snap.ok && snap.parano1d && snap.parano1d.reorgs) {
      const r = snap.parano1d.reorgs;
      const finality = PROTOCOL_CONSTANTS.parano1d.finalityBlocks;
      const reorgText =
        r.recentCount > 0
          ? `Recent reorgs: max depth ${r.maxDepth} across ${r.recentCount} observed${r.spanBlocks !== null ? ` over ${formatQuoteNumber(r.spanBlocks, 0)} blocks` : ""} (hard finality: ${finality} blocks)`
          : `Recent reorgs: 0 observed (${formatQuoteNumber(r.orphanedTotal, 0)} orphaned · hard finality: ${finality} blocks)`;
      reorgNode = el("span", {
        className: `asset-fact-reorg num${r.maxDepth >= finality ? " c-alarm" : ""}`,
        text: reorgText,
      });
    }

    factsBar.appendChild(
      el("div", { className: `market-fact market-fact-warn${shareStale ? " is-stale" : ""}` }, [
        el("span", {
          className: "asset-fact-label",
          text: "Parano1d top producer",
        }),
        el("span", { className: "asset-fact-val num", text: producerDetail }),
        // Static dated warning: shown whether or not the live share is known.
        el("span", { className: "asset-fact-note", text: STATIC_PRODUCER_WARNING }),
        reorgNode,
      ]),
    );
    factsBar.appendChild(
      el("div", { className: "market-fact" }, [
        el("span", { className: "asset-fact-label", text: "ETH gas" }),
        el("span", { className: "asset-fact-val num", text: gasFactText }),
      ]),
    );
    factsBar.appendChild(
      el("div", { className: "market-fact" }, [
        el("span", { className: "asset-fact-label", text: "Usual swap time" }),
        el("span", {
          className: "asset-fact-val num",
          text: `~${PROTOCOL_CONSTANTS.timings.usualMinutes} min (both sides online)`,
        }),
      ]),
    );
    factsBar.appendChild(
      el("div", { className: "market-fact" }, [
        el("span", {
          className: "asset-fact-label",
          text: "Worst-case refund deadlines",
        }),
        el("span", {
          className: "asset-fact-val num",
          text: `NOID ${PROTOCOL_CONSTANTS.timings.mainnet.aliceRefundBack} after Prepare · ETH ${PROTOCOL_CONSTANTS.timings.mainnet.bobRefundBack} after Bob lock`,
        }),
      ]),
    );

    // Sync calculator reference inputs ONLY if user hasn't manually edited them
    const liveQuotes = {
      ETH: snap && snap.ok && snap.pricesVisible && snap.ethUsd !== null ? String(snap.ethUsd) : "",
      POL: snap && snap.ok && snap.pricesVisible && snap.polUsd !== null ? String(snap.polUsd) : "",
      BNB: snap && snap.ok && snap.pricesVisible && snap.bnbUsd !== null ? String(snap.bnbUsd) : "",
      SOL: snap && snap.ok && snap.pricesVisible && snap.solUsd !== null ? String(snap.solUsd) : "",
      BTC: snap && snap.ok && snap.pricesVisible && snap.btcUsd !== null ? String(snap.btcUsd) : "",
    };
    for (const sym of ["ETH", "POL", "BNB", "SOL", "BTC"]) {
      if (!state.userEditedQuoteUsd[sym]) {
        state.savedQuoteUsdInputs[sym] = liveQuotes[sym];
        if (state.calcAsset === sym) {
          ethUsdInput.value = liveQuotes[sym];
        }
      }
    }
    if (!state.userEditedNoidUsd) {
      noidUsdInput.value =
        snap && snap.ok && snap.pricesVisible && snap.hasNoidPrice && !snap.noidPriceMuted
          ? String(snap.noidUsd)
          : "";
    }

    renderCalculator();
  }

  // Calculator listeners (zero network calls)
  sideSelect.addEventListener("change", renderCalculator);
  amountInput.addEventListener("input", renderCalculator);
  ethUsdInput.addEventListener("input", () => {
    if (!isStableAsset(state.calcAsset)) {
      state.userEditedQuoteUsd[state.calcAsset] = true;
      state.savedQuoteUsdInputs[state.calcAsset] = ethUsdInput.value;
    }
    renderCalculator();
  });
  noidUsdInput.addEventListener("input", () => {
    state.userEditedNoidUsd = true;
    renderCalculator();
  });

  async function fetchAndRender() {
    if (state.loading) return null;
    state.loading = true;
    refreshBtn.disabled = true;
    refreshBtn.textContent = "Refreshing…";
    try {
      const snap = await loadSameOriginSnapshot(
        MARKET_SNAPSHOT_URL,
        options.fetchImpl,
        options.nowMs,
      );
      renderSnapshot(snap);
      return snap;
    } finally {
      state.loading = false;
      refreshBtn.disabled = false;
      refreshBtn.textContent = "Refresh snapshot";
    }
  }

  refreshBtn.addEventListener("click", () => {
    state.userEditedQuoteUsd = { ETH: false, POL: false, BNB: false, SOL: false, BTC: false };
    state.userEditedNoidUsd = false;
    fetchAndRender();
  });

  if (options.snapshot) {
    renderSnapshot(options.snapshot);
    return options.snapshot;
  }
  return fetchAndRender();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      mountMarketStrip();
    });
  } else {
    mountMarketStrip();
  }
}
