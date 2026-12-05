/* No1d Swap offer card viewer: page wiring (offer.html)
 *
 * Security notes:
 *  - Read-only and offline. No network call of any kind, no wallet probe, no key or secret input, no cookies, no storage.
 *  - The card comes from the address fragment (read from window.location.hash, never sent anywhere) or from the paste box.
 *    It is untrusted text: it is parsed by offer-core.js (strict, fail closed) and every value is shown only through
 *    textContent on explicit DOM nodes (see el()). There is no HTML-string sink anywhere in this file.
 *  - The only actions are two copy buttons (the canonical card text and the canonical link, both rebuilt by offer-core.js from the
 *    parsed terms, never taken from the DOM or the raw input) and a plain link home. Nothing signs, locks, takes or connects.
 */

import { OFFER_URL_PREFIX, formatOfferCard, parseOfferCard, remainingState } from "./offer-core.js";

const SOURCE_LABEL = Object.freeze({
  card: "Read from a pasted card.",
  url: "Read from an offer link.",
  fragment: "Read from the part of a link after the #.",
  payload: "Read from bare offer data.",
});

// ---------------------------------------------------------------------------
// The viewer. Everything it touches comes in through `env`, so a test can drive it without a browser.
//   env.doc            document-like: getElementById, createElement
//   env.getHash()      the current address fragment, with its leading "#" (or "")
//   env.clearHash()    drop the fragment from the address bar without navigating
//   env.onHashChange(fn)
//   env.writeClipboard(text) -> Promise
//   env.nowS()         unix seconds
//   env.setInterval / env.clearInterval / env.setTimeout
// ---------------------------------------------------------------------------

export function mountOfferViewer(env) {
  const doc = env.doc;

  function el(tag, options = {}, children = []) {
    const node = doc.createElement(tag);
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
    const node = doc.getElementById(id);
    if (!node) throw new Error(`offer.html is missing #${id}`);
    return node;
  }

  const result = byId("offer-result");
  const emptyNote = byId("offer-empty");
  const pasteBox = byId("paste-card");
  const pasteError = byId("paste-error");
  const reviewButton = byId("review-button");
  const clearButton = byId("clear-button");

  const state = { timer: null, view: null };

  function stopTimer() {
    if (state.timer !== null) env.clearInterval(state.timer);
    state.timer = null;
  }

  function showResult(children) {
    stopTimer();
    state.view = null;
    clear(result);
    for (const child of children) result.appendChild(child);
    emptyNote.hidden = children.length > 0;
  }

  function setPasteError(message) {
    if (message) {
      pasteError.textContent = message;
      pasteError.hidden = false;
      pasteBox.setAttribute("aria-invalid", "true");
    } else {
      pasteError.textContent = "";
      pasteError.hidden = true;
      pasteBox.removeAttribute("aria-invalid");
    }
  }

  // ----------------------------------------------------------------------- views
  function errorView(r) {
    const expired = r.code === "expired";
    return el("div", { className: "offer-error", attrs: { role: "alert" } }, [
      el("span", { className: "offer-error-title", text: expired ? "Offer expired" : "This card cannot be shown" }),
      el("p", { text: r.reason }),
      el("p", { className: "offer-notice", text: expired ? "Ask for a fresh card, or look at the live board in the No1d Swap app." : "Nothing was started, signed, locked or sent." }),
    ]);
  }

  function copyButton(label, getText, textBox) {
    const button = el("button", { className: "btn btn-primary", text: label, attrs: { type: "button" } });
    button.addEventListener("click", async () => {
      if (button.disabled) return;
      let outcome;
      try {
        await env.writeClipboard(getText());
        outcome = "Copied";
      } catch {
        outcome = "Copy failed: select the text below and copy it yourself";
        try {
          textBox.focus();
          textBox.select();
        } catch {
          /* nothing to select */
        }
      }
      button.textContent = outcome;
      env.setTimeout(() => {
        button.textContent = label;
      }, 2200);
    });
    return button;
  }

  /** The card of a successful read. `built` is the card re-written from the parsed terms: the only text and link a button can copy. */
  function cardView(r, built) {
    const review = r.review;
    const netLine = review.lines.find((line) => line.k === "Network");

    const netBanner = el("div", { className: "offer-net offer-net-mainnet", attrs: { role: "note" } }, [
      el("span", { className: "offer-net-title", text: "Mainnet — real funds" }),
      el("span", { text: "Real funds are at stake on this network." }),
    ]);

    const time = el("span", { className: "offer-time", attrs: { "aria-live": "off" } });
    const head = el("div", { className: "offer-card-head" }, [el("span", { className: "offer-eyebrow", text: review.title }), time]);
    const summary = el("h2", { className: "offer-summary", text: review.summary });

    const kv = el("dl", { className: "offer-kv" });
    for (const line of review.lines) {
      kv.appendChild(el("div", { className: "offer-kv-row" }, [el("dt", { text: line.k }), el("dd", { text: line.v })]));
    }

    const warnings = el("ul", { className: "offer-warnings" });
    for (const w of review.warnings) warnings.appendChild(el("li", { text: w }));

    const expiredNote = el("div", { className: "offer-expired-note", attrs: { role: "alert" } }, [
      el("strong", { text: "This offer has expired. " }),
      el("span", { text: "It can no longer be taken. Ask for a fresh card." }),
    ]);
    expiredNote.hidden = true;

    const textBox = el("textarea", { className: "form-textarea mono", attrs: { id: "offer-card-text", rows: Math.min(14, built.text.split("\n").length + 1), readonly: "readonly", "aria-label": "Canonical offer card text", spellcheck: "false" } });
    textBox.value = built.text;
    const textField = el("div", { className: "offer-text-box" }, [el("label", { className: "form-label", text: "Card text for the app", attrs: { for: "offer-card-text" } }), textBox]);

    const copyCard = copyButton("Copy offer card for app", () => built.text, textBox);
    const copyLink = copyButton("Copy link", () => built.url, textBox);
    copyLink.className = "btn btn-secondary";
    const actions = el("div", { className: "offer-actions" }, [copyCard, copyLink]);

    const card = el("article", { className: "offer-card", attrs: { "aria-label": netLine ? `Offer card on ${netLine.v}` : "Offer card" } }, [
      head,
      summary,
      kv,
      expiredNote,
      warnings,
      textField,
      actions,
      el("p", { className: "offer-notice", text: review.notice }),
      el("p", { className: "offer-source", text: SOURCE_LABEL[r.source] || "" }),
    ]);

    const expiration = r.offer.expiration;
    function update() {
      const left = remainingState(expiration, env.nowS());
      time.textContent = left.state === "expired" ? "Expired" : `Expires in ${left.text.replace(" left", "")}`;
      time.className = `offer-time offer-time-${left.state}`;
      if (left.state === "expired") {
        card.classList.add("is-expired");
        expiredNote.hidden = false;
        copyCard.disabled = true;
        copyLink.disabled = true;
        stopTimer();
      }
    }
    update();
    return { nodes: [netBanner, card], update, expiration };
  }

  // ----------------------------------------------------------------------- reading
  /** One read of `text`, with the clock of this moment. Returns the parse result, plus the re-written card on success. */
  function read(text) {
    const now = env.nowS();
    const r = parseOfferCard(text, { now });
    if (!r.ok) return { r };
    // This site shows mainnet offers only. The shared reader still understands test-network cards (it is a
    // copy of the desktop program's), so they are turned away here, with one fixed sentence.
    if (r.review.testnet || r.offer.chain === "btc") {
      return { r: Object.freeze({ ok: false, code: "not-listed", reason: "This website shows mainnet offers only. A test-network or Bitcoin card cannot be shown here." }) };
    }
    // Rebuild the card from the parsed terms, and refuse to go on if the two writers ever disagree.
    const built = formatOfferCard(r.offer, { now });
    if (!built.ok || built.url !== r.url || built.payload !== r.payload || !built.url.startsWith(OFFER_URL_PREFIX)) {
      return { r: Object.freeze({ ok: false, code: "internal-error", reason: "The offer card could not be read." }) };
    }
    return { r, built };
  }

  function showCard(text, where) {
    const { r, built } = read(text);
    if (!r.ok) {
      if (where === "paste") {
        showResult([]);
        setPasteError(r.reason);
      } else {
        setPasteError("");
        showResult([errorView(r)]);
      }
      return false;
    }
    setPasteError("");
    const view = cardView(r, built);
    showResult(view.nodes);
    state.view = view;
    // Live remaining time: recomputed from the local clock every second; no network.
    state.timer = env.setInterval(view.update, 1000);
    return true;
  }

  // ----------------------------------------------------------------------- wiring
  function isPageAnchor(hash) {
    // A link of this page to one of its own sections (the nav and skip links) is not a card.
    const id = hash.slice(1);
    return id.length > 0 && doc.getElementById(id) !== null;
  }

  function readHash() {
    const hash = env.getHash();
    if (hash === "" || hash === "#") {
      showResult([]);
      setPasteError("");
      return;
    }
    if (isPageAnchor(hash)) return;
    showCard(hash, "hash");
  }

  reviewButton.addEventListener("click", () => {
    const text = pasteBox.value;
    if (showCard(text, "paste") && result.scrollIntoView) result.scrollIntoView({ block: "start" });
  });

  clearButton.addEventListener("click", () => {
    pasteBox.value = "";
    setPasteError("");
    showResult([]);
    if (env.getHash() !== "") env.clearHash();
  });

  env.onHashChange(readHash);
  readHash();

  return Object.freeze({ readHash, stop: stopTimer });
}

// ---------------------------------------------------------------------------
// Browser start-up (not run under node: there is no `document` there)
// ---------------------------------------------------------------------------

function isFramed() {
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
}

function browserEnv() {
  return {
    doc: document,
    getHash: () => window.location.hash,
    clearHash: () => window.history.replaceState(null, "", window.location.pathname + window.location.search),
    onHashChange: (fn) => window.addEventListener("hashchange", fn),
    writeClipboard: (text) => navigator.clipboard.writeText(text),
    nowS: () => Math.floor(Date.now() / 1000),
    setInterval: (fn, ms) => window.setInterval(fn, ms),
    clearInterval: (id) => window.clearInterval(id),
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  };
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  /* Frame guard (same behaviour as js/site.js): the CSS keeps the body hidden until this runs. */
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
    mountOfferViewer(browserEnv());
  }
}
