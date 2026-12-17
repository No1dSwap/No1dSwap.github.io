# No1d Swap — Public Website & Static Bulletin Board

A standalone, zero-dependency static website for **No1d Swap** (`00Para/noid-swap`): a short set of plain pages that explain the program across **8 live mainnets** (Ethereum, Base, Optimism, Arbitrum One, Polygon PoS, BNB Smart Chain, Solana, and Bitcoin), an offers board that lists mainnet offers only, a browser-side `no1dinv1:` invitation code inspector, a rate calculator, an offer-card viewer and a read-only Ethereum explorer.

> Release note: version `0.8.1` is published (`https://github.com/00Para/noid-swap/releases/tag/v0.8.1`). Both installers (`No1d-Swap-0.8.1-mac-arm64.dmg` for macOS Apple Silicon and `No1d-Swap-0.8.1-win-x64.exe` for Windows x64) are built by GitHub Actions with GitHub build provenance attestations verifiable via `gh attestation verify`, alongside the offline-signed `release.json` and `release.json.sig` on the `v0.8.1` release page. Confirm exact installer filenames, SHA-256 digests, and signature before installing.

## Key `v0.8.1` desktop app capabilities

- **Provide Liquidity (new — Ethereum, Base & Arbitrum One):** the desktop program can answer takers itself, selling `NOID` for `ETH`, `USDC`, or `USDT` on Ethereum mainnet and Arbitrum One (and `ETH` / `USDC` on Base) from a selectable single-period liquidity vault (`1d`, `3d`, or `7d`) you fund, after you confirm the settings and their fingerprint. The vault pays at most its period budget and per-swap cap; retired vaults are tracked in-app, and what is left can be swept only to your cold address from the vault's recovery height. Includes 1-click in-app v2 taking, live OP-Stack & Arbitrum L1-data gas oracles, and separate maker keys; against malware running as your own user the only hard caps are the vault budget and what you deposit to its hot wallets. Sleep, a locked screen or battery power withdraw offers (running swaps continue), takes that would leave too little time before the deadlines are declined, and with remote Parano1d nodes it sells NOID only, one swap at a time, within the remote caps. Buying NOID, Optimism, Polygon PoS, BNB Smart Chain, Solana, and Bitcoin automated makers are not part of it yet.
- **1-click dual-HTTPS Parano1d remote mode:** opt-in 1-click preset (`rpc1` + `rpc2`) across all 8 mainnets with cross-checked block tips, pinned checkpoint verification, fail-closed remote caps, and zero private keys sent over the wire (local node remains default for size).
- **Shareable Offer Cards:** read-only `offer.html#` cards across all 8 mainnets (including Solana and Bitcoin) with fail-closed parser hardening.
- **Self-hosted Ethereum Maker Engine & Autopilot:** open-source `mm_vault` + `MakerExecutor` software (Linux Docker/systemd ready) for operators running non-custodial ETH/NOID liquidity.
- **8 live mainnets:** Ethereum (`ETH`, `USDT`, `USDC`), Base (`ETH`, `USDC` — no USDT), Optimism (`ETH`, `USDT`, `USDC`), Arbitrum One (`ETH`, `USDT`, `USDC`), Polygon PoS (`POL`, `USDT`, `USDC`), BNB Smart Chain (`BNB`, Binance-Peg `USDT` & `USDC`), Solana Mainnet-Beta (`SOL`, `USDC`), and Bitcoin Mainnet (native `BTC` via P2WSH SegWit v0 HTLC scripts).
- **Workspace & finality UX:** unified swap list across chains, inline deposit QR codes, live finality progress bars, encrypted `.no1dbackup`, and one-click encrypted Nostr handshakes (`kind 32872`) with verified 4×4 check-line codes.

## Trust boundary

> The website is just a bulletin board—it never touches keys, never signs anything, and can vanish mid-swap without affecting your funds. The desktop program handles the swap.

- **What this site is:** plain HTML, CSS, SVG, and vanilla ES modules served statically. It explains how No1d Swap works, publishes the Ed25519 release verification commands, displays an optional same-origin reference price snapshot (`./data/market.json`) with a local rate calculator, lists mainnet offers, and inspects `no1dinv1:` invitation codes entirely inside your browser.
- **What this site is not:** not a wallet, not a bridge, not an exchange, not a signer, and not a live market. There are zero external scripts, zero CDNs, zero third-party fonts, zero trackers, zero cookies, zero wallet connections, and zero third-party network calls from `index.html` (its only browser fetches are same-origin `./data/market.json`, `./data/offers.json`, and self-hosted fonts in `./assets/fonts/`; the separate read-only `explorer.html` contacts a public Ethereum RPC only when a button is pressed, see below).
- **Informational only — never deposit from a website:** every address and amount shown on this site is strictly informational. The desktop program reads every swap term from the invitation code and both chains itself before you approve anything.
- **Code is the single source of truth:** every bulletin-board card and handoff modal renders amounts, network, implied rate, contract, and Bob's addresses strictly by decoding `no1dinv1:` via `decodeInvite()` and enforcing the pinned HTLC contract. Untrusted listing metadata is ignored, unpinned contracts are refused,; the site ships no built-in sample offers.
- **No test networks, no builder:** the site lists and inspects mainnet offers only. Sepolia, Solana devnet, Bitcoin signet and local rehearsal codes are refused everywhere (board, crawler, Inspector, offer viewer, explorer, calculator), and the site cannot create an offer: Bob must generate his invitation inside the No1d Swap desktop program using a fresh swap key.
- **`no1d-invite:` links do nothing on desktop (`v0.8.1`):** the desktop program registers no `no1d-invite:` OS link handler, and its paste box takes only the bare `no1dinv1:` code (or the invitation text), so the website copies only the bare code and shows no launch button: copy the code and paste it into the New Swap form, or accept offers directly inside the desktop app via the encrypted Nostr handshake (`kind 32872`) with out-of-band 4×4 check-line verification. If a later version adds an OS handler, a `no1d-invite://invite?code=no1dinv1:...` link may only pre-fill Alice's New Swap form, identical to pasting the code; it must never approve a swap, send a deposit, start a step, or skip the out-of-band 4×4 check-line match. Clicking "Open in Desktop" opens the warning dialog, which rebuilds the code strictly from the decoded canonical code.

## Listing warnings, honest caveats & copied offers

> A listing is not a check. The program checks the terms; the miner limit still applies to whoever sells the other coin (ETH, USDT, USDC, POL, BNB, SOL or BTC).

- **No independent outside audit yet:** every review so far has been internal to the project—there is no external third-party audit of the contracts (`HTLCPoseidonV2`, `HTLCPoseidonERC20`, `HTLCPoseidonERC20V2`, the Solana swap program, or the Bitcoin P2WSH SegWit v0 HTLC script), the desktop app, or the strength of Poseidon2b for this purpose. Keep amounts small.
- **Parano1d miner concentration:** one producer has made about **82 %** of recent Parano1d blocks (measured `2026-11-27 UTC`; 45 %–63 % per day over the earlier 20-day measurement window; 52.7 % on `2026-11-08 UTC`). Above half of the hashrate, a stranger acting as Alice can cheat Bob (the seller of ETH, USDT, USDC, POL, BNB, SOL, or BTC on any of the 8 mainnets). Since 0.2.0 the program warns Bob before he locks on mainnet (above **35 %**, loudly above **50 %**, "unknown" when it cannot read the share) and does not refuse; above half of the blocks, a miner who is Alice can take what Bob locked. Swap only with someone you have a reason to trust.
- **Stablecoin issuer & Binance-Peg risks:** the swap contracts themselves are immutable, admin-free, and 0 % fee, but **Tether (USDT)** and **Circle (USDC)** retain centralized freeze, blacklist, pause, and proxy-upgrade controls on their token contracts. On **BNB Smart Chain (`56`)**, `USDT` and `USDC` (18 decimals) are **Binance-Peg** tokens issued and backed by Binance—not native Tether or Circle mints—adding **Binance custodial, bridge, freeze, pause, and depeg risk** on top of underlying stablecoin risk.
- **Fake and copied offers:** anyone can post a listing; a listing's age, note, and displayed size are untrusted text. Notes are stripped of Unicode bidirectional/control/zero-width characters and length-capped before display. Duplicate detection checks both the canonical `no1dinv1:` payload and Bob's decoded addresses. Public listings fed from Nostr relays display each poster's public key and flag duplicate `no1dinv1:` payloads so copies of someone else's offer can be told apart.

## Preview locally

Because the site uses native ES modules (`<script type="module">`), serve it over local HTTP rather than opening `index.html` via `file://`:

```sh
python3 -m http.server 8080
```

or with Node:

```sh
npx serve .
```

Then open `http://localhost:8080` (or the port printed by `serve`). No build step and no `npm install` are required.

## Required HTTP security headers (before public hosting)

`index.html` includes a strict `<meta http-equiv="Content-Security-Policy">` tag (`connect-src 'self'` is strictly for same-origin `./data/market.json` and `./data/offers.json`; zero external hosts are permitted), but directives such as `frame-ancestors` and `require-trusted-types-for` are only enforced when sent as HTTP response headers. Configure your static host or reverse proxy to serve these headers on every response before hosting publicly:

```http
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; connect-src 'self'; frame-ancestors 'none'; require-trusted-types-for 'script'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
```

## Build, deploy and the producer-share cross-check

- **Deploy:** `.github/workflows/pages.yml` builds a `_site` folder on GitHub Pages through Actions on a schedule (GitHub runs scheduled jobs roughly hourly in practice) and on manual dispatch. It copies only the site pages (`index.html`, `how-it-works.html`, `post-an-offer.html`, `rates.html`, `limits.html`, `download.html`, `explorer.html`, `offer.html`), `assets/`, `js/`, `styles/` and a `.nojekyll` file, so `scripts/`, `test/`, this README, `.github/` and the repository's sample `data/market.json` and `data/offers.json` are never published. No data is committed. Every action is pinned by full commit SHA. GitHub disables a scheduled workflow after 60 days without repository activity.
- **Market file:** each run first downloads the live site's current `data/market.json` as the last good file, then runs `node scripts/update-market.mjs --out _site/data/market.json --soft-fail --no-rate-limit`. The script exits 0 even when sources fail and keeps the previous file; with no previous file and every source failing, no file is written and the page shows "Prices unavailable".
- **Offers file:** after the market step, each run fetches the live site's current `data/offers.json` (10 s, 1 MB cap) as the last good file, then runs `node scripts/update-offers.mjs --out _site/data/offers.json --force` under a 90 s timeout with soft-fail (`continue-on-error: true` and `|| echo ...`). If all relays fail or the step times out, the previous `offers.json` stays intact, any stray `.offers.json.*.tmp` file is removed, and the market update and deploy still proceed; with no previous file, the board shows that no offers are listed.
- **Two sources for the top-producer share:** NoidExplorer `/api/premium/miners?range=4h` gives the 4-hour window (`from`, `to`, `blocks`, top addresses). Noidium `https://api.noidium.com/v1/blocks?limit=500` (up to 3 pages, older ones with `&before=<lowest height>`) is read over the same window: canonical blocks only, one per height, counted per miner. Entries are validated strictly; more than 5 % invalid fails the source.
- **Rule:** `top_producer_share_pct` is the explorer's share only if both windows hold at least 300 blocks, the top address is the same in both, and the two top shares differ by at most 3 percentage points. Otherwise, or if either source fails, it is `null` and prices are still written. `window_blocks` is the explorer's block count and `measured_at` its window end.
- **Static warning:** next to the live share the page always shows a dated line ("Measured on 2026-11-27: one producer mined about 82 % of recent Parano1d blocks.").
- **Frame guard & residual GitHub Pages clickjacking limit:** GitHub Pages cannot send `Content-Security-Policy: frame-ancestors 'none'`, so `js/site.js` replaces the page with a link to open it directly when it runs inside another page; the body stays hidden by CSS until that check has passed (`styles/noscript.css` shows it when scripting is off). **Known residual limit on GitHub Pages:** an attacker page embedding this site inside an `<iframe sandbox>` without `allow-scripts` disables JavaScript, causing `<noscript>` to load `styles/noscript.css` and render the static HTML inside the frame. Because scripting is off in that sandbox, all interactive widgets (bulletin board, copy buttons, inspector, calculator) remain inactive, and the site holds zero keys or sessions; self-hosting behind a proxy that sends the HTTP `frame-ancestors 'none'` header above closes this limitation completely.

## Same-origin market snapshot (`./data/market.json`) & host cron

> Reference only — No1d Swap does not set a price; agree on terms with your counterparty.

To keep visitors' browsers from ever contacting third-party price APIs, the **Assets & local rate calculator** strip reads only a same-origin static JSON file (`./data/market.json`) on `'self'`.

- **Default shipped data:** the repository ships clearly labelled `"Sample data"` in `data/market.json`. No host cron is configured by default.
- **Host updater & governance (`scripts/update-market.mjs`):** an optional, offline-tested, zero-dependency Node.js updater (`scripts/update-market.mjs`) is included for hosts that choose to publish live snapshots out-of-band so visitors' browsers still talk only to `'self'`. It writes only `data/market.json` atomically, rate-limits external requests to **at most once every 10 minutes** (ignoring malformed or `> 5 min` future timestamps), enforces 10 s timeouts, 1 MB response caps, and `redirect: "error"`, cross-checks two ETH/USD sources within 2%, allows only fixed NOID venue names, and leaves `parano1d.top_producer_share_pct` as `null` unless two public indexers agree (see "Build, deploy and the producer-share cross-check" above). It also fetches best-effort SafeTrade top-50 order-book depth (`safetrade_book`), observed Parano1d archive reorg metrics (`parano1d.reorgs`), and a downsampled `<= 48`-point 7-day NOID/USD history (`noid_history_7d`) from Noidium, failing each independently to `null` so enrichments never block core quotes. Optional `NOIDIUM_API_KEY` or `NOIDIUM_PARTNER_ID` environment variables attach `Authorization: Bearer …` or `X-Noidium-Partner` strictly on `https://api.noidium.com` requests only (never sent to CoinGecko, Kraken, NoidExplorer, or ETH RPC). **Running this host job requires explicit operator consent and owner sign-off — it is never run from the browser.**
- **Desktop reference rate (since 0.2.0):** the desktop program performs an optional, read-only fetch of `./data/market.json` (`https://no1dswap.github.io/data/market.json`) for mainnet display only. The desktop validator checks every field strictly, fails closed to `"Reference rate unavailable."` on any anomaly, and never feeds the reference rate into swap terms, invitation codes, or automated swap decisions.
- **Display only (hard line):** prices and offer-vs-reference diffs (`"6% below reference"`, `"4% above reference"`, `"at reference"`) are computed strictly from decoded `no1dinv1:` fields, are shown **only on mainnet offers** when the snapshot is fresh and unmuted, and are **display only**. They never enter invitation codes, `no1d-invite:` links, the Inspector output, or any copied text, and listings are never ranked or sorted by deal quality.
- **Schema & fail-closed validation (max 1 MB = 1,048,576 bytes; unknown keys ignored; all non-null prices finite and `> 0`; `noid_volume_24h_usd >= 0`):**

```json
{
  "v": 1,
  "sample": true,
  "generated_at": "2026-11-26T13:30:00Z",
  "sources": {
    "eth_usd": "Sample data",
    "noid_usd": "Sample data"
  },
  "eth_usd": 3200,
  "noid_usd": 0.64,
  "noid_usd_venue": "Sample venue (not live)",
  "noid_volume_24h_usd": 12500,
  "noid_price_ts": "2026-11-26T13:30:00Z",
  "noid_price_stale": false,
  "parano1d": {
    "top_producer_share_pct": 75.0,
    "window_blocks": 144,
    "measured_at": "2026-11-26T13:30:00Z"
  },
  "eth_gas_gwei": 0.8
}
```

- **Age, venue, and thin-volume thresholds** (timestamps more than 5 min ahead of `now` or calendar rollovers fail the snapshot closed to `"Prices unavailable"`):
  - `<= 30 min`: normal reference display.
  - `> 30 min` to `6 h`: greyed out and labelled `"stale"` (offer-vs-reference diffs omitted).
  - `> 6 h`: prices, producer share, and offer-vs-reference diffs are hidden (`"Prices unavailable"` / `"Unconfirmed"`).
  - **NOID venue & volume guard:** whenever a NOID price is shown, the card displays its venue (`noid_usd_venue`), 24 h volume (`noid_volume_24h_usd`), exchange timestamp (`noid_price_ts`), and `"One small exchange; the price can move fast"`. If `noid_volume_24h_usd < 10000`, `noid_price_stale` is `true`, or `noid_price_ts` is over 30 min old, the NOID price is greyed out with an explicit warning tag, offer-vs-reference diffs are skipped, the calculator does not pre-fill NOID USD (and NOID price is hidden if `noid_price_ts` is over 6 h old).
- **Nullable fields & cross-check failure:**
  - `noid_usd: null`: no NOID USD price is rendered or invented, and implied NOID/ETH rates and offer-vs-reference diffs are omitted.
  - `eth_usd: null` (e.g. if CoinGecko and Kraken disagree by `> 2%`): ETH card shows `"ETH price unavailable"` and implied rates / offer diffs are omitted.
  - `parano1d.top_producer_share_pct: null` (e.g. one of the two indexers failed or disagreed, or `measured_at` is missing or expired): strip displays a neutral `"Unconfirmed"` warning while keeping the reminder that the program only warns about the mining share.
- **Strict failure:** if the fetch fails, exceeds 1 MB, is invalid JSON, or fails any required field check, the strip fails closed to `"Prices unavailable"` and never falls back to another host.

## Same-origin live Nostr offers (`./data/offers.json`) & host crawler

To discover public P2P offers over Nostr relays without ever letting visitors' browsers connect to third-party WebSocket hosts, the bulletin board reads only a same-origin static JSON file (`./data/offers.json`) on `'self'`.

- **Default shipped data:** `data/offers.json` ships clearly labelled `"sample": true` with `"offers": []` (empty live-ready default — zero fake mainnet offers, zero 404s during local preview). As with `data/market.json`, `.github/workflows/pages.yml` excludes the repository's sample `data/offers.json` and refreshes `_site/data/offers.json` on every 10-minute run with soft-fail handling.
- **Host updater (`scripts/update-offers.mjs` + `scripts/nostr-crypto.mjs`):** zero-dependency Node.js ESM crawler designed for an out-of-band 10-minute cron/Actions job (never run in the browser). Rate-limited to **at most once every 10 minutes** based on existing `offers.json`'s `generated_at` (ignoring malformed or `> 5 min` future timestamps; `--force` only for tests or explicit CLI runs). Queries configured `wss://` relays with 10 s timeout, 1 MB cumulative byte cap (text and binary frames), 256 KB frame cap, 500-event cap, and clean socket teardown.
- **Default relays (checked `2026-11-26 UTC`):** `wss://nos.lol`, `wss://relay.primal.net`, `wss://relay.snort.social` (all returned `EOSE` on `2026-11-26T21:36Z`; `wss://relay.damus.io` and `wss://relay.nostr.band` were dropped after failing/timing out; `wss://nostr.bitcoiner.social` also responded `EOSE` and can be added via `--relays` / `NOSTR_RELAYS`).
- **Hostile event verification & browser defense-in-depth (`js/offers-data.js`):** verifies NIP-01 canonical SHA-256 `id`, BIP-340 Schnorr signature (pure `BigInt` secp256k1 + `node:crypto` SHA-256), NIP-13 committed proof-of-work (`--min-pow`, default 16 bits), NIP-40 expiration, `<= 5 min` future skew, addressable `(pubkey, d)` replacement (`open` / `taken` / `closed`), NIP-09 `kind: 5` owner deletions, `kind: 32872` signed maker heartbeats, and `decodeInvite()` + pinned HTLC contract + caps. The browser re-validates every entry independently (including `event_id` leading zero bits, liveness buckets, copied/duplicate payloads across pubkeys, and repeated Bob addresses). See `OFFERS_CHANGES.md` for full schema and workflow documentation.

## `no1dinv1:` codec parity with No1d Swap

`js/invite-codec.js` is a pure synchronous ES module (runs identically in modern browsers and Node.js) implementing byte-for-byte parity with the desktop program's `ui/app/lib/invitation.js`:

- **Wire format:** `no1dinv1:<unpadded-base64url(utf8(compactJson) || sha256(utf8(compactJson))[0..4])>`
- **Strict 9-key public schema:** `kind` (`"no1d-swap-invitation"`), `v` (`1`), `network` (`"mainnet"`; the codec still decodes `"sepolia"` for parity with the desktop program, but the site never lists it), `contract`, `contract_version`, `noid_micronoid`, `eth_wei`, `bob_noid`, `bob_eth`. Rejects UTF-8 BOMs, duplicate keys, missing keys, unknown/secret keys, non-canonical base64url, damaged checksums, and oversized payloads (JSON ≤ 4,096 bytes; compact code ≤ 6,144 bytes).
- **Canonical code & pinned contract enforcement (8 live mainnets):** decoding produces a canonical re-encoded `canonicalCode` (invariant across JSON whitespace or key reordering) and checks `contractPinned`. Listings and Inspector actions refuse any code whose HTLC contract does not match the pinned address and exact runtime `keccak256` code hash for its chain:
  - **Ethereum Mainnet (`1`):** up to `20,000 NOID` and `1 ETH` (native ETH `HTLCPoseidonV2`, pinned `0x4e364cC86EdBF307CC6F336F3a72e1a24d284D70`, deployed `2026-11-20 UTC`, block `26,459,748`, runtime hash `0xf510d2a368c730339fa7cf5e023bcf2429d5732793f043e03025780bb7043ff3`, `15,300 B`, Sourcify exact match) or up to `2,500 USDT` / `2,500 USDC` (ERC-20 `HTLCPoseidonERC20`, pinned `0x921f6A054D99cAf681D74Ca1508476B914F98507`, deployed `2026-12-01 UTC`, block `26,537,894`, runtime hash `0xb9237752a1eaca85e0d07a24d9861a63522b74aceb0211268123de1f840dd624`, Sourcify exact match; allowlisted USDT `0xdAC17F958D2ee523a2206206994597C13D831ec7` and USDC `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`), contract version `1` only.
  - **Base (`8453`), Optimism (`10`), Arbitrum One (`42161`), Polygon PoS (`137`), BNB Smart Chain (`56`):** all five chains share the same pinned addresses and immutable runtime code hashes—`HTLCPoseidonV2` at `0xa37960E5Fc51A90CA397c5221BFB7422EBC77733` (runtime hash `0xf510d2a368c730339fa7cf5e023bcf2429d5732793f043e03025780bb7043ff3`, `15,300 B`) and `HTLCPoseidonERC20V2` at `0x7a39A989e423a34Fe9f000dbad90A66Da6A7afE8` (runtime hash `0x3d9a5ca21933ca24ec323a6b46f5b6c5c061aa29d5addd3f518ae53326a36fb3`, `18,053 B`):
    - **Base (`8453`):** `ETH` (up to `1 ETH`), `USDC` (up to `2,500 USDC`; no USDT) — blocks `67,020,922` / `67,020,949`.
    - **Optimism (`10`):** `ETH` (up to `1 ETH`), `USDT` / `USDC` (up to `2,500`) — blocks `160,497,899` / `160,497,902`.
    - **Arbitrum One (`42161`):** `ETH` (up to `1 ETH`), `USDT` / `USDC` (up to `2,500`) — blocks `530,908,474` / `530,908,488`.
    - **Polygon PoS (`137`):** `POL` (up to `5,000 POL`), `USDT` / `USDC` (up to `2,500`) — blocks `98,592,739` / `98,592,766`.
    - **BNB Smart Chain (`56`):** `BNB` (up to `5 BNB`), Binance-Peg `USDT` (18 dec) / Binance-Peg `USDC` (18 dec) (up to `2,500`) — blocks `137,839,690` / `137,839,699`.
  - **Solana Mainnet-Beta:** up to `500 NOID` and `25 SOL` or `2,500 USDC` per swap, always against the one immutable pinned program `28uXQfRZ6XRRMDbet4XCPKvikuigLwxyz4uKLNucL1TW` (`upgradeAuthority: null`, deploy slot `476,778,380`, ELF SHA-256 `3d3b27cf4aa444ff6ee8fd72acc945c64db22e716c18372ad2044f7867f37274`). Solana offers are copy-only on the website: the page never builds a launch link for them.
  - **Bitcoin Mainnet:** up to `500 NOID` and `0.25 BTC` (`10,000`–`25,000,000` sats) per swap via native P2WSH SegWit v0 HTLC scripts (`bc1q…`, pinned genesis hash `000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f`, `v: 4` invitation codec). Bitcoin offers are copy-only on the website: the page never builds a launch link for them.
- **URI format:** `no1d-invite://invite?code=<encoded>` enforces the same size ceiling, pinned contract, and `no1dinv1:` rules, rejecting extra query parameters, credentials, ports, fragments, and unknown schemes.
- **Public notes:** optional notes are sanitized local display metadata only and are never encoded into `no1dinv1:`.

## Ethereum swap explorer (`explorer.html`)

A read-only page that looks up a swap lock on the pinned Ethereum contracts straight from a public RPC. It is separate from `index.html`, which keeps `connect-src 'self'`.

- **Lock lookup:** paste a 32-byte lock ID (`0x` plus 64 hex characters). The page calls `getLock(bytes32)` on both `HTLCPoseidonV2` (ETH) and `HTLCPoseidonERC20` (USDT / USDC) and shows status (`Locked`, `Claimed`, `Refunded`, `Not found`), sender, receiver, asset and exact amount (ETH 18 decimals, USDT / USDC 6 decimals, BigInt only), hashlock `A`, and the timelock `T_reveal` with a live refund countdown. "Not found" appears only when the contract reverts with `LockNotFound()`; any other RPC fault is shown as an error.
- **Contract verification:** a button reads the live runtime code of each pinned contract (`eth_getCode`) and compares its `keccak256` with the pinned hash. Match, mismatch, no code and RPC failure stay distinct states. Sourcify links use `repo.sourcify.dev/<chainId>/<address>`; `exact_match` is claimed for mainnet only.
- **Network and RPC:** Ethereum Mainnet and an optional RPC URL. Empty means the public defaults, tried in order; a typed URL is used alone with no fallback. Only `https://` is accepted (plain `http://` for localhost). Every endpoint is checked with `eth_chainId` before its answers are trusted.
- **Opt-in event scan:** "Recent events" is a collapsed section with a button. It reads a bounded recent window of `Locked`, `Claimed` and `Refunded` events. There is deliberately no headline "swaps settled" counter.
- **Trust boundary:** no wallet connection, no key or secret input, no transactions, no cookies, no storage. The browser contacts the chosen RPC only when a button is pressed, and that provider sees the visitor's IP address and the lock ID. The page's own CSP therefore allows `connect-src https:` (and localhost); the response headers in the section above apply to this page too, with that one `connect-src` difference.
- **Code:** `js/explorer-core.js` (pure, Node-testable), `js/explorer-ui.js` (DOM, `textContent` only), `styles/explorer.css`. Pins come from `js/invite-codec.js`. The Pages workflow publishes `explorer.html` next to `index.html`.

## Run the tests

Requires Node.js 21 or later (zero dependencies):

```sh
node --test
```

This runs `test/explorer-core.test.js` and `test/explorer-static.test.js` (explorer ABI decoding, exact BigInt formatting, countdown states, code-hash checks, mock-RPC lookups and CSP/sink audits), `test/invite-codec.test.js`, `test/market-data.test.js`, `test/offers-data.test.js`, `test/update-market.test.js`, and `test/update-offers.test.js` (100% offline), verifying round-trip encoding/decoding, canonical code invariance, SHA-256 checksum rejection, truncation and oversize limits, strict 9-key rejection of extra/secret fields, pinned contract enforcement, display-text bidi/control/invisible-filler sanitization, mainnet and Sepolia cap enforcement, `no1d-invite:` URI validation, Sepolia sample offers, same-origin market snapshot validation, age/venue/volume thresholds, nullable price/share handling, local rate calculations, and the host updater's rate limiting, cross-checks, and atomic writes.

## File layout

| Path | Purpose |
|---|---|
| `explorer.html` | Read-only Ethereum swap explorer (lock lookup, live contract verification, opt-in recent events); own CSP with `connect-src https:` for the user-chosen RPC |
| `js/explorer-core.js`, `js/explorer-ui.js`, `styles/explorer.css` | Explorer core (validation, ABI decoding, BigInt formatting, countdown, code-hash check, JSON-RPC client), `textContent`-only page wiring, and styles |
| `index.html`, `how-it-works.html`, `post-an-offer.html`, `rates.html`, `limits.html`, `download.html` | The six pages of the site, each with the same strict CSP (`connect-src 'self'`), header and footer (kept equal by `test/pages.test.js`). The home page holds the offers board and the Inspector; old one-page links such as `/#download` are sent to the page that now holds that part |
| `styles/tokens.css`, `styles/main.css` | Dark-first design tokens and responsive stylesheet (self-hosted `Inter` body, `Space Grotesk` display, & `JetBrains Mono` figures from `assets/fonts/`, neutral decode/diff/stale states, zero external assets) |
| `assets/logo.svg`, `assets/protocol-diagram.svg`, `assets/fonts/` | Minimal SVG brand mark, trust-boundary / HTLC architecture diagram, and SHA-256-verified SIL OFL 1.1 variable fonts (`Inter`, `Space Grotesk`, `JetBrains Mono`) |
| `data/market.json` | Same-origin static market snapshot (shipped clearly labelled `"Sample data"`) |
| `data/offers.json` | Same-origin static Nostr offers snapshot (shipped clearly labelled `"sample": true` with empty offers array) |
| `scripts/nostr-crypto.mjs` | Zero-dep BIP-340 Schnorr, NIP-01 canonical id/verification, and NIP-13 PoW |
| `scripts/update-offers.mjs` | Zero-dep host Nostr offer crawler (10 min rate limit unless `--force`, 10 s relay timeout, 1 MB cap, BIP-340 + NIP-13 + `decodeInvite()` + pinned contract, atomic write; run by the Pages workflow with soft-fail, never by the browser) |
| `scripts/update-market.mjs` | Zero-dep updater (10 min rate limit unless `--no-rate-limit`, ETH and producer-share cross-checks, best-effort SafeTrade book depth / reorg archive / 7d price history, host-scoped optional Noidium auth/partner headers, atomic write, `--soft-fail`; run by the Pages workflow, never by the browser) |
| `.github/workflows/pages.yml` | GitHub Pages build and deploy (SHA-pinned actions, scheduled refresh) |
| `styles/noscript.css` | Shows the page when scripting is off (frame guard fallback) |
| `js/site.js` | Front-door interactions (6-step walkthrough, OS verification tabs, copy-to-clipboard, mobile nav, release constant sync) |
| `js/invite-codec.js` | Browser + Node ESM `no1dinv1:` codec, canonicalization, pinned-contract check, text sanitizer, and `no1d-invite:` URI helper |
| `js/protocol-constants.js` | Protocol constants shown on the pages (release version, pinned contracts, caps, miner-concentration wording); no sample offers |
| `js/market-data.js` | Same-origin `./data/market.json` validator (including optional SafeTrade book depth, reorg metrics, and 7-day price history), age/venue/volume evaluator, reference-diff formatter, and local rate calculator |
| `js/offers-data.js` | Same-origin `./data/offers.json` defense-in-depth loader, validator, liveness evaluator, and copied-offer/repeated-Bob detector |
| `js/market-ui.js` | XSS-safe Asset Prices, 7-day SVG sparkline, SafeTrade order-book depth readout, Small Facts Strip (with observed reorg metrics), and Local Rate Calculator (`#market-strip-root`) |
| `js/board-ui.js` | XSS-safe Bulletin Board (`#bulletin-board-root`) with decoded-only neutral reference diffs and Invite Code Inspector (`#invite-tool-root`), all 8 live mainnets (EVM, Solana, and Bitcoin) |
| `OFFERS_CHANGES.md` | Summary of live P2P Nostr discovery changes, `./data/offers.json` schema, relay check, example workflow snippet, and test run |
| `test/*.test.js` | Offline `node:test` verification suites (`invite-codec.test.js`, `market-data.test.js`, `offers-data.test.js`, `update-market.test.js`, `update-offers.test.js`) |
