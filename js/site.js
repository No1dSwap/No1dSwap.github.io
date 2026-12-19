/* No1d Swap Public Website — Front-door interactions
 * Handles:
 *  - Accessible 6-step swap timeline walkthrough
 *  - OS download & signature verification tab switcher
 *  - Copy-to-clipboard buttons with visual confirmation and read-back toast
 *  - Mobile navigation menu toggle
 *
 * Security notes:
 *  - Uses textContent and explicit DOM nodes only (no HTML-string sinks or dynamic code evaluation).
 *  - Zero external network requests, zero cookies, zero wallet probes.
 */

import { PROTOCOL_CONSTANTS } from "./protocol-constants.js";

/* Frame guard. GitHub Pages cannot send frame-ancestors, so the page refuses to
 * run inside another page: the CSS keeps the body hidden until this check has
 * set data-frame-check on <html>. A cross-origin access error counts as framed. */
function isFramed() {
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
}

const FRAMED = isFramed();
if (FRAMED) {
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
}

/* The site used to be one long page. Old links such as /#download now land on the
 * page that holds that part. A fixed table decides the target; the hash itself is
 * never copied into the new address. Only the home page does this, so a page's own
 * #contracts or #why-desktop is left alone. */
const MOVED_SECTIONS = Object.freeze({
  "#market": "./rates.html",
  "#how-it-works": "./how-it-works.html",
  "#why-desktop": "./how-it-works.html#why-desktop",
  "#post-an-offer": "./post-an-offer.html",
  "#limits": "./limits.html",
  "#contracts": "./limits.html#contracts",
  "#download": "./download.html",
});

function redirectMovedSections() {
  if (!/(^|\/)(index\.html)?$/.test(window.location.pathname)) return;
  const target = Object.hasOwn(MOVED_SECTIONS, window.location.hash) ? MOVED_SECTIONS[window.location.hash] : null;
  if (target) window.location.replace(target);
}

if (!FRAMED) redirectMovedSections();

const SWAP_STEPS = Object.freeze([
  Object.freeze({
    title: "1. Bob goes first and posts an offer",
    actor: "Bob · Desktop app",
    body: "Bob gives the ETH, USDT, USDC, POL, BNB, SOL or BTC and wants NOID, so he makes the swap first. In the app he presses Post an offer, picks any of the 8 live mainnets, fills in the amounts and his addresses, and presses Prepare the offer. He can publish it to the offers board (with optional one-click encrypted Nostr handover) or send Alice his invitation code directly. Either way the invitation holds public details only. No secret is ever in it.",
    meta: [
      { text: "Public details only, no secrets", tone: "safe" },
      { text: "Posting is optional: it only lists the offer", tone: "neutral" },
    ],
  }),
  Object.freeze({
    title: "2. Alice takes the offer",
    actor: "Alice · Desktop app",
    body: "Alice picks Bob's offer on the Offers screen and presses Take this offer, or pastes his code into New swap. The form fills itself in, and she checks every value against what they agreed. When she presses Make the swap, her program creates fresh keys for this one swap (so her main wallets are untouched) and a new secret from the computer's random generator, and saves the swap file. Making the swap starts the clock, so both people should be at their screens.",
    meta: [
      { text: "Fresh keys for this one swap", tone: "safe" },
      { text: "Starts the NOID deadline clock", tone: "due" },
    ],
  }),
  Object.freeze({
    title: "3. Compare the check line",
    actor: "Alice & Bob · Separate channel",
    body: "Alice sends Bob a copy of her swap file (or completes the encrypted Nostr handover inside the app). Bob opens it, and his program checks every term on his own computer. Both screens then show a check line: four groups of four digits. Alice and Bob read them to each other over another channel (a call, a chat or in person), and each confirms that the two lines match.",
    meta: [
      { text: "Four groups of four digits", tone: "safe" },
      { text: "Catches a changed file or address", tone: "due" },
    ],
  }),
  Object.freeze({
    title: "4. Approve once each",
    actor: "Alice & Bob · Desktop app",
    body: "Each person approves once, on a screen that says exactly what they give and what they get. Nothing is sent before then. Bob's approval also shows how much of Parano1d's mining one producer has (the program warns above 35% and loudly above 50%, says 'unknown' when it cannot read it, and does not refuse) and says that he should swap only with someone he has a reason to trust.",
    meta: [
      { text: "EVM mainnets: up to 20,000 NOID · 1 ETH / 5,000 POL / 5 BNB / 2,500 USDT or USDC", tone: "safe" },
      { text: "Solana: up to 500 NOID · 25 SOL / 2,500 USDC · Bitcoin: up to 500 NOID · 0.25 BTC", tone: "safe" },
      { text: "Bob's miner warning: above 35%, loud above 50%, never a refusal", tone: "due" },
    ],
  }),
  Object.freeze({
    title: "5. Both deposit from the app",
    actor: "Alice & Bob · Desktop app",
    body: "Each person deposits into the swap's own address (or scans the inline QR code) that their program made, from inside their own app and never through this website. Alice deposits the NOID (plus a small native gas amount on ERC-20 swaps). Bob deposits the ETH, USDT, USDC, POL, BNB, SOL or BTC, and his program locks it only after Alice's funding is final. A deposit that is too small is flagged with the exact shortfall.",
    meta: [
      { text: "Deposits happen in the desktop app only", tone: "safe" },
      { text: "Too-small deposits are flagged with exact shortfalls", tone: "due" },
    ],
  }),
  Object.freeze({
    title: "6. The programs finish the swap (about 50 minutes)",
    actor: "Both desktop apps",
    body: "From here the two programs do the rest, behind safety checks and live finality progress bars. Alice's program puts the NOID into the swap contract. Once that is final, Bob's program locks his ETH, USDT, USDC, POL, BNB, SOL or BTC. Alice's program claims it, which makes the secret public. Bob's program reads the secret and claims the NOID, and both programs sweep leftovers to the payout addresses. If the swap stops, Bob's funds return after the counterparty timelock (about 2 h 20 m on EVM, ~1 h on Solana, or the Bitcoin P2WSH timelock shown before approval) and Alice's NOID after about 6 h 45 m (~4 h 34 m on Solana).",
    meta: [
      { text: "A normal swap takes about 50 minutes", tone: "safe" },
      { text: "Keep both computers on until it is done (Bob has at least 75 minutes to claim)", tone: "due" },
    ],
  }),
]);

/**
 * Display a brief accessible toast message with copy read-back.
 * @param {string} message
 */
function showToast(message) {
  const region = document.getElementById("toast-region");
  if (!region) return;

  // Keep toast stack lean (at most 2 visible)
  while (region.children.length >= 2) {
    region.removeChild(region.firstElementChild);
  }

  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  region.appendChild(toast);

  window.setTimeout(() => {
    if (toast.parentNode === region) {
      region.removeChild(toast);
    }
  }, 3600);
}

/**
 * Format a compact read-back preview for clipboard confirmation.
 * Keeps short values whole and shows unambiguous prefix + suffix for long strings.
 * @param {string} value
 * @returns {string}
 */
function formatReadback(value) {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= 48) return clean;
  return `${clean.slice(0, 20)}…${clean.slice(-14)}`;
}

/**
 * Copy text to clipboard using Clipboard API with a read-only textarea fallback.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
async function copyText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to selection fallback below.
    }
  }

  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.className = "sr-only";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Wire up the mobile navigation toggle.
 */
function initMobileNav() {
  const toggle = document.getElementById("nav-toggle");
  const nav = document.getElementById("site-nav");
  if (!toggle || !nav) return;

  const setOpen = (open) => {
    nav.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "Close" : "Menu";
  };

  toggle.addEventListener("click", () => {
    const isOpen = toggle.getAttribute("aria-expanded") === "true";
    setOpen(!isOpen);
  });

  nav.addEventListener("click", (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.closest("a.nav-link")) {
      setOpen(false);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      toggle.focus();
    }
  });
}

/**
 * Wire up the interactive 6-step swap timeline.
 */
function initTimeline() {
  const root = document.getElementById("swap-timeline");
  if (!root) return;

  const tabs = Array.from(root.querySelectorAll(".timeline-step[data-step]"));
  const detail = document.getElementById("timeline-detail");
  const titleEl = document.getElementById("timeline-detail-title");
  const actorEl = document.getElementById("timeline-detail-actor");
  const bodyEl = document.getElementById("timeline-detail-body");
  const metaEl = document.getElementById("timeline-detail-meta");
  const prevBtn = document.getElementById("timeline-prev");
  const nextBtn = document.getElementById("timeline-next");
  const counterEl = document.getElementById("timeline-counter");

  if (!tabs.length || !detail || !titleEl || !actorEl || !bodyEl || !metaEl) return;

  let activeIndex = 0;

  const renderStep = (index, moveFocus = false, animate = true) => {
    const clamped = Math.max(0, Math.min(SWAP_STEPS.length - 1, index));
    activeIndex = clamped;
    const step = SWAP_STEPS[clamped];

    tabs.forEach((btn, idx) => {
      const selected = idx === clamped;
      btn.setAttribute("aria-selected", String(selected));
      btn.classList.toggle("is-active", selected);
      btn.classList.toggle("is-done", idx < clamped);
      btn.tabIndex = selected ? 0 : -1;
    });

    detail.setAttribute("aria-labelledby", tabs[clamped].id);
    titleEl.textContent = step.title;
    actorEl.textContent = step.actor;
    bodyEl.textContent = step.body;

    // Rebuild metadata chips using explicit DOM nodes.
    while (metaEl.firstChild) {
      metaEl.removeChild(metaEl.firstChild);
    }
    for (const item of step.meta) {
      const chip = document.createElement("span");
      chip.className = item.tone === "safe"
        ? "chip chip-safe"
        : item.tone === "due"
          ? "chip chip-due"
          : "chip";
      chip.textContent = item.text;
      metaEl.appendChild(chip);
    }

    if (counterEl) {
      counterEl.textContent = `${clamped + 1} / ${SWAP_STEPS.length}`;
    }
    if (prevBtn) {
      prevBtn.disabled = clamped === 0;
    }
    if (nextBtn) {
      nextBtn.disabled = clamped === SWAP_STEPS.length - 1;
    }

    if (animate) {
      detail.classList.remove("is-switching");
      void detail.offsetWidth;
      detail.classList.add("is-switching");
    }

    if (moveFocus) {
      tabs[clamped].focus();
    }
  };

  tabs.forEach((btn, idx) => {
    btn.addEventListener("click", () => renderStep(idx));
    btn.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        renderStep((idx + 1) % SWAP_STEPS.length, true);
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        renderStep((idx - 1 + SWAP_STEPS.length) % SWAP_STEPS.length, true);
      } else if (event.key === "Home") {
        event.preventDefault();
        renderStep(0, true);
      } else if (event.key === "End") {
        event.preventDefault();
        renderStep(SWAP_STEPS.length - 1, true);
      }
    });
  });

  if (prevBtn) {
    prevBtn.addEventListener("click", () => renderStep(activeIndex - 1));
  }
  if (nextBtn) {
    nextBtn.addEventListener("click", () => renderStep(activeIndex + 1));
  }

  renderStep(0, false, false);
}

/**
 * Wire up the macOS / Windows download & verification tabs.
 */
function initDownloadTabs() {
  const container = document.getElementById("download-tabs");
  if (!container) return;

  const tabs = Array.from(container.querySelectorAll("[data-os-tab]"));
  if (!tabs.length) return;

  const selectOs = (osName, moveFocus = false, animate = true) => {
    tabs.forEach((tab) => {
      const isSelected = tab.dataset.osTab === osName;
      tab.setAttribute("aria-selected", String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
      const panelId = tab.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      if (panel) {
        panel.hidden = !isSelected;
        if (isSelected && animate) {
          panel.classList.remove("is-panel-enter");
          void panel.offsetWidth;
          panel.classList.add("is-panel-enter");
        }
      }
      if (isSelected && moveFocus) {
        tab.focus();
      }
    });
  };

  tabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => {
      if (tab.dataset.osTab) selectOs(tab.dataset.osTab);
    });
    tab.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const nextIdx = event.key === "ArrowRight"
          ? (idx + 1) % tabs.length
          : (idx - 1 + tabs.length) % tabs.length;
        const nextOs = tabs[nextIdx].dataset.osTab;
        if (nextOs) selectOs(nextOs, true);
      } else if (event.key === "Home") {
        event.preventDefault();
        const firstOs = tabs[0].dataset.osTab;
        if (firstOs) selectOs(firstOs, true);
      } else if (event.key === "End") {
        event.preventDefault();
        const lastOs = tabs[tabs.length - 1].dataset.osTab;
        if (lastOs) selectOs(lastOs, true);
      }
    });
  });

  // Polite local default based on OS user-agent string (no network or tracking).
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const defaultOs = /Windows/i.test(ua) ? "windows" : "macos";
  selectOs(defaultOs, false, false);
}

/**
 * Wire up all declarative copy buttons ([data-copy-text]).
 */
function initCopyButtons() {
  const timers = new WeakMap();

  document.addEventListener("click", async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const btn = target.closest("button[data-copy-text]");
    if (!(btn instanceof HTMLButtonElement)) return;

    const text = btn.dataset.copyText;
    if (!text) return;

    const label = btn.dataset.copyLabel || "Value";
    if (!btn.dataset.origLabel) {
      btn.dataset.origLabel = btn.textContent ? btn.textContent.trim() : "Copy";
    }

    const ok = await copyText(text);
    const prevTimer = timers.get(btn);
    if (prevTimer) window.clearTimeout(prevTimer);

    if (ok) {
      btn.classList.add("is-copied");
      btn.textContent = "Copied";
      showToast(`${label} copied: ${formatReadback(text)}`);
    } else {
      btn.textContent = "Copy failed";
      showToast(`Clipboard blocked — select and copy ${label} manually.`);
    }

    const resetTimer = window.setTimeout(() => {
      btn.classList.remove("is-copied");
      btn.textContent = btn.dataset.origLabel || "Copy";
    }, 2200);
    timers.set(btn, resetTimer);
  });
}

/**
 * Keep version labels, installer filenames, and verification commands synced
 * from PROTOCOL_CONSTANTS (single source of truth).
 */
function syncReleaseConstants() {
  const versionLabel = `v${PROTOCOL_CONSTANTS.version}`;
  const releaseUrl = `https://github.com/${PROTOCOL_CONSTANTS.repo}/releases/tag/${versionLabel}`;
  const macFile = PROTOCOL_CONSTANTS.installers.macosArm64;
  const winFile = PROTOCOL_CONSTANTS.installers.windows;
  const commands = {
    notice: PROTOCOL_CONSTANTS.verifyCommands.notice,
    macSha256: PROTOCOL_CONSTANTS.verifyCommands.macSha256,
    winSha256: PROTOCOL_CONSTANTS.verifyCommands.winSha256,
    macAttestation: `gh attestation verify ${macFile} --repo ${PROTOCOL_CONSTANTS.repo}`,
    winAttestation: `gh attestation verify ${winFile} --repo ${PROTOCOL_CONSTANTS.repo}`,
  };

  document.querySelectorAll("[data-release-version]").forEach((el) => {
    el.textContent = versionLabel;
  });
  document.querySelectorAll("a[data-release-link]").forEach((el) => {
    el.setAttribute("href", releaseUrl);
  });
  document.querySelectorAll("[data-release-cta]").forEach((el) => {
    el.textContent = `Open the ${versionLabel} release`;
  });
  document.querySelectorAll("[data-installer-mac]").forEach((el) => {
    el.textContent = macFile;
  });
  document.querySelectorAll("[data-installer-win]").forEach((el) => {
    el.textContent = winFile;
  });
  document.querySelectorAll("[data-cmd-text]").forEach((el) => {
    const key = el.dataset.cmdText;
    if (key && Object.prototype.hasOwnProperty.call(commands, key)) {
      el.textContent = commands[key];
    }
  });
  document.querySelectorAll("button[data-copy-cmd]").forEach((btn) => {
    const key = btn.dataset.copyCmd;
    if (key && Object.prototype.hasOwnProperty.call(commands, key)) {
      btn.dataset.copyText = commands[key];
    }
  });
}

/**
 * Interactive Ethereum asset spotlight inside the Hero HTLC stage.
 * Uses CSS class toggles and explicit DOM nodes only (zero inline styles).
 */
function initHeroStage() {
  const stage = document.getElementById("hero-swap-stage");
  if (!stage) return;

  const pills = Array.from(stage.querySelectorAll("button[data-stage-asset]"));
  const capEl = document.getElementById("stage-eth-cap");
  const subEl = document.getElementById("stage-eth-sub");
  const chainEl = document.getElementById("stage-other-chain");
  const noidCapEl = document.getElementById("stage-noid-cap");
  const noidSubEl = document.getElementById("stage-noid-sub");
  const step2El = document.getElementById("stage-step2-text");
  if (!pills.length || !capEl || !subEl) return;

  const ASSET_PREVIEWS = Object.freeze({
    usdt: Object.freeze({
      cls: "stage-focus-usdt",
      chain: "Ethereum",
      capClass: "c-usdt",
      capText: "Cap: 2,500 USDT",
      subText: "Pinned contract 0x921f…8507 · Refund after ~2 h 20 m",
      noidCap: "Cap: 20,000 NOID",
      noidSub: "Refund after ~6 h 45 m · the secret stays private",
      step2: "USDT locks",
    }),
    usdc: Object.freeze({
      cls: "stage-focus-usdc",
      chain: "Ethereum",
      capClass: "c-usdc",
      capText: "Cap: 2,500 USDC",
      subText: "Pinned contract 0x921f…8507 · Refund after ~2 h 20 m",
      noidCap: "Cap: 20,000 NOID",
      noidSub: "Refund after ~6 h 45 m · the secret stays private",
      step2: "USDC locks",
    }),
    eth: Object.freeze({
      cls: "stage-focus-eth",
      chain: "Ethereum",
      capClass: "c-eth",
      capText: "Cap: 1 ETH",
      subText: "Pinned contract 0x4e36…4D70 · Refund after ~2 h 20 m",
      noidCap: "Cap: 20,000 NOID",
      noidSub: "Refund after ~6 h 45 m · the secret stays private",
      step2: "ETH locks",
    }),
    sol: Object.freeze({
      cls: "stage-focus-sol",
      chain: "Solana",
      capClass: "c-sol",
      capText: "Cap: 25 SOL",
      subText: "Immutable Solana program · Refund after ~1 h",
      noidCap: "Cap: 500 NOID",
      noidSub: "Refund after ~4 h 34 m · the secret stays private",
      step2: "SOL locks",
    }),
    btc: Object.freeze({
      cls: "stage-focus-btc",
      chain: "Bitcoin",
      capClass: "c-btc",
      capText: "Cap: 0.25 BTC",
      subText: "Native P2WSH SegWit v0 HTLC · Timelock shown in app",
      noidCap: "Cap: 500 NOID",
      noidSub: "Timelock shown before approval · the secret stays private",
      step2: "BTC locks",
    }),
  });

  let activeAsset = null;

  const renderDefaultCap = () => {
    while (capEl.firstChild) capEl.removeChild(capEl.firstChild);
    const stableSpan = document.createElement("span");
    stableSpan.className = "c-usdt";
    stableSpan.textContent = "2,500 USDT/C";
    const sep = document.createTextNode(" · ");
    const ethSpan = document.createElement("span");
    ethSpan.className = "c-eth";
    ethSpan.textContent = "1 ETH";
    capEl.appendChild(stableSpan);
    capEl.appendChild(sep);
    capEl.appendChild(ethSpan);
    subEl.textContent = "Pinned contracts · Refund after ~2 h 20 m";
    if (chainEl) chainEl.textContent = "Ethereum";
    if (noidCapEl) noidCapEl.textContent = "Cap: 20,000 NOID";
    if (noidSubEl) noidSubEl.textContent = "Refund after ~6 h 45 m · the secret stays private";
    if (step2El) step2El.textContent = "ETH or token locks";
  };

  const setFocus = (asset) => {
    activeAsset = activeAsset === asset ? null : asset;
    stage.classList.remove("stage-focus-usdt", "stage-focus-usdc", "stage-focus-eth", "stage-focus-sol", "stage-focus-btc");

    pills.forEach((pill) => {
      const selected = pill.dataset.stageAsset === activeAsset;
      pill.setAttribute("aria-pressed", String(selected));
    });

    if (!activeAsset || !Object.prototype.hasOwnProperty.call(ASSET_PREVIEWS, activeAsset)) {
      renderDefaultCap();
      return;
    }

    const spec = ASSET_PREVIEWS[activeAsset];
    stage.classList.add(spec.cls);
    while (capEl.firstChild) capEl.removeChild(capEl.firstChild);
    const span = document.createElement("span");
    span.className = spec.capClass;
    span.textContent = spec.capText;
    capEl.appendChild(span);
    subEl.textContent = spec.subText;
    if (chainEl) chainEl.textContent = spec.chain;
    if (noidCapEl) noidCapEl.textContent = spec.noidCap;
    if (noidSubEl) noidSubEl.textContent = spec.noidSub;
    if (step2El) step2El.textContent = spec.step2;
  };

  pills.forEach((pill) => {
    pill.addEventListener("click", () => {
      const asset = pill.dataset.stageAsset;
      if (asset) setFocus(asset);
    });
  });
}

/**
 * Safe scroll-reveal for below-the-fold sections.
 * Never hides elements under prefers-reduced-motion or without IntersectionObserver.
 */
function initScrollReveal() {
  const reduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || typeof window.IntersectionObserver !== "function") return;

  const nodes = Array.from(document.querySelectorAll(".reveal"));
  if (!nodes.length) return;

  const vh = window.innerHeight || 800;
  nodes.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top < vh * 0.94) {
      el.classList.add("is-visible");
    }
  });

  document.documentElement.classList.add("has-reveal");

  const observer = new window.IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      }
    },
    { rootMargin: "0px 0px -36px 0px", threshold: 0.05 },
  );

  nodes.forEach((el) => {
    if (!el.classList.contains("is-visible")) {
      observer.observe(el);
    }
  });
}

/**
 * Highlight the active section link in the sticky glass header.
 */
function initNavSpy() {
  if (typeof window.IntersectionObserver !== "function") return;

  const links = Array.from(document.querySelectorAll(".site-nav .nav-link[href^=\"#\"]"));
  if (!links.length) return;

  const linkById = new Map();
  const sections = [];
  for (const link of links) {
    const href = link.getAttribute("href");
    if (!href || href.length < 2) continue;
    const id = href.slice(1);
    const sec = document.getElementById(id);
    if (sec) {
      linkById.set(id, link);
      sections.push(sec);
    }
  }
  if (!sections.length) return;

  const setActive = (id) => {
    for (const [secId, link] of linkById.entries()) {
      link.classList.toggle("is-active", secId === id);
    }
  };

  const observer = new window.IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.target.id) {
          setActive(entry.target.id);
        }
      }
    },
    { rootMargin: "-25% 0px -60% 0px", threshold: 0 },
  );

  sections.forEach((sec) => observer.observe(sec));
}

const YP_CHAIN_SPECS = Object.freeze({
  eth: Object.freeze({
    lp: "Provide Liquidity: Live (ETH · USDC · USDT)",
    contract: "0x4e364cC86EdBF307CC6F336F3a72e1a24d284D70 (ETH) · 0x921f6A054D99cAf681D74Ca1508476B914F98507 (ERC-20)",
    caps: "20,000 NOID · 1 ETH · 2,500 USDC / USDT",
    finality: "1,140 s (~19 min Ethereum PoS finality)",
    ma: "30 min (1,800 s) before T_reveal",
    refunds: "Bob ~2 h 20 m (W_A = 7,200 s) · Alice ~6 h 45 m (d_offset = 738 blocks)",
    verify: "Direct on-chain Poseidon2b · EIP-1559 · Dual-RPC verified",
  }),
  base: Object.freeze({
    lp: "Provide Liquidity: Live (ETH · USDC)",
    contract: "0xa37960E5Fc51A90CA397c5221BFB7422EBC77733 (ETH) · 0x7a39A989e423a34Fe9f000dbad90A66Da6A7afE8 (ERC-20 V2)",
    caps: "20,000 NOID · 1 ETH · 2,500 USDC",
    finality: "1,440 s (~24 min L1-derived finality)",
    ma: "35 min (2,100 s) before T_reveal",
    refunds: "Bob ~2 h 25 m (W_A = 7,200 s) · Alice ~6 h 45 m (d_offset = 738 blocks)",
    verify: "Direct on-chain Poseidon2b · OP-Stack L1-data gas oracle · Dual-RPC",
  }),
  optimism: Object.freeze({
    lp: "Manual P2P Swaps (Automated LP planned)",
    contract: "0xa37960E5Fc51A90CA397c5221BFB7422EBC77733 (ETH) · 0x7a39A989e423a34Fe9f000dbad90A66Da6A7afE8 (ERC-20 V2)",
    caps: "20,000 NOID · 1 ETH · 2,500 USDC / USDT",
    finality: "1,440 s (~24 min L1-derived finality)",
    ma: "35 min (2,100 s) before T_reveal",
    refunds: "Bob ~2 h 25 m (W_A = 7,200 s) · Alice ~6 h 45 m (d_offset = 738 blocks)",
    verify: "Direct on-chain Poseidon2b · OP-Stack L1-data gas model · Dual-RPC",
  }),
  arbitrum: Object.freeze({
    lp: "Provide Liquidity: Live (ETH · USDC · USDT)",
    contract: "0xa37960E5Fc51A90CA397c5221BFB7422EBC77733 (ETH) · 0x7a39A989e423a34Fe9f000dbad90A66Da6A7afE8 (ERC-20 V2)",
    caps: "20,000 NOID · 1 ETH · 2,500 USDC / USDT",
    finality: "1,440 s (~24 min L1-derived finality)",
    ma: "35 min (2,100 s) before T_reveal",
    refunds: "Bob ~2 h 25 m (W_A = 7,200 s) · Alice ~6 h 45 m (d_offset = 738 blocks)",
    verify: "Direct on-chain Poseidon2b · Arbitrum L1-data gas oracle · Dual-RPC",
  }),
  polygon: Object.freeze({
    lp: "Manual P2P Swaps (Automated LP planned)",
    contract: "0xa37960E5Fc51A90CA397c5221BFB7422EBC77733 (POL) · 0x7a39A989e423a34Fe9f000dbad90A66Da6A7afE8 (ERC-20 V2)",
    caps: "20,000 NOID · 5,000 POL · 2,500 USDC / USDT",
    finality: "300 s budget + 64-confirmation floor",
    ma: "15 min (900 s) before T_reveal",
    refunds: "Bob ~1 h 06 m (W_A = 3,600 s) · Alice ~5 h 10 m (d_offset = 552 blocks)",
    verify: "Direct on-chain Poseidon2b · EIP-1559 · Dual-RPC verified",
  }),
  bsc: Object.freeze({
    lp: "Manual P2P Swaps (Automated LP planned)",
    contract: "0xa37960E5Fc51A90CA397c5221BFB7422EBC77733 (BNB) · 0x7a39A989e423a34Fe9f000dbad90A66Da6A7afE8 (18-dec ERC-20 V2)",
    caps: "20,000 NOID · 5 BNB · 2,500 Binance-Peg USDC / USDT",
    finality: "300 s PoSA budget + 30-confirmation floor",
    ma: "15 min (900 s) before T_reveal",
    refunds: "Bob ~1 h 06 m (W_A = 3,600 s) · Alice ~5 h 10 m (d_offset = 552 blocks)",
    verify: "Direct on-chain Poseidon2b · Legacy gas · Binance-Peg custody notice",
  }),
  solana: Object.freeze({
    lp: "Manual P2P Swaps + Autopilot",
    contract: "Immutable Solana Program 28uXQfRZ6XRRMDbet4XCPKvikuigLwxyz4uKLNucL1TW",
    caps: "500 NOID · 25 SOL · 2,500 USDC (SPL)",
    finality: "30 s Solana finalized commitment",
    ma: "5 min (300 s) before T_reveal",
    refunds: "Bob ~1 h 01 m (W_A = 3,600 s) · Alice ~4 h 34 m (RHS I1 = 442 blocks)",
    verify: "Direct on-chain Poseidon2b · Rent-exempt calculator + fail-closed sweep",
  }),
  bitcoin: Object.freeze({
    lp: "Manual P2P Swaps (Finality-Gated Deposit QR)",
    contract: "Native SegWit v0 P2WSH HTLC script (bc1q… rebuilt & verified locally)",
    caps: "500 NOID · 0.25 BTC (330 sat P2WSH dust floor)",
    finality: "3 confirmations (~30 min nominal; dual-Esplora verified)",
    ma: "T_b − 6 blocks (~60 min) strict reveal cutoff",
    refunds: "Bob CLTV T_b = +24 blocks (~4 h) · Alice d_offset = 2,150 blocks (~18 h)",
    verify: "OP_SHA256 + local equivalence proof π · BIP-125 RBF · BTC QR held until NOID final",
  }),
});

function initYellowpaperExplorer() {
  const root = document.getElementById("yp-timelock-explorer");
  if (!root) return;
  const buttons = Array.from(root.querySelectorAll("[data-yp-chain]"));
  const fields = {
    lp: document.getElementById("yp-exp-lp-badge"),
    contract: document.getElementById("yp-exp-contract"),
    caps: document.getElementById("yp-exp-caps"),
    finality: document.getElementById("yp-exp-finality"),
    ma: document.getElementById("yp-exp-ma"),
    refunds: document.getElementById("yp-exp-refunds"),
    verify: document.getElementById("yp-exp-verify"),
  };

  const select = (key) => {
    if (!Object.hasOwn(YP_CHAIN_SPECS, key)) return;
    const spec = YP_CHAIN_SPECS[key];
    for (const btn of buttons) {
      const active = btn.getAttribute("data-yp-chain") === key;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    }
    if (fields.lp) fields.lp.textContent = spec.lp;
    if (fields.contract) fields.contract.textContent = spec.contract;
    if (fields.caps) fields.caps.textContent = spec.caps;
    if (fields.finality) fields.finality.textContent = spec.finality;
    if (fields.ma) fields.ma.textContent = spec.ma;
    if (fields.refunds) fields.refunds.textContent = spec.refunds;
    if (fields.verify) fields.verify.textContent = spec.verify;
  };

  for (const btn of buttons) {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-yp-chain");
      if (key) select(key);
    });
  }
}

function initSite() {
  syncReleaseConstants();
  initMobileNav();
  initHeroStage();
  initTimeline();
  initDownloadTabs();
  initYellowpaperExplorer();
  initCopyButtons();
  initScrollReveal();
  initNavSpy();
}

if (!FRAMED) {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSite);
  } else {
    initSite();
  }
}
