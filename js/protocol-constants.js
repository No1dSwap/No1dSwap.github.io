/**
 * Verified No1d Swap protocol constants for the public site (Ethereum mainnet only).
 *
 * Security rule: this static file holds ZERO invitation codes: the site shows no
 * made-up or sample offers, only what the offers snapshot really lists.
 */

import {
  ASSET_SPECS,
  CHECKSUM_BYTES,
  CODE_PREFIX,
  ERC20_HTLC_CODE_HASH,
  KEYS,
  KEYS_V2,
  KIND,
  MAX_BYTES,
  MAX_CODE_CHARS,
  NETWORK_SPECS,
  URI_PREFIX,
  URI_SCHEME,
} from "./invite-codec.js";

const RELEASE_PUBKEY_B64 = "Thg9nhwwvqoKG4yOqiZM/PBeqT5LcrFFa7cKAHuqYxk=";
const VERSION = "0.3.1";
const REPO = "00Para/noid-swap";

export const PROTOCOL_CONSTANTS = Object.freeze({
  productName: "No1d Swap",
  version: VERSION,
  releaseStatus: "released",
  releaseNote:
    "Version 0.3.1 is published — verify the installer filenames, SHA-256 digests, and signature against the signed release.json on the release page.",
  repo: REPO,
  releaseKey: Object.freeze({
    algorithm: "Ed25519",
    publicKeyB64: RELEASE_PUBKEY_B64,
    sourceFile: "desktop/lib/releasekey.js",
  }),
  installers: Object.freeze({
    windows: `No1d-Swap-${VERSION}-win-x64.exe`,
    macosArm64: `No1d-Swap-${VERSION}-mac-arm64.dmg`,
  }),
  verifyCommands: Object.freeze({
    notice: `node desktop/scripts/release-key.js verify --pub ${RELEASE_PUBKEY_B64} --in release.json --sig release.json.sig`,
    macSha256: `shasum -a 256 No1d-Swap-${VERSION}-mac-arm64.dmg`,
    winSha256: `Get-FileHash No1d-Swap-${VERSION}-win-x64.exe`,
    linuxSha256: `sha256sum No1d-Swap-${VERSION}-linux-x64.AppImage`,
    attestation: `gh attestation verify <installer-file> --repo ${REPO}`,
  }),
  mainnet: Object.freeze({
    network: "mainnet",
    profile: "production",
    label: "Ethereum Mainnet",
    chainId: 1,
    contract: NETWORK_SPECS.mainnet.pinnedContract,
    codeHash: "0xf510d2a368c730339fa7cf5e023bcf2429d5732793f043e03025780bb7043ff3",
    contractFile: "eth/contracts/HTLCPoseidonV2.sol",
    deployedDateUtc: "2026-11-20",
    deployedBlock: 26459748,
    contractVersion: 1,
    maxNoid: NETWORK_SPECS.mainnet.maxNoid,
    maxNoidMicro: NETWORK_SPECS.mainnet.maxNoidMicro.toString(),
    maxEth: NETWORK_SPECS.mainnet.maxEth,
    maxEthWei: NETWORK_SPECS.mainnet.maxEthWei.toString(),
    defaultFeeCapGwei: "1",
    defaultTipGwei: "0.05",
  }),
  parano1d: Object.freeze({
    contractFile: "parano1d/contracts/htlc.pruv",
    contractName: "HashTimeLock",
    instructions: 1,
    maxInstructions: 16,
    fundingFeeMicro: "9000",
    closeFeeMicro: "5800",
    sweepFeeMicro: "5800",
    blockNomSeconds: 30,
    blockFastSeconds: 20,
    // 18 blocks for finality (B_final = 19 includes the inclusion block).
    finalityBlocks: 18,
  }),
  timings: Object.freeze({
    usualMinutes: 50,
    ethFinalityMinutes: 19,
    mainnet: Object.freeze({
      aliceRefundBack: "about 6 h 45 min",
      bobRefundBack: "about 2 h 20 min",
      bobClaimWindowMinutes: 75,
    }),
  }),
  minerConcentration: Object.freeze({
    recentProducerPct: "about 82%",
    recentProducerDateUtc: "2026-11-27",
    observedRangePct: "45% to 63%",
    lastDayPct: "52.7%",
    measuredDateUtc: "2026-11-08",
    warnPct: 35,
    loudWarnPct: 50,
    refusesOnHighShare: false,
    boardWarning:
      "A listing is not a check. The program checks the terms; the miner limit still applies to whoever sells the other coin (ETH, USDT, USDC or SOL).",
  }),
  trackRecord: Object.freeze({
    version: VERSION,
    asOf: "2026-11-24",
    mainnetSettled: 1,
    mainnetRefunded: 0,
    note: "both sides run by the developer, with the terminal tools, before this program",
  }),
  erc20: Object.freeze({
    contractFile: "eth/contracts/HTLCPoseidonERC20.sol",
    codeHash: ERC20_HTLC_CODE_HASH,
    minAppVersion: "0.3.0",
    mainnet: Object.freeze({
      contract: ASSET_SPECS.mainnet.USDT.pinnedContract,
      deployedDateUtc: "2026-12-01",
      deployedBlock: 26537894,
      maxUsdt: ASSET_SPECS.mainnet.USDT.maxAmount,
      maxUsdc: ASSET_SPECS.mainnet.USDC.maxAmount,
      tokens: Object.freeze({
        USDT: ASSET_SPECS.mainnet.USDT.token,
        USDC: ASSET_SPECS.mainnet.USDC.token,
      }),
    }),
  }),
  inviteFormat: Object.freeze({
    kind: KIND,
    prefix: CODE_PREFIX,
    uriScheme: URI_SCHEME,
    uriPrefix: URI_PREFIX,
    uriBehaviorNote:
      "Pre-fill only — identical to pasting the code. Never approves, deposits, starts a step, or skips the check-line match. No OS link handler is registered; copy and paste the bare no1dinv1: code into the desktop program.",
    desktopInternalOrigin: "no1d://app",
    version: 1,
    supportedVersions: Object.freeze([1, 2]),
    checksumBytes: CHECKSUM_BYTES,
    maxBytes: MAX_BYTES,
    maxCodeChars: MAX_CODE_CHARS,
    keys: KEYS,
    keysV2: KEYS_V2,
  }),
});
