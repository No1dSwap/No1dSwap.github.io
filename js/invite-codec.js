/**
 * No1d Swap Invitation Code (`no1dinv1:`) Codec & Validator
 *
 * Pure ES module with zero external dependencies. Runs identically in modern
 * browsers and Node.js. Implements byte-for-byte parity with the No1d Swap
 * desktop program's `no1dinv1:` invitation codec (`ui/app/lib/invitation.js`,
 * `bech32.js`, `keccak.js`, `walletrun.js`, `swapform.js`, `programsettings.js`).
 *
 * Public swap terms only: strictly rejects unknown keys, private keys, secrets,
 * oversized inputs, truncated payloads, non-canonical base64url, bad checksums,
 * invalid addresses, unsupported networks/versions, and over-cap amounts.
 */

export const KIND = "no1d-swap-invitation";
export const CODE_PREFIX = "no1dinv1:";
export const URI_SCHEME = "no1d-invite:";
export const URI_PREFIX = "no1d-invite://invite?code=";
export const MAX_BYTES = 4096;
export const MAX_CODE_CHARS = 6144;
export const CHECKSUM_BYTES = 4;
export const MAX_JSON_DEPTH = 8;

export const ETH_HTLC_CODE_HASH =
  "0xf510d2a368c730339fa7cf5e023bcf2429d5732793f043e03025780bb7043ff3";
export const ERC20_HTLC_CODE_HASH =
  "0xb9237752a1eaca85e0d07a24d9861a63522b74aceb0211268123de1f840dd624";
export const ERC20_V2_HTLC_CODE_HASH =
  "0x3d9a5ca21933ca24ec323a6b46f5b6c5c061aa29d5addd3f518ae53326a36fb3";
export const MULTI_EVM_NATIVE_PIN = "0xa37960E5Fc51A90CA397c5221BFB7422EBC77733";
export const MULTI_EVM_ERC20_PIN = "0x7a39A989e423a34Fe9f000dbad90A66Da6A7afE8";
export const EVM_MAINNET_NETWORKS = Object.freeze([
  "mainnet",
  "base",
  "optimism",
  "arbitrum",
  "polygon",
  "bsc",
]);

export const KEYS = Object.freeze([
  "kind",
  "v",
  "network",
  "contract",
  "contract_version",
  "noid_micronoid",
  "eth_wei",
  "bob_noid",
  "bob_eth",
]);

export const KEYS_V2 = Object.freeze([
  "kind",
  "v",
  "network",
  "asset",
  "token",
  "contract",
  "contract_version",
  "noid_micronoid",
  "token_amount",
  "bob_noid",
  "bob_eth",
]);

export const NETWORK_SPECS = Object.freeze({
  mainnet: Object.freeze({
    network: "mainnet",
    profile: "production",
    chain: "eth",
    label: "Ethereum Mainnet",
    chainId: 1,
    nativeAsset: "ETH",
    isMainnet: true,
    pinnedContract: "0x4e364cC86EdBF307CC6F336F3a72e1a24d284D70",
    pinnedErc20Contract: "0x921f6A054D99cAf681D74Ca1508476B914F98507",
    allowedContractVersions: Object.freeze([1]),
    maxNoidMicro: 20_000_000_000n,
    maxEthWei: 1_000_000_000_000_000_000n,
    maxNoid: "20000",
    maxEth: "1",
    maxNative: "1",
  }),
  base: Object.freeze({
    network: "base",
    profile: "base",
    chain: "base",
    label: "Base Mainnet",
    chainId: 8453,
    nativeAsset: "ETH",
    isMainnet: true,
    pinnedContract: MULTI_EVM_NATIVE_PIN,
    pinnedErc20Contract: MULTI_EVM_ERC20_PIN,
    allowedContractVersions: Object.freeze([1]),
    maxNoidMicro: 20_000_000_000n,
    maxEthWei: 1_000_000_000_000_000_000n,
    maxNoid: "20000",
    maxEth: "1",
    maxNative: "1",
  }),
  optimism: Object.freeze({
    network: "optimism",
    profile: "optimism",
    chain: "optimism",
    label: "Optimism Mainnet",
    chainId: 10,
    nativeAsset: "ETH",
    isMainnet: true,
    pinnedContract: MULTI_EVM_NATIVE_PIN,
    pinnedErc20Contract: MULTI_EVM_ERC20_PIN,
    allowedContractVersions: Object.freeze([1]),
    maxNoidMicro: 20_000_000_000n,
    maxEthWei: 1_000_000_000_000_000_000n,
    maxNoid: "20000",
    maxEth: "1",
    maxNative: "1",
  }),
  arbitrum: Object.freeze({
    network: "arbitrum",
    profile: "arbitrum",
    chain: "arbitrum",
    label: "Arbitrum One",
    chainId: 42161,
    nativeAsset: "ETH",
    isMainnet: true,
    pinnedContract: MULTI_EVM_NATIVE_PIN,
    pinnedErc20Contract: MULTI_EVM_ERC20_PIN,
    allowedContractVersions: Object.freeze([1]),
    maxNoidMicro: 20_000_000_000n,
    maxEthWei: 1_000_000_000_000_000_000n,
    maxNoid: "20000",
    maxEth: "1",
    maxNative: "1",
  }),
  polygon: Object.freeze({
    network: "polygon",
    profile: "polygon",
    chain: "polygon",
    label: "Polygon PoS",
    chainId: 137,
    nativeAsset: "POL",
    isMainnet: true,
    pinnedContract: MULTI_EVM_NATIVE_PIN,
    pinnedErc20Contract: MULTI_EVM_ERC20_PIN,
    allowedContractVersions: Object.freeze([1]),
    maxNoidMicro: 20_000_000_000n,
    maxEthWei: 5_000_000_000_000_000_000_000n,
    maxNoid: "20000",
    maxEth: "5000",
    maxNative: "5000",
  }),
  bsc: Object.freeze({
    network: "bsc",
    profile: "bsc",
    chain: "bsc",
    label: "BNB Smart Chain",
    chainId: 56,
    nativeAsset: "BNB",
    isMainnet: true,
    pinnedContract: MULTI_EVM_NATIVE_PIN,
    pinnedErc20Contract: MULTI_EVM_ERC20_PIN,
    allowedContractVersions: Object.freeze([1]),
    maxNoidMicro: 20_000_000_000n,
    maxEthWei: 5_000_000_000_000_000_000n,
    maxNoid: "20000",
    maxEth: "5",
    maxNative: "5",
  }),
  sepolia: Object.freeze({
    network: "sepolia",
    profile: "sepolia",
    chain: "eth",
    label: "Sepolia Testnet",
    chainId: 11155111,
    nativeAsset: "ETH",
    isMainnet: false,
    pinnedContract: "0x48Ce4D6cf3c175737532017e82B9261b51F8E5eF",
    pinnedErc20Contract: "0xDD5e29c87DA2465e0Ecf7cc7805a6fBFBf608B33",
    allowedContractVersions: Object.freeze([1, 2]),
    maxNoidMicro: 20_000_000n,
    maxEthWei: 10_000_000_000_000_000n,
    maxNoid: "20",
    maxEth: "0.01",
    maxNative: "0.01",
  }),
});

export const ASSET_SPECS = Object.freeze({
  mainnet: Object.freeze({
    ETH: Object.freeze({
      network: "mainnet",
      asset: "ETH",
      symbol: "ETH",
      decimals: 18,
      isErc20: false,
      inviteVersion: 1,
      token: null,
      issuer: null,
      pinnedContract: NETWORK_SPECS.mainnet.pinnedContract,
      codeHash: ETH_HTLC_CODE_HASH,
      maxBaseUnits: NETWORK_SPECS.mainnet.maxEthWei,
      maxAmount: NETWORK_SPECS.mainnet.maxEth,
    }),
    USDT: Object.freeze({
      network: "mainnet",
      asset: "USDT",
      symbol: "USDT",
      decimals: 6,
      isErc20: true,
      inviteVersion: 2,
      token: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
      issuer: "Tether",
      pinnedContract: NETWORK_SPECS.mainnet.pinnedErc20Contract,
      codeHash: ERC20_HTLC_CODE_HASH,
      maxBaseUnits: 2_500_000_000n,
      maxAmount: "2500",
    }),
    USDC: Object.freeze({
      network: "mainnet",
      asset: "USDC",
      symbol: "USDC",
      decimals: 6,
      isErc20: true,
      inviteVersion: 2,
      token: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      issuer: "Circle",
      pinnedContract: NETWORK_SPECS.mainnet.pinnedErc20Contract,
      codeHash: ERC20_HTLC_CODE_HASH,
      maxBaseUnits: 2_500_000_000n,
      maxAmount: "2500",
    }),
  }),
  base: Object.freeze({
    ETH: Object.freeze({
      network: "base",
      asset: "ETH",
      symbol: "ETH",
      decimals: 18,
      isErc20: false,
      inviteVersion: 1,
      token: null,
      issuer: null,
      pinnedContract: NETWORK_SPECS.base.pinnedContract,
      codeHash: ETH_HTLC_CODE_HASH,
      maxBaseUnits: NETWORK_SPECS.base.maxEthWei,
      maxAmount: NETWORK_SPECS.base.maxEth,
    }),
    // Base has NO USDT — fail-closed if requested.
    USDC: Object.freeze({
      network: "base",
      asset: "USDC",
      symbol: "USDC",
      decimals: 6,
      isErc20: true,
      inviteVersion: 2,
      token: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      issuer: "Circle",
      pinnedContract: NETWORK_SPECS.base.pinnedErc20Contract,
      codeHash: ERC20_V2_HTLC_CODE_HASH,
      maxBaseUnits: 2_500_000_000n,
      maxAmount: "2500",
    }),
  }),
  optimism: Object.freeze({
    ETH: Object.freeze({
      network: "optimism",
      asset: "ETH",
      symbol: "ETH",
      decimals: 18,
      isErc20: false,
      inviteVersion: 1,
      token: null,
      issuer: null,
      pinnedContract: NETWORK_SPECS.optimism.pinnedContract,
      codeHash: ETH_HTLC_CODE_HASH,
      maxBaseUnits: NETWORK_SPECS.optimism.maxEthWei,
      maxAmount: NETWORK_SPECS.optimism.maxEth,
    }),
    USDT: Object.freeze({
      network: "optimism",
      asset: "USDT",
      symbol: "USDT",
      decimals: 6,
      isErc20: true,
      inviteVersion: 2,
      token: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58",
      issuer: "Tether",
      pinnedContract: NETWORK_SPECS.optimism.pinnedErc20Contract,
      codeHash: ERC20_V2_HTLC_CODE_HASH,
      maxBaseUnits: 2_500_000_000n,
      maxAmount: "2500",
    }),
    USDC: Object.freeze({
      network: "optimism",
      asset: "USDC",
      symbol: "USDC",
      decimals: 6,
      isErc20: true,
      inviteVersion: 2,
      token: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
      issuer: "Circle",
      pinnedContract: NETWORK_SPECS.optimism.pinnedErc20Contract,
      codeHash: ERC20_V2_HTLC_CODE_HASH,
      maxBaseUnits: 2_500_000_000n,
      maxAmount: "2500",
    }),
  }),
  arbitrum: Object.freeze({
    ETH: Object.freeze({
      network: "arbitrum",
      asset: "ETH",
      symbol: "ETH",
      decimals: 18,
      isErc20: false,
      inviteVersion: 1,
      token: null,
      issuer: null,
      pinnedContract: NETWORK_SPECS.arbitrum.pinnedContract,
      codeHash: ETH_HTLC_CODE_HASH,
      maxBaseUnits: NETWORK_SPECS.arbitrum.maxEthWei,
      maxAmount: NETWORK_SPECS.arbitrum.maxEth,
    }),
    USDT: Object.freeze({
      network: "arbitrum",
      asset: "USDT",
      symbol: "USDT",
      decimals: 6,
      isErc20: true,
      inviteVersion: 2,
      token: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
      issuer: "Tether",
      pinnedContract: NETWORK_SPECS.arbitrum.pinnedErc20Contract,
      codeHash: ERC20_V2_HTLC_CODE_HASH,
      maxBaseUnits: 2_500_000_000n,
      maxAmount: "2500",
    }),
    USDC: Object.freeze({
      network: "arbitrum",
      asset: "USDC",
      symbol: "USDC",
      decimals: 6,
      isErc20: true,
      inviteVersion: 2,
      token: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
      issuer: "Circle",
      pinnedContract: NETWORK_SPECS.arbitrum.pinnedErc20Contract,
      codeHash: ERC20_V2_HTLC_CODE_HASH,
      maxBaseUnits: 2_500_000_000n,
      maxAmount: "2500",
    }),
  }),
  polygon: Object.freeze({
    POL: Object.freeze({
      network: "polygon",
      asset: "POL",
      symbol: "POL",
      decimals: 18,
      isErc20: false,
      inviteVersion: 1,
      token: null,
      issuer: null,
      pinnedContract: NETWORK_SPECS.polygon.pinnedContract,
      codeHash: ETH_HTLC_CODE_HASH,
      maxBaseUnits: NETWORK_SPECS.polygon.maxEthWei,
      maxAmount: NETWORK_SPECS.polygon.maxEth,
    }),
    USDT: Object.freeze({
      network: "polygon",
      asset: "USDT",
      symbol: "USDT",
      decimals: 6,
      isErc20: true,
      inviteVersion: 2,
      token: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
      issuer: "Tether",
      pinnedContract: NETWORK_SPECS.polygon.pinnedErc20Contract,
      codeHash: ERC20_V2_HTLC_CODE_HASH,
      maxBaseUnits: 2_500_000_000n,
      maxAmount: "2500",
    }),
    USDC: Object.freeze({
      network: "polygon",
      asset: "USDC",
      symbol: "USDC",
      decimals: 6,
      isErc20: true,
      inviteVersion: 2,
      token: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
      issuer: "Circle",
      pinnedContract: NETWORK_SPECS.polygon.pinnedErc20Contract,
      codeHash: ERC20_V2_HTLC_CODE_HASH,
      maxBaseUnits: 2_500_000_000n,
      maxAmount: "2500",
    }),
  }),
  bsc: Object.freeze({
    BNB: Object.freeze({
      network: "bsc",
      asset: "BNB",
      symbol: "BNB",
      decimals: 18,
      isErc20: false,
      inviteVersion: 1,
      token: null,
      issuer: null,
      pinnedContract: NETWORK_SPECS.bsc.pinnedContract,
      codeHash: ETH_HTLC_CODE_HASH,
      maxBaseUnits: NETWORK_SPECS.bsc.maxEthWei,
      maxAmount: NETWORK_SPECS.bsc.maxEth,
    }),
    USDT: Object.freeze({
      network: "bsc",
      asset: "USDT",
      symbol: "USDT",
      decimals: 18,
      isErc20: true,
      inviteVersion: 2,
      token: "0x55d398326f99059fF775485246999027B3197955",
      issuer: "Binance-Peg",
      pinnedContract: NETWORK_SPECS.bsc.pinnedErc20Contract,
      codeHash: ERC20_V2_HTLC_CODE_HASH,
      maxBaseUnits: 2_500n * 10n ** 18n,
      maxAmount: "2500",
    }),
    USDC: Object.freeze({
      network: "bsc",
      asset: "USDC",
      symbol: "USDC",
      decimals: 18,
      isErc20: true,
      inviteVersion: 2,
      token: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
      issuer: "Binance-Peg",
      pinnedContract: NETWORK_SPECS.bsc.pinnedErc20Contract,
      codeHash: ERC20_V2_HTLC_CODE_HASH,
      maxBaseUnits: 2_500n * 10n ** 18n,
      maxAmount: "2500",
    }),
  }),
  sepolia: Object.freeze({
    ETH: Object.freeze({
      network: "sepolia",
      asset: "ETH",
      symbol: "ETH",
      decimals: 18,
      isErc20: false,
      inviteVersion: 1,
      token: null,
      issuer: null,
      pinnedContract: NETWORK_SPECS.sepolia.pinnedContract,
      codeHash: null,
      maxBaseUnits: NETWORK_SPECS.sepolia.maxEthWei,
      maxAmount: NETWORK_SPECS.sepolia.maxEth,
    }),
    USDT: Object.freeze({
      network: "sepolia",
      asset: "USDT",
      symbol: "USDT",
      decimals: 6,
      isErc20: true,
      inviteVersion: 2,
      token: "0x1adE36a1905c705CE492c4889c0509D4F2e64467",
      issuer: "Tether",
      pinnedContract: NETWORK_SPECS.sepolia.pinnedErc20Contract,
      codeHash: ERC20_HTLC_CODE_HASH,
      maxBaseUnits: 25_000_000n,
      maxAmount: "25",
    }),
    USDC: Object.freeze({
      network: "sepolia",
      asset: "USDC",
      symbol: "USDC",
      decimals: 6,
      isErc20: true,
      inviteVersion: 2,
      token: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
      issuer: "Circle",
      pinnedContract: NETWORK_SPECS.sepolia.pinnedErc20Contract,
      codeHash: ERC20_HTLC_CODE_HASH,
      maxBaseUnits: 25_000_000n,
      maxAmount: "25",
    }),
  }),
});

const NOID_MICRO_RE = /^[1-9][0-9]{0,15}$/;
const TOKEN_UNITS_6_RE = /^[1-9][0-9]{0,15}$/;
const TOKEN_UNITS_18_RE = /^[1-9][0-9]{0,23}$/;
const ETH_WEI_RE = /^[1-9][0-9]{0,30}$/;
const ETH_ADDR_RE = /^0x[0-9a-fA-F]{40}$/;
const ZERO_ETH_ADDRESS = "0x0000000000000000000000000000000000000000";
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const DEC_NOID_RE = /^(0|[1-9][0-9]{0,9})(\.[0-9]{1,6})?$/;
const DEC_ETH_RE = /^(0|[1-9][0-9]{0,12})(\.[0-9]{1,18})?$/;

const ALLOWED_INPUT_KEYS = new Set([
  "network",
  "asset",
  "token",
  "contract",
  "contractVersion",
  "contract_version",
  "noidAmount",
  "noid_amount",
  "noidMicronoid",
  "noid_micronoid",
  "ethAmount",
  "eth_amount",
  "ethWei",
  "eth_wei",
  "tokenAmount",
  "token_amount",
  "tokenBaseUnits",
  "token_base_units",
  "quoteAmount",
  "quote_amount",
  "bobNoid",
  "bob_noid",
  "bobEth",
  "bob_eth",
]);

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER_FATAL = new TextDecoder("utf-8", { fatal: true });

const isPlainObject = (o) =>
  o !== null &&
  typeof o === "object" &&
  !Array.isArray(o) &&
  Object.getPrototypeOf(o) === Object.prototype;

const utf8Bytes = (str) => TEXT_ENCODER.encode(str);
const utf8ByteLength = (str) => utf8Bytes(str).length;

const UNSAFE_DISPLAY_CHARS_RE =
  /[\u00AD\u034F\u061C\u115F\u1160\u180E\u200B-\u200F\u202A-\u202E\u2066-\u2069\u2800\u3164\uFE00-\uFE0F\uFEFF\uFFA0\u{E0100}-\u{E01EF}\p{Cf}\p{Cc}]/gu;
const COMBINING_MARK_RE = /^\p{M}$/u;
const MAX_COMBINING_MARKS = 2;

/**
 * Strips Unicode format, bidi override/isolate, zero-width, BOM, invisible fillers,
 * variation selectors, and control characters, caps consecutive combining marks per base
 * character (at most 2), collapses whitespace, and caps output length (by Unicode code points)
 * for safe UI display.
 * @param {unknown} text
 * @param {number} [maxLen=140]
 * @returns {string}
 */
export function sanitizeDisplayText(text, maxLen = 140) {
  if (typeof text !== "string") return "";
  const limit = Number.isInteger(maxLen) && maxLen > 0 ? maxLen : 140;
  const stripped = text
    .replace(/[\r\n\t]+/g, " ")
    .replace(UNSAFE_DISPLAY_CHARS_RE, "");

  const kept = [];
  let combiningRun = 0;
  let hasBase = false;
  for (const ch of stripped) {
    if (COMBINING_MARK_RE.test(ch)) {
      if (hasBase && combiningRun < MAX_COMBINING_MARKS) {
        kept.push(ch);
        combiningRun++;
      }
      continue;
    }
    kept.push(ch);
    combiningRun = 0;
    hasBase = !/\s/u.test(ch);
  }

  const collapsed = kept.join("").replace(/\s+/g, " ").trim();
  const chars = [...collapsed];
  return chars.length > limit ? chars.slice(0, limit).join("").trim() : collapsed;
}

/**
 * Returns true iff `network` is one of the 6 deployed EVM mainnet networks
 * (`mainnet`, `base`, `optimism`, `arbitrum`, `polygon`, `bsc`). Fails closed
 * on all testnets, unknown networks, and non-strings.
 * @param {unknown} network
 * @returns {boolean}
 */
export function isEvmMainnetNetwork(network) {
  return typeof network === "string" && EVM_MAINNET_NETWORKS.includes(network);
}

/**
 * Returns the canonical native gas asset ticker for an EVM network
 * (`"POL"` on Polygon PoS, `"BNB"` on BNB Smart Chain, `"ETH"` elsewhere).
 * @param {unknown} network
 * @returns {string}
 */
export function nativeAssetForNetwork(network) {
  if (typeof network !== "string") return "ETH";
  const netKey = network === "production" ? "mainnet" : network;
  if (Object.prototype.hasOwnProperty.call(NETWORK_SPECS, netKey)) {
    return NETWORK_SPECS[netKey].nativeAsset || "ETH";
  }
  return "ETH";
}

/**
 * Returns the exact integer decimals for `(chainOrNetwork, asset)` on supported mainnets
 * (`eth`/`mainnet`, `base`, `optimism`, `arbitrum`, `polygon`, `bsc`, `sol`/`solana`, `btc`/`bitcoin`),
 * or `null` fail-closed on unsupported combinations (such as USDT on Base).
 * @param {string} chainOrNetwork
 * @param {string} asset
 * @returns {number|null}
 */
export function quoteDecimalsFor(chainOrNetwork, asset) {
  if (typeof chainOrNetwork !== "string" || typeof asset !== "string") return null;
  const key = chainOrNetwork.trim().toLowerCase();
  const sym = asset.trim().toUpperCase();
  if (key === "btc" || key === "bitcoin") {
    return sym === "BTC" ? 8 : null;
  }
  if (key === "sol" || key === "solana") {
    const solSpec = SOL_ASSET_SPECS.mainnet[sym];
    return solSpec ? solSpec.decimals : null;
  }
  const netKey = key === "eth" || key === "ethereum" || key === "production" ? "mainnet" : key;
  if (!isEvmMainnetNetwork(netKey)) return null;
  const evmSpec = getAssetSpec(netKey, sym);
  return evmSpec ? evmSpec.decimals : null;
}

/**
 * Returns the frozen asset spec for `(network, asset)`, or null if unsupported.
 * When `asset` is omitted, defaults to the network's native asset (`ETH`, `POL`, or `BNB`).
 * @param {string} network
 * @param {string} [asset]
 */
export function getAssetSpec(network, asset) {
  if (typeof network !== "string") return null;
  const netKey = network === "production" ? "mainnet" : network;
  if (!Object.prototype.hasOwnProperty.call(ASSET_SPECS, netKey)) return null;
  const resolvedAsset = asset === undefined ? nativeAssetForNetwork(netKey) : asset;
  if (typeof resolvedAsset !== "string") return null;
  const netAssets = ASSET_SPECS[netKey];
  if (!Object.prototype.hasOwnProperty.call(netAssets, resolvedAsset)) return null;
  return netAssets[resolvedAsset];
}

/**
 * Returns true if `contract` matches the pinned HTLC contract address for `(network, asset)`.
 * Fails closed (returns false) whenever the asset's pinned contract is `null` (not deployed).
 * @param {string} network
 * @param {string} contract
 * @param {string} [asset]
 * @returns {boolean}
 */
export function isPinnedContract(network, contract, asset) {
  if (typeof network !== "string" || typeof contract !== "string") {
    return false;
  }
  const resolvedAsset = asset === undefined ? nativeAssetForNetwork(network) : asset;
  if (typeof resolvedAsset !== "string") return false;
  const assetSpec = getAssetSpec(network, resolvedAsset);
  if (!assetSpec || typeof assetSpec.pinnedContract !== "string" || !assetSpec.pinnedContract) {
    return false;
  }
  return contract.toLowerCase() === assetSpec.pinnedContract.toLowerCase();
}

/**
 * Enforces that a decoded invitation matches the pinned HTLC contract for its `(network, asset)`.
 * Fails closed when an ERC-20 HTLC contract is not yet deployed (`pinnedContract === null`).
 * Returns the original decoded result when pinned, or a refusal object when unpinned.
 * @param {object} decoded Result of `decodeInvite()` or `inspectInput()`
 */
export function requirePinnedContract(decoded) {
  if (!decoded || decoded.ok !== true) {
    return decoded || { ok: false, code: "DAMAGED", error: "Invitation could not be decoded." };
  }
  if (decoded.fields && chainOfFields(decoded.fields) !== "ethereum") {
    return {
      ok: false,
      code: "TESTNET_ONLY",
      field: "contract",
      error:
        "Refused: Solana and Bitcoin invitations are copy-only and have no launch URI; copy the code into the desktop program instead.",
    };
  }
  const f = decoded.fields;
  const asset = f && typeof f.asset === "string" ? f.asset : nativeAssetForNetwork(f && f.network);
  const assetSpec = f ? getAssetSpec(f.network, asset) : null;
  const pinnedNow = Boolean(
    decoded.contractPinned &&
      f &&
      typeof f.contract === "string" &&
      assetSpec &&
      typeof assetSpec.pinnedContract === "string" &&
      assetSpec.pinnedContract &&
      f.contract.toLowerCase() === assetSpec.pinnedContract.toLowerCase(),
  );
  if (!pinnedNow) {
    if (assetSpec && assetSpec.isErc20 && assetSpec.pinnedContract === null) {
      return {
        ok: false,
        code: "UNPINNED_CONTRACT",
        field: "contract",
        error: `Refused: ERC-20 ${assetSpec.network} HTLC not yet deployed.`,
      };
    }
    const netLabel = f ? f.network_label : "this network";
    return {
      ok: false,
      code: "UNPINNED_CONTRACT",
      field: "contract",
      error: `Refused: HTLC contract address does not match the pinned contract for ${netLabel}.`,
    };
  }
  return decoded;
}

// ---------------------------------------------------------------------------
// Pure-JS synchronous SHA-256 (FIPS 180-4)
// ---------------------------------------------------------------------------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const rotr32 = (x, n) => (x >>> n) | (x << (32 - n));

/**
 * Synchronous SHA-256 over Uint8Array or UTF-8 string.
 * @param {Uint8Array|string} input
 * @returns {Uint8Array} 32-byte digest
 */
export function sha256(input) {
  const data = typeof input === "string" ? utf8Bytes(input) : new Uint8Array(input);
  const len = data.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(data);
  buf[len] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

// ---------------------------------------------------------------------------
// Pure-JS synchronous Keccak-256 (Ethereum hash, 0x01 padding, for EIP-55)
// ---------------------------------------------------------------------------

const KECCAK_MASK = (1n << 64n) - 1n;
const KECCAK_RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const KECCAK_ROTC = [1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 2, 14, 27, 41, 56, 8, 25, 43, 62, 18, 39, 61, 20, 44];
const KECCAK_PILN = [10, 7, 11, 17, 18, 3, 5, 16, 8, 21, 24, 4, 15, 23, 19, 13, 12, 2, 20, 14, 22, 9, 6, 1];

const rotl64 = (x, n) => ((x << BigInt(n)) | (x >> BigInt(64 - n))) & KECCAK_MASK;

function keccakF(st) {
  const bc = new Array(5);
  for (let round = 0; round < 24; round++) {
    for (let i = 0; i < 5; i++) bc[i] = st[i] ^ st[i + 5] ^ st[i + 10] ^ st[i + 15] ^ st[i + 20];
    for (let i = 0; i < 5; i++) {
      const t = bc[(i + 4) % 5] ^ rotl64(bc[(i + 1) % 5], 1);
      for (let j = 0; j < 25; j += 5) st[j + i] ^= t;
    }
    let t = st[1];
    for (let i = 0; i < 24; i++) {
      const j = KECCAK_PILN[i];
      const tmp = st[j];
      st[j] = rotl64(t, KECCAK_ROTC[i]);
      t = tmp;
    }
    for (let j = 0; j < 25; j += 5) {
      for (let i = 0; i < 5; i++) bc[i] = st[j + i];
      for (let i = 0; i < 5; i++) st[j + i] ^= (~bc[(i + 1) % 5] & KECCAK_MASK) & bc[(i + 2) % 5];
    }
    st[0] ^= KECCAK_RC[round];
  }
}

/**
 * Synchronous Ethereum Keccak-256 over Uint8Array or UTF-8 string.
 * @param {Uint8Array|string} input
 * @returns {Uint8Array} 32-byte digest
 */
export function keccak256(input) {
  const data = typeof input === "string" ? utf8Bytes(input) : new Uint8Array(input);
  const rate = 136;
  const padded = new Uint8Array(Math.ceil((data.length + 1) / rate) * rate);
  padded.set(data);
  padded[data.length] ^= 0x01;
  padded[padded.length - 1] ^= 0x80;
  const view = new DataView(padded.buffer);
  const st = new Array(25).fill(0n);
  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) st[i] ^= view.getBigUint64(off + i * 8, true);
    keccakF(st);
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) outView.setBigUint64(i * 8, st[i], true);
  return out;
}

function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

// ---------------------------------------------------------------------------
// Strict canonical unpadded base64url (RFC 4648 Section 5)
// ---------------------------------------------------------------------------

const B64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64URL_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64URL_ALPHABET.length; i++) B64URL_LOOKUP[B64URL_ALPHABET.charCodeAt(i)] = i;

function base64urlEncode(bytes) {
  let out = "";
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    out += B64URL_ALPHABET[b0 >>> 2];
    out += B64URL_ALPHABET[((b0 & 0x03) << 4) | (b1 >>> 4)];
    if (has1) out += B64URL_ALPHABET[((b1 & 0x0f) << 2) | (b2 >>> 6)];
    if (has2) out += B64URL_ALPHABET[b2 & 0x3f];
  }
  return out;
}

function base64urlDecodeCanonical(str) {
  if (typeof str !== "string" || str.length === 0 || !BASE64URL_RE.test(str)) return null;
  const rem = str.length % 4;
  if (rem === 1) return null;
  const outLen = Math.floor((str.length * 3) / 4);
  const out = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < str.length; i += 4) {
    const c0 = B64URL_LOOKUP[str.charCodeAt(i)];
    const c1 = B64URL_LOOKUP[str.charCodeAt(i + 1)];
    const has2 = i + 2 < str.length;
    const has3 = i + 3 < str.length;
    const c2 = has2 ? B64URL_LOOKUP[str.charCodeAt(i + 2)] : 0;
    const c3 = has3 ? B64URL_LOOKUP[str.charCodeAt(i + 3)] : 0;
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return null;
    out[p++] = (c0 << 2) | (c1 >>> 4);
    if (has2) out[p++] = ((c1 & 0x0f) << 4) | (c2 >>> 2);
    if (has3) out[p++] = ((c2 & 0x03) << 6) | c3;
  }
  // Canonical check: rejects non-zero unused trailing bits.
  if (base64urlEncode(out) !== str) return null;
  return out;
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// ---------------------------------------------------------------------------
// Bech32m (Parano1d `o1...`, HRP "o", 32-byte payload)
// ---------------------------------------------------------------------------

const BECH32_CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32_GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
const BECH32M_CONST = 0x2bc830a3;

function bech32Polymod(values) {
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= BECH32_GEN[i];
  }
  return chk >>> 0;
}

function bech32HrpExpand(hrp) {
  const hi = [];
  const lo = [];
  for (let i = 0; i < hrp.length; i++) {
    const c = hrp.charCodeAt(i);
    hi.push(c >> 5);
    lo.push(c & 31);
  }
  return hi.concat([0], lo);
}

/**
 * Validates and decodes a lower-case Bech32m address (default HRP "o", 32-byte payload).
 * @param {string} s
 * @param {string} [hrp="o"]
 * @param {number} [payloadBytes=32]
 * @returns {{ok:true, bytes:Uint8Array}|{ok:false, reason:string}}
 */
export function decodeBech32m(s, hrp = "o", payloadBytes = 32) {
  if (typeof s !== "string" || s !== s.toLowerCase() || s.length > 90) {
    return { ok: false, reason: "lower-case bech32m expected" };
  }
  const pos = s.lastIndexOf("1");
  if (pos < 1 || s.slice(0, pos) !== hrp) {
    return { ok: false, reason: `the address must start with ${hrp}1` };
  }
  const data = [];
  for (const c of s.slice(pos + 1)) {
    const v = BECH32_CHARSET.indexOf(c);
    if (v < 0) {
      const safe = sanitizeDisplayText(c, 1);
      return {
        ok: false,
        reason: safe
          ? `character "${safe}" is not in the bech32 alphabet`
          : "an unsupported character is not in the bech32 alphabet",
      };
    }
    data.push(v);
  }
  if (data.length < 7) return { ok: false, reason: "too short" };
  if (bech32Polymod(bech32HrpExpand(hrp).concat(data)) !== BECH32M_CONST) {
    return { ok: false, reason: "checksum does not match (a typo?)" };
  }
  let acc = 0;
  let bits = 0;
  const out = [];
  for (const v of data.slice(0, -6)) {
    acc = (acc << 5) | v;
    bits += 5;
    while (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
    }
    acc &= (1 << bits) - 1;
  }
  if (bits >= 5 || acc !== 0) return { ok: false, reason: "bad padding" };
  if (out.length !== payloadBytes) {
    return { ok: false, reason: `the payload is ${out.length} bytes, ${payloadBytes} expected` };
  }
  return { ok: true, bytes: new Uint8Array(out) };
}

/**
 * Encodes a 32-byte payload into a lower-case Bech32m address (default HRP "o").
 * @param {Uint8Array} bytes
 * @param {string} [hrp="o"]
 * @returns {string}
 */
export function encodeBech32m(bytes, hrp = "o") {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32) {
    throw new Error("encodeBech32m expects a 32-byte Uint8Array");
  }
  const data = [];
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < bytes.length; i++) {
    acc = (acc << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      data.push((acc >> bits) & 31);
    }
    acc &= (1 << bits) - 1;
  }
  if (bits > 0) data.push((acc << (5 - bits)) & 31);
  const polymodInput = bech32HrpExpand(hrp).concat(data, [0, 0, 0, 0, 0, 0]);
  const mod = bech32Polymod(polymodInput) ^ BECH32M_CONST;
  const checksum = [];
  for (let i = 0; i < 6; i++) checksum.push((mod >>> (5 * (5 - i))) & 31);
  return `${hrp}1${data.concat(checksum).map((v) => BECH32_CHARSET[v]).join("")}`;
}

// ---------------------------------------------------------------------------
// Address validation (EIP-55 Ethereum & Parano1d Bech32m)
// ---------------------------------------------------------------------------

/**
 * Computes the EIP-55 mixed-case checksum of an Ethereum address, or null if invalid shape.
 * @param {string} addr
 * @returns {string|null}
 */
export function toChecksumAddress(addr) {
  if (typeof addr !== "string" || !ETH_ADDR_RE.test(addr)) return null;
  const lower = addr.slice(2).toLowerCase();
  const hashHex = bytesToHex(keccak256(lower));
  let out = "0x";
  for (let i = 0; i < lower.length; i++) {
    out += parseInt(hashHex[i], 16) >= 8 ? lower[i].toUpperCase() : lower[i];
  }
  return out;
}

/**
 * Returns an error description if `addr` is not a valid Ethereum address (checking EIP-55
 * whenever mixed case is used), or null if valid.
 * @param {string} addr
 * @returns {string|null}
 */
export function ethAddressProblem(addr) {
  if (typeof addr !== "string" || !ETH_ADDR_RE.test(addr)) {
    return "must be 0x followed by 40 hexadecimal characters";
  }
  const body = addr.slice(2);
  if (body !== body.toLowerCase() && body !== body.toUpperCase() && toChecksumAddress(addr) !== addr) {
    return "mixed-case EIP-55 checksum does not match (a character may be mistyped)";
  }
  return null;
}

/**
 * Validates an Ethereum address and returns its EIP-55 checksummed form.
 * @param {string} addr
 * @returns {{ok:true, address:string, checksum:string}|{ok:false, error:string}}
 */
export function validateEthAddress(addr) {
  const err = ethAddressProblem(addr);
  if (err) return { ok: false, error: err };
  return { ok: true, address: addr, checksum: toChecksumAddress(addr) };
}

/**
 * Returns an error description if `addr` is not a valid Parano1d `o1...` Bech32m address,
 * or null if valid.
 * @param {string} addr
 * @returns {string|null}
 */
export function noidAddressProblem(addr) {
  if (typeof addr !== "string") return "must be a Parano1d o1... address";
  const decoded = decodeBech32m(addr, "o", 32);
  return decoded.ok ? null : `not a valid Parano1d address (o1...): ${decoded.reason}`;
}

/**
 * Validates a Parano1d `o1...` Bech32m address.
 * @param {string} addr
 * @returns {{ok:true, address:string}|{ok:false, error:string}}
 */
export function validateNoidAddress(addr) {
  const err = noidAddressProblem(addr);
  if (err) return { ok: false, error: err };
  return { ok: true, address: addr };
}

// ---------------------------------------------------------------------------
// Strict JSON parser (no BOM, size ceiling, depth cap, no duplicate keys)
// ---------------------------------------------------------------------------

function strictJsonParse(text) {
  if (typeof text !== "string") throw new Error("text expected");
  if (utf8ByteLength(text) > MAX_BYTES) {
    const err = new Error("too large");
    err.code = "TOO_LARGE";
    throw err;
  }
  if (text.charCodeAt(0) === 0xfeff) throw new Error("byte order mark is not allowed");
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("not valid JSON");
  }

  // Scan raw JSON text for duplicate keys at any depth (including unicode escapes).
  let i = 0;
  const ws = () => {
    while (i < text.length && " \t\r\n".includes(text[i])) i++;
  };
  const readStr = () => {
    let out = "";
    i++; // opening quote
    while (i < text.length && text[i] !== '"') {
      if (text[i] === "\\") {
        const n = text[i + 1] === "u" ? 6 : 2;
        out += text.slice(i, i + n);
        i += n;
      } else {
        out += text[i++];
      }
    }
    i++; // closing quote
    return out;
  };
  const walk = (depth) => {
    if (depth > MAX_JSON_DEPTH) throw new Error("nested too deeply");
    ws();
    const c = text[i];
    if (c === "{") {
      i++;
      const seen = new Set();
      ws();
      if (text[i] === "}") {
        i++;
        return;
      }
      for (;;) {
        ws();
        const k = JSON.parse(`"${readStr()}"`);
        if (seen.has(k)) throw new Error("duplicate key");
        seen.add(k);
        ws();
        i++; // ':'
        walk(depth + 1);
        ws();
        if (text[i] === ",") {
          i++;
          continue;
        }
        i++; // '}'
        return;
      }
    }
    if (c === "[") {
      i++;
      ws();
      if (text[i] === "]") {
        i++;
        return;
      }
      for (;;) {
        walk(depth + 1);
        ws();
        if (text[i] === ",") {
          i++;
          continue;
        }
        i++; // ']'
        return;
      }
    }
    if (c === '"') {
      readStr();
      return;
    }
    while (i < text.length && !",}] \t\r\n".includes(text[i])) i++;
  };
  walk(0);
  return value;
}

// ---------------------------------------------------------------------------
// Exact BigInt decimal & implied-rate math
// ---------------------------------------------------------------------------

const pow10 = (n) => 10n ** BigInt(n);

/**
 * Formats an integer base-unit string (micro-NOID or wei) into an exact decimal string
 * with no trailing zeros ("5000000", 6 -> "5"; "1", 6 -> "0.000001").
 * @param {string|bigint} digits
 * @param {number} places
 * @returns {string}
 */
export function toDecimal(digits, places) {
  const n = typeof digits === "bigint" ? digits : BigInt(digits);
  const unit = pow10(places);
  const whole = n / unit;
  const frac = (n % unit).toString().padStart(places, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

/**
 * Converts a validated decimal string to BigInt base units, or null if malformed.
 * @param {string} str
 * @param {number} places
 * @returns {bigint|null}
 */
export function decimalToInt(str, places) {
  if (typeof str !== "string") return null;
  const trimmed = str.trim();
  const re = places === 6 ? DEC_NOID_RE : places === 18 ? DEC_ETH_RE : new RegExp(`^(0|[1-9][0-9]{0,15})(\\.[0-9]{1,${places}})?$`);
  if (!re.test(trimmed)) return null;
  const [w, f = ""] = trimmed.split(".");
  return BigInt(w) * pow10(places) + BigInt(f.padEnd(places, "0") || "0");
}

/**
 * Groups the integer portion of a decimal string with commas ("20000.5" -> "20,000.5").
 * @param {string} decimalStr
 * @returns {string}
 */
export function formatGroupedDecimal(decimalStr) {
  const [w, f] = String(decimalStr).split(".");
  const grouped = w.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return f === undefined ? grouped : `${grouped}.${f}`;
}

function significantRatio(n, d, digits = 6) {
  if (typeof n !== "bigint" || typeof d !== "bigint" || d <= 0n || n <= 0n) {
    return { text: "0", rounded: false };
  }
  const ge = (ex) => (ex >= 0 ? n >= d * pow10(ex) : n * pow10(-ex) >= d);
  let e = n.toString().length - d.toString().length;
  while (!ge(e)) e--;
  while (ge(e + 1)) e++;
  let shift = digits - 1 - e;
  let num = n;
  let den = d;
  if (shift >= 0) num = n * pow10(shift);
  else den = d * pow10(-shift);
  let q = num / den;
  const r = num % den;
  const rounded = r !== 0n;
  if (r * 2n >= den) q += 1n;
  if (q === pow10(digits)) {
    q /= 10n;
    shift -= 1;
  }
  let s = q.toString();
  if (shift <= 0) {
    s += "0".repeat(-shift);
  } else {
    if (s.length <= shift) s = "0".repeat(shift - s.length + 1) + s;
    s = `${s.slice(0, s.length - shift)}.${s.slice(s.length - shift)}`
      .replace(/0+$/, "")
      .replace(/\.$/, "");
  }
  return { text: s, rounded };
}

/**
 * Computes exact-precision implied swap rates from micro-NOID (6 decimals) and
 * quote base units (18 decimals for ETH, 6 decimals for USDT/USDC).
 * Backwards-compatible: calling `calculateRate(noidMicro, ethWei)` defaults to
 * 18-decimal `"ETH"` and populates `noidInEth`, `ethInNoid`, `noidInEthLabel`,
 * and `ethInNoidLabel` alongside the generalized `noidInQuote`/`quoteInNoid` keys.
 * @param {string|bigint} noidMicro
 * @param {string|bigint} quoteBaseUnits
 * @param {number} [quoteDecimals=18]
 * @param {string} [quoteSymbol="ETH"]
 */
export function calculateRate(noidMicro, quoteBaseUnits, quoteDecimals = 18, quoteSymbol = "ETH") {
  let n;
  let q;
  try {
    n = typeof noidMicro === "bigint" ? noidMicro : BigInt(noidMicro);
    q = typeof quoteBaseUnits === "bigint" ? quoteBaseUnits : BigInt(quoteBaseUnits);
  } catch {
    return null;
  }
  if (n <= 0n || q <= 0n) return null;
  if (!Number.isInteger(quoteDecimals) || quoteDecimals < 0 || quoteDecimals > 30) return null;

  const diff = quoteDecimals - 6;
  const numScale = diff < 0 ? pow10(-diff) : 1n;
  const denScale = diff > 0 ? pow10(diff) : 1n;

  const a = significantRatio(q * numScale, n * denScale, 6);
  const b = significantRatio(n * denScale, q * numScale, 6);
  const ab = a.rounded || b.rounded ? "about " : "";
  const sym = typeof quoteSymbol === "string" && quoteSymbol ? quoteSymbol : "ETH";

  const out = {
    quoteSymbol: sym,
    noidInQuote: a.text,
    quoteInNoid: b.text,
    rounded: a.rounded || b.rounded,
    noidInQuoteLabel: `1 NOID = ${ab}${formatGroupedDecimal(a.text)} ${sym}`,
    quoteInNoidLabel: `1 ${sym} = ${ab}${formatGroupedDecimal(b.text)} NOID`,
  };
  if (sym === "ETH") {
    out.noidInEth = a.text;
    out.ethInNoid = b.text;
    out.noidInEthLabel = out.noidInQuoteLabel;
    out.ethInNoidLabel = out.quoteInNoidLabel;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Solana (`v: 3`) and Bitcoin (`v: 4`) invitations
// ---------------------------------------------------------------------------
//
// Wire-format parity with the desktop program's Solana (`sol-invitation.js`) and Bitcoin
// (`btc-invitation.js`) codecs. Solana mainnet is pinned to its live immutable HTLC program
// (`SOL_MAINNET_PINNED_PROGRAM`), and Bitcoin mainnet is enabled (`BTC_MAINNET_ENABLED === true`)
// using pinned P2WSH SegWit v0 HTLC scripts and the pinned Bitcoin mainnet genesis hash.

export const SOL_INVITE_VERSION = 3;
export const BTC_INVITE_VERSION = 4;
export const SOL_CHAIN = "solana";
export const BTC_CHAIN = "bitcoin";
export const MAX_CHAIN_INVITE_BYTES = 2048;
export const SOL_MAINNET_PINNED_PROGRAM = "28uXQfRZ6XRRMDbet4XCPKvikuigLwxyz4uKLNucL1TW";
export const BTC_MAINNET_ENABLED = true;

export const KEYS_V3 = Object.freeze([
  "kind",
  "v",
  "chain",
  "network",
  "asset",
  "mint",
  "program",
  "contract_version",
  "noid_micronoid",
  "sol_amount_units",
  "bob_noid",
  "bob_sol",
]);

export const KEYS_V4 = Object.freeze([
  "kind",
  "v",
  "chain",
  "network",
  "contract_version",
  "noid_micronoid",
  "btc_sats",
  "bob_noid",
  "bob_btc_pubkey",
]);

/** The networks per chain the public offer board lists (local rehearsal networks are inspect-only). */
export const BOARD_NETWORKS_BY_CHAIN = Object.freeze({
  ethereum: Object.freeze(["mainnet", "base", "optimism", "arbitrum", "polygon", "bsc", "sepolia"]),
  solana: Object.freeze(["mainnet", "devnet"]),
  bitcoin: Object.freeze(["mainnet", "signet"]),
});

const CHAIN_MAX_JSON_DEPTH = 4;
const MIN_NOID_MICRO_CHAIN = 10_000n;
const MAX_U64 = (1n << 64n) - 1n;
const SOLANA_RENT_EXEMPT_ZERO_BYTES = 890_880n;
const CHAIN_POSITIVE_INT_RE = /^[1-9][0-9]{0,29}$/;
const FORBIDDEN_PROTO_KEYS = Object.freeze(["__proto__", "constructor", "prototype"]);
const FORBIDDEN_SECRET_KEY_RE =
  /(?:^|[_-])(?:secret|seed|preimage|mnemonic|passphrase|password|keypair|privkey|wif|xprv|nsec)(?:$|[_-])|secret|preimage|mnemonic|passphrase|private[_-]?key|priv[_-]?key|secret[_-]?key|signing[_-]?key|btc[_-]?key|sol[_-]?key|eth[_-]?key|swap[_-]?key|seed[_-]?hex|seedhex|keypair|revealed[_-]?secret/i;

const nullProtoMap = (entries) => Object.freeze(Object.assign(Object.create(null), entries));

const MAINNET_USDT_MINT_B58 = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const MAINNET_USDC_MINT_B58 = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const DEVNET_USDC_MINT_B58 = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const SOL_MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const SOL_DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

export const SOL_RESERVED_PUBKEYS = Object.freeze([
  "11111111111111111111111111111111",
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  "ComputeBudget111111111111111111111111111111",
  "BPFLoaderUpgradeab1e11111111111111111111111",
  MAINNET_USDT_MINT_B58,
  MAINNET_USDC_MINT_B58,
  DEVNET_USDC_MINT_B58,
  "So11111111111111111111111111111111111111112",
  "BPFLoader1111111111111111111111111111111111",
  "BPFLoader2111111111111111111111111111111111",
  "NativeLoader1111111111111111111111111111111",
  "Vote111111111111111111111111111111111111111",
  "Stake11111111111111111111111111111111111111",
  "Ed25519SigVerify111111111111111111111111111",
  "KeccakSecp256k11111111111111111111111111111",
  "Sysvar1111111111111111111111111111111111111",
  "SysvarC1ock11111111111111111111111111111111",
  "SysvarRent111111111111111111111111111111111",
  "Sysvar1nstructions1111111111111111111111111",
  "SysvarRecentB1ockHashes11111111111111111111",
  "SysvarS1otHashes111111111111111111111111111",
  "SysvarS1otHistory11111111111111111111111111",
  "SysvarStakeHistory1111111111111111111111111",
  "SysvarEpochSchedu1e111111111111111111111111",
  "SysvarFees111111111111111111111111111111111",
  "SysvarRewards111111111111111111111111111111",
  "SysvarEpochRewards1111111111111111111111111",
  "SysvarLastRestartS1ot1111111111111111111111",
]);
const SOL_RESERVED_PUBKEY_SET = new Set(SOL_RESERVED_PUBKEYS);

const solAsset = (network, asset, decimals, isNative, mint, issuer, minBaseUnits, maxBaseUnits) =>
  Object.freeze({
    network,
    asset,
    symbol: asset,
    decimals,
    isNative,
    mint,
    issuer,
    minBaseUnits,
    maxBaseUnits,
  });

export const SOL_NETWORK_SPECS = nullProtoMap({
  mainnet: Object.freeze({
    network: "mainnet",
    profile: "sol-mainnet",
    label: "Solana Mainnet",
    cluster: "mainnet-beta",
    genesisHash: SOL_MAINNET_GENESIS,
    pinnedProgram: SOL_MAINNET_PINNED_PROGRAM,
    maxNoidMicro: 500_000_000n,
    maxSolLamports: 25_000_000_000n,
    maxSplUnits: 2_500_000_000n,
  }),
  devnet: Object.freeze({
    network: "devnet",
    profile: "sol-devnet",
    label: "Solana Devnet",
    cluster: "devnet",
    genesisHash: SOL_DEVNET_GENESIS,
    pinnedProgram: null,
    maxNoidMicro: 20_000_000n,
    maxSolLamports: 500_000_000n,
    maxSplUnits: 25_000_000n,
  }),
  localnet: Object.freeze({
    network: "localnet",
    profile: "sol-rehearsal",
    label: "Solana Localnet",
    cluster: "localnet",
    genesisHash: null,
    pinnedProgram: null,
    maxNoidMicro: 20_000_000n,
    maxSolLamports: 500_000_000n,
    maxSplUnits: 25_000_000n,
  }),
});

export const SOL_ASSET_SPECS = nullProtoMap({
  mainnet: nullProtoMap({
    SOL: solAsset("mainnet", "SOL", 9, true, null, null, SOLANA_RENT_EXEMPT_ZERO_BYTES, 25_000_000_000n),
    USDT: solAsset("mainnet", "USDT", 6, false, MAINNET_USDT_MINT_B58, "Tether", 1n, 2_500_000_000n),
    USDC: solAsset("mainnet", "USDC", 6, false, MAINNET_USDC_MINT_B58, "Circle", 1n, 2_500_000_000n),
  }),
  devnet: nullProtoMap({
    SOL: solAsset("devnet", "SOL", 9, true, null, null, SOLANA_RENT_EXEMPT_ZERO_BYTES, 500_000_000n),
    USDC: solAsset("devnet", "USDC", 6, false, DEVNET_USDC_MINT_B58, "Circle", 1n, 25_000_000n),
  }),
  localnet: nullProtoMap({
    SOL: solAsset("localnet", "SOL", 9, true, null, null, SOLANA_RENT_EXEMPT_ZERO_BYTES, 500_000_000n),
    USDC: solAsset("localnet", "USDC", 6, false, DEVNET_USDC_MINT_B58, "Circle", 1n, 25_000_000n),
  }),
});

export const BTC_NETWORK_SPECS = nullProtoMap({
  mainnet: Object.freeze({
    network: "mainnet",
    profile: "btc-mainnet",
    label: "Bitcoin Mainnet",
    genesisHash: "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f",
    bech32Hrp: "bc",
    maxNoidMicro: 500_000_000n,
    minLockSats: 10_000n,
    maxLockSats: 25_000_000n,
  }),
  signet: Object.freeze({
    network: "signet",
    profile: "btc-signet",
    label: "Bitcoin Signet",
    genesisHash: "00000008819873e925422c1ff0f99f7cc9bbb232af63a077a480a3633bee1ef6",
    bech32Hrp: "tb",
    maxNoidMicro: 20_000_000n,
    minLockSats: 5_000n,
    maxLockSats: 2_000_000n,
  }),
  regtest: Object.freeze({
    network: "regtest",
    profile: "btc-regtest",
    label: "Bitcoin Regtest",
    genesisHash: "0f9188f13cb7b2c71f2a335e3a4fc328bf5beb436012afca590b1a11466e2206",
    bech32Hrp: "bcrt",
    maxNoidMicro: 20_000_000n,
    minLockSats: 5_000n,
    maxLockSats: 50_000_000n,
  }),
});

/**
 * Returns `"solana"` or `"bitcoin"` for a v3/v4 invitation's decoded `fields`, else `"ethereum"`.
 * @param {object|null} fields
 * @returns {"ethereum"|"solana"|"bitcoin"}
 */
export function chainOfFields(fields) {
  if (fields && fields.chain === SOL_CHAIN) return SOL_CHAIN;
  if (fields && fields.chain === BTC_CHAIN) return BTC_CHAIN;
  return "ethereum";
}

/**
 * Bob's quote-side address or key for any decoded invitation (`bob_eth`, `bob_sol`, or
 * `bob_btc_pubkey`), or `""` if none.
 * @param {object|null} fields
 * @returns {string}
 */
export function quotePartyAddress(fields) {
  if (!fields || typeof fields !== "object") return "";
  for (const k of ["bob_eth", "bob_sol", "bob_btc_pubkey"]) {
    if (typeof fields[k] === "string" && fields[k]) return fields[k];
  }
  return "";
}

/**
 * Comparison key for repeated-address detection: Ethereum addresses and Bitcoin keys are
 * case-insensitive hex; Solana Base58 is case-sensitive. The chain prefix keeps chains apart.
 * @param {object|null} fields
 * @returns {string}
 */
export function quotePartyKey(fields) {
  const addr = quotePartyAddress(fields);
  const chain = chainOfFields(fields);
  return `${chain}:${chain === SOL_CHAIN ? addr : addr.toLowerCase()}`;
}

// --- Canonical Base58 (32-byte Solana public keys) -------------------------

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_PUBKEY_MAX_LEN = 44;
const MAX_U256 = (1n << 256n) - 1n;
const BASE58_DIGITS = new Int8Array(128).fill(-1);
for (let i = 0; i < BASE58_ALPHABET.length; i++) BASE58_DIGITS[BASE58_ALPHABET.charCodeAt(i)] = i;

/**
 * Encodes bytes as canonical Bitcoin/Solana Base58.
 * @param {Uint8Array} buf
 * @returns {string}
 */
export function encodeBase58(buf) {
  if (!(buf instanceof Uint8Array)) throw new TypeError("encodeBase58 input must be a Uint8Array");
  if (buf.length === 0) return "";
  let zeros = 0;
  while (zeros < buf.length && buf[zeros] === 0) zeros++;
  if (zeros === buf.length) return "1".repeat(zeros);
  let value = 0n;
  for (let i = zeros; i < buf.length; i++) value = (value << 8n) | BigInt(buf[i]);
  const chars = [];
  while (value > 0n) {
    chars.push(BASE58_ALPHABET[Number(value % 58n)]);
    value /= 58n;
  }
  chars.reverse();
  return "1".repeat(zeros) + chars.join("");
}

/**
 * Strictly decodes a canonical Base58 32-byte Solana public key (rejects non-canonical,
 * over-long, over-flowing, or wrong-length input). Throws `Error` on any violation.
 * @param {string} str
 * @returns {Uint8Array} 32 bytes
 */
export function decodePubkey(str) {
  if (typeof str !== "string") throw new TypeError("Pubkey must be a Base58 string");
  const n = str.length;
  if (n === 0 || n > BASE58_PUBKEY_MAX_LEN) throw new Error("Invalid Solana pubkey Base58 length");
  let zeros = 0;
  while (zeros < n && str.charCodeAt(zeros) === 0x31) zeros++;
  if (zeros > 32) throw new Error("Invalid Solana pubkey: too many leading zero bytes");
  if (zeros === n) {
    if (zeros === 32) return new Uint8Array(32);
    throw new Error("Invalid Solana pubkey: wrong decoded length");
  }
  let value = 0n;
  for (let i = zeros; i < n; i++) {
    const code = str.charCodeAt(i);
    const digit = code < 128 ? BASE58_DIGITS[code] : -1;
    if (digit < 0) throw new Error("Invalid Solana pubkey: disallowed character");
    value = value * 58n + BigInt(digit);
    if (value > MAX_U256) throw new Error("Invalid Solana pubkey: value overflows 32 bytes");
  }
  const out = new Uint8Array(32);
  let v = value;
  for (let j = 31; j >= 0; j--) {
    out[j] = Number(v & 0xffn);
    v >>= 8n;
  }
  let firstNonZero = 0;
  while (firstNonZero < 32 && out[firstNonZero] === 0) firstNonZero++;
  if (firstNonZero !== zeros) throw new Error("Invalid Solana pubkey: wrong decoded length");
  if (encodeBase58(out) !== str) throw new Error("Invalid Solana pubkey: non-canonical Base58 encoding");
  return out;
}

/**
 * Encodes exactly 32 bytes as a canonical Base58 Solana public key.
 * @param {Uint8Array} buf
 * @returns {string}
 */
export function encodePubkey(buf) {
  if (!(buf instanceof Uint8Array) || buf.length !== 32) {
    throw new Error("Solana pubkey must be exactly 32 bytes");
  }
  return encodeBase58(buf);
}

// --- Ed25519 curve membership (curve25519-dalek decompress parity) ---------

const ED25519_P = (1n << 255n) - 19n;
const ED25519_P_MINUS_5_OVER_8 = (ED25519_P - 5n) >> 3n;

function modPow(base, exp, mod) {
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}

const edMod = (a) => ((a % ED25519_P) + ED25519_P) % ED25519_P;
const ED25519_D = edMod(-121665n * modPow(121666n, ED25519_P - 2n, ED25519_P));

/**
 * True if the 32 bytes decompress to a valid Ed25519 curve point (so a Solana wallet key can
 * sign); false for off-curve Program Derived Addresses.
 * @param {Uint8Array} bytes32
 * @returns {boolean}
 */
export function isOnEd25519Curve(bytes32) {
  if (!(bytes32 instanceof Uint8Array) || bytes32.length !== 32) {
    throw new TypeError("isOnEd25519Curve requires a 32-byte Uint8Array");
  }
  let y = 0n;
  for (let i = 31; i >= 0; i--) {
    y = (y << 8n) | BigInt(i === 31 ? bytes32[i] & 0x7f : bytes32[i]);
  }
  y = edMod(y);
  const y2 = (y * y) % ED25519_P;
  const u = edMod(y2 - 1n);
  const v = edMod(ED25519_D * y2 + 1n);
  const v2 = (v * v) % ED25519_P;
  const v3 = (v2 * v) % ED25519_P;
  const v7 = (((v3 * v3) % ED25519_P) * v) % ED25519_P;
  const uv3 = (u * v3) % ED25519_P;
  const uv7 = (u * v7) % ED25519_P;
  const r = (uv3 * modPow(uv7, ED25519_P_MINUS_5_OVER_8, ED25519_P)) % ED25519_P;
  const check = (v * ((r * r) % ED25519_P)) % ED25519_P;
  return check === u || check === edMod(-u);
}

/**
 * True if `pubkey` (canonical Base58 string) is a reserved Solana program, loader, sysvar, or
 * pinned stablecoin mint.
 * @param {string} pubkey
 * @returns {boolean}
 */
export function isReservedSolanaPubkey(pubkey) {
  return typeof pubkey === "string" && SOL_RESERVED_PUBKEY_SET.has(pubkey);
}

const allZero = (bytes) => bytes.every((b) => b === 0);

function validateSolProgram(program) {
  if (typeof program !== "string") {
    return "Solana HTLC program must be a canonical Base58 string.";
  }
  let bytes;
  try {
    bytes = decodePubkey(program);
  } catch {
    return "Solana HTLC program is not a valid canonical 32-byte Base58 pubkey.";
  }
  if (allZero(bytes)) return "Solana HTLC program must not be the all-zero System Program ID.";
  if (SOL_RESERVED_PUBKEY_SET.has(program)) {
    return "Solana HTLC program cannot be a reserved Solana program, sysvar, or mint ID.";
  }
  return null;
}

function validateBobSol(bobSol, program, mint) {
  const bad = (code, why) => ({ code, why });
  if (typeof bobSol !== "string") return bad("INVALID_BOB_SOL", "bob_sol must be a canonical Base58 Solana pubkey string.");
  let bytes;
  try {
    bytes = decodePubkey(bobSol);
  } catch {
    return bad("INVALID_BOB_SOL", "bob_sol is not a valid canonical 32-byte Base58 Solana pubkey.");
  }
  if (allZero(bytes)) return bad("INVALID_BOB_SOL", "bob_sol must not be the all-zero pubkey (System Program).");
  if (bobSol === program) return bad("ADDRESS_COLLISION", "bob_sol must not equal the Solana HTLC program ID.");
  if (typeof mint === "string" && bobSol === mint) {
    return bad("ADDRESS_COLLISION", "bob_sol must not equal the SPL token mint address.");
  }
  if (SOL_RESERVED_PUBKEY_SET.has(bobSol)) {
    return bad("INVALID_BOB_SOL", "bob_sol cannot be a reserved Solana program, sysvar, or mint ID.");
  }
  if (!isOnEd25519Curve(bytes)) {
    return bad("OFF_CURVE_BOB_SOL", "bob_sol is off the Ed25519 curve (Program Derived Addresses cannot sign).");
  }
  return null;
}

// --- secp256k1 compressed public keys and Bitcoin SegWit addresses ---------

const SECP256K1_P = (1n << 256n) - (1n << 32n) - 977n;
const SECP256K1_LEGENDRE_EXP = (SECP256K1_P - 1n) >> 1n;

/**
 * Validates a 33-byte compressed secp256k1 public key given as 66 lowercase hex characters
 * (prefix 02/03, 0 < x < p, and x^3 + 7 a non-zero quadratic residue).
 * @param {string} pubkey
 * @returns {{ok:true, hex:string, bytes:Uint8Array}|{ok:false, reason:string}}
 */
export function validateCompressedPubkey(pubkey) {
  if (typeof pubkey !== "string" || !/^(?:02|03)[0-9a-f]{64}$/.test(pubkey)) {
    return { ok: false, reason: "must be 66 lowercase hex characters starting with 02 or 03" };
  }
  const x = BigInt(`0x${pubkey.slice(2)}`);
  if (x === 0n) return { ok: false, reason: "x-coordinate must be non-zero" };
  if (x >= SECP256K1_P) return { ok: false, reason: "x-coordinate is not below the curve prime" };
  const rhs = (((x * x) % SECP256K1_P) * x + 7n) % SECP256K1_P;
  if (rhs === 0n || modPow(rhs, SECP256K1_LEGENDRE_EXP, SECP256K1_P) !== 1n) {
    return { ok: false, reason: "point is not on the secp256k1 curve" };
  }
  const bytes = new Uint8Array(33);
  for (let i = 0; i < 33; i++) bytes[i] = parseInt(pubkey.slice(i * 2, i * 2 + 2), 16);
  return { ok: true, hex: pubkey, bytes };
}

const BECH32_CONST = 1;
const BTC_HRP_TO_NETWORK = nullProtoMap({ bc: "mainnet", tb: "signet", bcrt: "regtest" });

function convertBits5To8(data) {
  let acc = 0;
  let bits = 0;
  const out = [];
  for (const v of data) {
    if (v < 0 || v > 31) return null;
    acc = (acc << 5) | v;
    bits += 5;
    while (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
    }
    acc &= (1 << bits) - 1;
  }
  if (bits >= 5 || acc !== 0) return null;
  return new Uint8Array(out);
}

/**
 * Strictly decodes a Bitcoin SegWit Bech32 (BIP-173, witness v0) or Bech32m (BIP-350, v1-v16)
 * address for the `bc`, `tb`, or `bcrt` human-readable part. Legacy base58 addresses are refused.
 * Mainnet (`bc1...`) decodes structurally; use `validateBtcAddress` for the fail-closed gate.
 * @param {unknown} addr
 * @returns {{ok:true, network:string, hrp:string, witnessVersion:number, program:Uint8Array, kind:string, address:string}|{ok:false, code:string, reason:string}}
 */
export function decodeBtcBech32Address(addr) {
  const bad = (reason) => ({ ok: false, code: "INVALID_BTC_ADDRESS", reason });
  if (typeof addr !== "string" || addr.length === 0) return bad("Bitcoin address must be a non-empty string.");
  if (addr !== addr.trim() || /[\x00-\x1f\x7f]/.test(addr)) {
    return bad("Bitcoin address must not contain whitespace or control characters.");
  }
  if (addr.length < 14 || addr.length > 90) return bad("Bitcoin Bech32 address length is out of range.");
  if (/^[13mn2]/.test(addr)) return bad("Legacy Bitcoin addresses are not supported; use a SegWit Bech32 address.");
  if (/[a-z]/.test(addr) && /[A-Z]/.test(addr)) return bad("Bitcoin Bech32 address mixes upper and lower case.");
  const lower = addr.toLowerCase();
  const sep = lower.lastIndexOf("1");
  if (sep < 1 || sep + 7 > lower.length) return bad("Bitcoin Bech32 address is missing its separator or truncated.");
  const hrp = lower.slice(0, sep);
  if (!Object.prototype.hasOwnProperty.call(BTC_HRP_TO_NETWORK, hrp)) {
    return bad("Unsupported Bitcoin Bech32 prefix (expected tb, bcrt, or bc).");
  }
  const data = [];
  for (const ch of lower.slice(sep + 1)) {
    const idx = BECH32_CHARSET.indexOf(ch);
    if (idx < 0) return bad("Bitcoin Bech32 address contains a character outside the Bech32 alphabet.");
    data.push(idx);
  }
  if (data.length < 7) return bad("Bitcoin Bech32 address is too short.");
  const witnessVersion = data[0];
  if (witnessVersion > 16) return bad("Invalid SegWit witness version.");
  const expected = witnessVersion === 0 ? BECH32_CONST : BECH32M_CONST;
  if (bech32Polymod(bech32HrpExpand(hrp).concat(data)) !== expected) {
    return bad(witnessVersion === 0 ? "Bitcoin Bech32 checksum mismatch." : "Bitcoin Bech32m checksum mismatch.");
  }
  const program = convertBits5To8(data.slice(1, -6));
  if (!program) return bad("Bitcoin Bech32 address has invalid bit padding.");
  if (program.length < 2 || program.length > 40) return bad("Invalid SegWit witness program length.");
  if (witnessVersion === 0 && program.length !== 20 && program.length !== 32) {
    return bad("SegWit v0 witness program must be 20 or 32 bytes.");
  }
  if (witnessVersion === 1 && program.length !== 32) return bad("SegWit v1 witness program must be 32 bytes.");
  const kind =
    witnessVersion === 0
      ? program.length === 20
        ? "p2wpkh"
        : "p2wsh"
      : witnessVersion === 1
        ? "p2tr"
        : `segwit_v${witnessVersion}`;
  return {
    ok: true,
    network: BTC_HRP_TO_NETWORK[hrp],
    hrp,
    witnessVersion,
    program,
    kind,
    address: lower,
  };
}

/**
 * Bitcoin address check with the `BTC_MAINNET_ENABLED` gate (when enabled, validates `bc1...`
 * mainnet addresses alongside signet/regtest; when disabled, refuses mainnet with `MAINNET_DISABLED`).
 * @param {unknown} addr
 * @param {"signet"|"regtest"|"mainnet"} [expectedNetwork]
 */
export function validateBtcAddress(addr, expectedNetwork) {
  const decoded = decodeBtcBech32Address(addr);
  if (!decoded.ok) return decoded;
  if (decoded.network === "mainnet" && !BTC_MAINNET_ENABLED) {
    return { ok: false, code: "MAINNET_DISABLED", reason: "Bitcoin mainnet addresses are refused while mainnet is disabled." };
  }
  if (expectedNetwork !== undefined) {
    const want = String(expectedNetwork).trim().toLowerCase().replace(/^btc-/, "");
    if (want === "mainnet" && !BTC_MAINNET_ENABLED) {
      return { ok: false, code: "MAINNET_DISABLED", reason: "Bitcoin mainnet is disabled." };
    }
    if (decoded.network !== want) {
      return { ok: false, code: "WRONG_NETWORK_ADDRESS", reason: "Bitcoin address is for a different network." };
    }
  }
  return decoded;
}

// --- Display helpers --------------------------------------------------------

/**
 * Exact BigInt decimal formatting of whole base units with no trailing zeros
 * (`formatChainUnits(890880n, 9) === "0.00089088"`).
 * @param {bigint|string} units
 * @param {number} decimals
 * @returns {string}
 */
export function formatChainUnits(units, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new RangeError("decimals must be an integer in 0..18");
  }
  let n;
  if (typeof units === "bigint") n = units;
  else if (typeof units === "string" && /^(?:0|[1-9][0-9]*)$/.test(units)) n = BigInt(units);
  else throw new TypeError("units must be a non-negative BigInt or base-10 integer string");
  if (n < 0n) throw new RangeError("units must be non-negative");
  return toDecimal(n, decimals);
}

/** Satoshis to an exact BTC decimal string (`"100000"` -> `"0.001"`). */
export const formatSatsToBtc = (sats) => formatChainUnits(sats, 8);
/** Lamports to an exact SOL decimal string (`"890880"` -> `"0.00089088"`). */
export const formatLamportsToSol = (lamports) => formatChainUnits(lamports, 9);

/**
 * Implied NOID per whole unit of the quote asset in exact BigInt fixed-point arithmetic,
 * rounded half-up to `precision` decimals with trailing zeros stripped; `null` on bad input.
 * @param {bigint|string} noidMicro
 * @param {bigint|string} baseUnits
 * @param {number} decimals
 * @param {number} [precision=6]
 * @returns {string|null}
 */
export function impliedNoidPerUnit(noidMicro, baseUnits, decimals, precision = 6) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null;
  if (!Number.isInteger(precision) || precision < 0 || precision > 18) return null;
  const toBig = (v) =>
    typeof v === "bigint" ? v : typeof v === "string" && CHAIN_POSITIVE_INT_RE.test(v) ? BigInt(v) : null;
  const n = toBig(noidMicro);
  const q = toBig(baseUnits);
  if (n === null || q === null || n <= 0n || q <= 0n) return null;
  const num = n * pow10(decimals);
  const den = q * 1_000_000n;
  const scale = pow10(precision);
  return toDecimal((num * scale * 2n + den) / (den * 2n), precision);
}

// --- Validators -------------------------------------------------------------

const chainFail = (code, why) => ({ ok: false, code, why });

function jsonDepth(value, depth = 1) {
  if (value === null || typeof value !== "object") return depth;
  let max = depth;
  for (const child of Array.isArray(value) ? value : Object.values(value)) {
    max = Math.max(max, jsonDepth(child, depth + 1));
  }
  return max;
}

/** Rejects prototype-pollution and secret-bearing key names at any nesting depth. */
function forbiddenKeyFailure(value, depth = 0) {
  if (value === null || typeof value !== "object" || depth > CHAIN_MAX_JSON_DEPTH) return null;
  const children = Array.isArray(value) ? value : Object.values(value);
  if (!Array.isArray(value)) {
    for (const k of Object.getOwnPropertyNames(value)) {
      if (FORBIDDEN_PROTO_KEYS.includes(k)) {
        return chainFail("PROTOTYPE_POLLUTION", "Invitation contains a forbidden prototype key.");
      }
      if (FORBIDDEN_SECRET_KEY_RE.test(k)) {
        return chainFail(
          "FORBIDDEN_SECRET_KEY",
          "Invitation must never carry secret, seed, private key, mnemonic, or preimage fields.",
        );
      }
    }
  }
  for (const child of children) {
    const nested = forbiddenKeyFailure(child, depth + 1);
    if (nested) return nested;
  }
  return null;
}

function checkSharedChainEnvelope(o, version, expectedKeys, chain, versionLabel) {
  if (Object.getOwnPropertySymbols(o).length > 0) {
    return chainFail("UNKNOWN_KEY", "Invitation object must not contain symbol keys.");
  }
  const keys = Object.getOwnPropertyNames(o);
  for (const k of keys) {
    if (FORBIDDEN_PROTO_KEYS.includes(k)) {
      return chainFail("PROTOTYPE_POLLUTION", "Invitation contains a forbidden prototype key.");
    }
    if (FORBIDDEN_SECRET_KEY_RE.test(k)) {
      return chainFail(
        "FORBIDDEN_SECRET_KEY",
        "Invitation must never carry secret, seed, private key, mnemonic, or preimage fields.",
      );
    }
  }
  if (o.kind !== KIND) return chainFail("INVALID_KIND", `Invitation kind must be "${KIND}".`);
  if (o.v !== version) {
    return chainFail("UNSUPPORTED_VERSION", `Expected invitation version ${version} for ${versionLabel} invitations.`);
  }
  for (const k of keys) {
    if (!expectedKeys.includes(k)) {
      const safe = sanitizeDisplayText(k, 32);
      return chainFail(
        "UNKNOWN_KEY",
        safe ? `Invitation contains unexpected field "${safe}".` : "Invitation contains an unexpected field.",
      );
    }
  }
  for (const k of expectedKeys) {
    if (!Object.prototype.hasOwnProperty.call(o, k)) {
      return chainFail("MISSING_KEY", `Invitation is missing required field "${k}".`);
    }
  }
  if (o.chain !== chain) return chainFail("INVALID_CHAIN", `Invitation chain must be "${chain}".`);
  return null;
}

function checkNoidLeg(o, maxNoidMicro, label) {
  if (typeof o.noid_micronoid !== "string" || !CHAIN_POSITIVE_INT_RE.test(o.noid_micronoid)) {
    return { fail: chainFail("INVALID_AMOUNT", "noid_micronoid must be a positive base-10 integer string.") };
  }
  const noidMicro = BigInt(o.noid_micronoid);
  if (noidMicro < MIN_NOID_MICRO_CHAIN) {
    return {
      fail: chainFail(
        "BELOW_DUST_FLOOR",
        `noid_micronoid is below the minimum dust floor (${MIN_NOID_MICRO_CHAIN.toString()} micro-NOID).`,
      ),
    };
  }
  if (noidMicro > maxNoidMicro) {
    return {
      fail: chainFail(
        "OVER_CAP",
        `noid_micronoid exceeds the ${label} cap (${maxNoidMicro.toString()} micro-NOID).`,
      ),
    };
  }
  return { noidMicro };
}

function noidPayoutProblem(addr) {
  const problem = noidAddressProblem(addr);
  if (problem) return `bob_noid: ${problem}`;
  const decoded = decodeBech32m(addr, "o", 32);
  if (decoded.ok && allZero(decoded.bytes)) return "bob_noid must not be the all-zero Parano1d address.";
  return null;
}

function validateSolInvitation(o) {
  const env = checkSharedChainEnvelope(o, SOL_INVITE_VERSION, KEYS_V3, SOL_CHAIN, "Solana");
  if (env) return env;

  if (typeof o.network !== "string" || !Object.prototype.hasOwnProperty.call(SOL_NETWORK_SPECS, o.network)) {
    return chainFail("INVALID_NETWORK", "Invitation network must be mainnet, devnet, or localnet.");
  }
  const net = SOL_NETWORK_SPECS[o.network];
  if (o.network === "mainnet" && SOL_MAINNET_PINNED_PROGRAM === null) {
    return chainFail(
      "MAINNET_DISABLED",
      "Solana mainnet is not deployed: no pinned HTLC program exists yet, so mainnet invitations are refused.",
    );
  }

  if (typeof o.asset !== "string" || !Object.prototype.hasOwnProperty.call(SOL_ASSET_SPECS[o.network], o.asset)) {
    const safe = sanitizeDisplayText(typeof o.asset === "string" ? o.asset : "", 16);
    return chainFail("UNSUPPORTED_ASSET", `Asset ${safe ? `"${safe}" ` : ""}is not supported on Solana ${o.network}.`);
  }
  const asset = SOL_ASSET_SPECS[o.network][o.asset];

  if (asset.isNative) {
    if (o.mint !== null) return chainFail("INVALID_MINT", "Native SOL invitations must set mint to null.");
  } else {
    if (typeof o.mint !== "string") return chainFail("INVALID_MINT", `SPL ${asset.asset} invitation must name its pinned mint.`);
    try {
      decodePubkey(o.mint);
    } catch {
      return chainFail("INVALID_MINT", `SPL ${asset.asset} mint is not a valid canonical Base58 pubkey.`);
    }
    if (o.mint !== asset.mint) {
      return chainFail("INVALID_MINT", `SPL ${asset.asset} mint does not match the pinned ${o.network} mint.`);
    }
  }

  const programProblem = validateSolProgram(o.program);
  if (programProblem) return chainFail("INVALID_PROGRAM", programProblem);
  if (net.pinnedProgram !== null && o.program !== net.pinnedProgram) {
    return chainFail("PROGRAM_PIN_MISMATCH", `Solana HTLC program does not match the pinned ${o.network} program ID.`);
  }
  if (o.mint !== null && o.program === o.mint) {
    return chainFail("INVALID_PROGRAM", "Solana HTLC program ID must not equal the SPL token mint.");
  }
  if (o.contract_version !== 2) {
    return chainFail("INVALID_CONTRACT_VERSION", "contract_version must be 2 for Solana invitations.");
  }

  const noid = checkNoidLeg(o, net.maxNoidMicro, o.network);
  if (noid.fail) return noid.fail;

  if (typeof o.sol_amount_units !== "string" || !CHAIN_POSITIVE_INT_RE.test(o.sol_amount_units)) {
    return chainFail("INVALID_AMOUNT", "sol_amount_units must be a positive base-10 integer string.");
  }
  const units = BigInt(o.sol_amount_units);
  if (units > MAX_U64) return chainFail("OVER_CAP", "sol_amount_units exceeds the u64 range.");
  if (asset.isNative && units < asset.minBaseUnits) {
    return chainFail(
      "BELOW_RENT_FLOOR",
      `Native SOL amount is below the rent-exemption floor (${asset.minBaseUnits.toString()} lamports).`,
    );
  }
  if (units < asset.minBaseUnits) {
    return chainFail("INVALID_AMOUNT", `sol_amount_units must be at least ${asset.minBaseUnits.toString()}.`);
  }
  if (units > asset.maxBaseUnits) {
    return chainFail(
      "OVER_CAP",
      `sol_amount_units exceeds the ${o.network} ${asset.asset} cap (${asset.maxBaseUnits.toString()} base units).`,
    );
  }

  const noidProblem = noidPayoutProblem(o.bob_noid);
  if (noidProblem) return chainFail("INVALID_BOB_NOID", noidProblem);
  const bobProblem = validateBobSol(o.bob_sol, o.program, o.mint);
  if (bobProblem) return chainFail(bobProblem.code, bobProblem.why);

  const raw = {
    kind: KIND,
    v: SOL_INVITE_VERSION,
    chain: SOL_CHAIN,
    network: o.network,
    asset: asset.asset,
    mint: asset.isNative ? null : asset.mint,
    program: o.program,
    contract_version: 2,
    noid_micronoid: o.noid_micronoid,
    sol_amount_units: o.sol_amount_units,
    bob_noid: o.bob_noid,
    bob_sol: o.bob_sol,
  };
  const quoteAmount = toDecimal(units, asset.decimals);
  const fields = {
    role: "alice",
    invite_version: SOL_INVITE_VERSION,
    chain: SOL_CHAIN,
    profile: net.profile,
    network: o.network,
    network_label: o.network === "mainnet" ? net.label : `${net.label} (test network)`,
    chain_id: null,
    cluster: net.cluster,
    genesis_hash: net.genesisHash,
    asset: asset.asset,
    mint: raw.mint,
    token: null,
    issuer: asset.issuer,
    is_native: asset.isNative,
    program: o.program,
    contract: null,
    contract_version: "2",
    noid_amount: toDecimal(noid.noidMicro, 6),
    noid_micronoid: o.noid_micronoid,
    quote_amount: quoteAmount,
    quote_base_units: o.sol_amount_units,
    quote_decimals: asset.decimals,
    sol_amount_units: o.sol_amount_units,
    sol_amount: quoteAmount,
    implied_noid_per_unit: impliedNoidPerUnit(noid.noidMicro, units, asset.decimals),
    bob_noid: o.bob_noid,
    bob_sol: o.bob_sol,
    quote_party_label: "Bob Solana address",
  };
  return { ok: true, raw, fields, order: KEYS_V3, base: units, decimals: asset.decimals, symbol: asset.asset, noidMicro: noid.noidMicro };
}

function validateBtcInvitation(o) {
  const env = checkSharedChainEnvelope(o, BTC_INVITE_VERSION, KEYS_V4, BTC_CHAIN, "Bitcoin");
  if (env) return env;

  const lowerNet = typeof o.network === "string" ? o.network.trim().toLowerCase() : "";
  if ((lowerNet === "mainnet" || lowerNet === "btc-mainnet" || lowerNet === "bitcoin") && !BTC_MAINNET_ENABLED) {
    return chainFail(
      "MAINNET_DISABLED",
      "Bitcoin mainnet is disabled: mainnet invitations are refused.",
    );
  }
  if (typeof o.network !== "string" || !Object.prototype.hasOwnProperty.call(BTC_NETWORK_SPECS, o.network)) {
    return chainFail("INVALID_NETWORK", "Invitation network must be mainnet, signet, or regtest.");
  }
  const net = BTC_NETWORK_SPECS[o.network];
  if (net.network === "mainnet" && !BTC_MAINNET_ENABLED) {
    return chainFail("MAINNET_DISABLED", "Bitcoin mainnet is disabled: mainnet invitations are refused.");
  }
  if (o.contract_version !== 1 && o.contract_version !== 2) {
    return chainFail("INVALID_CONTRACT_VERSION", "contract_version must be 1 or 2 for Bitcoin invitations.");
  }

  const noid = checkNoidLeg(o, net.maxNoidMicro, o.network);
  if (noid.fail) return noid.fail;

  if (typeof o.btc_sats !== "string" || !CHAIN_POSITIVE_INT_RE.test(o.btc_sats)) {
    return chainFail("INVALID_AMOUNT", "btc_sats must be a positive base-10 integer string.");
  }
  const sats = BigInt(o.btc_sats);
  if (sats > MAX_U64) return chainFail("OVER_CAP", "btc_sats exceeds the u64 range.");
  if (sats < net.minLockSats) {
    return chainFail("BELOW_MIN_LOCK", `btc_sats is below the ${o.network} minimum lock (${net.minLockSats.toString()} sats).`);
  }
  if (sats > net.maxLockSats) {
    return chainFail("OVER_CAP", `btc_sats exceeds the ${o.network} cap (${net.maxLockSats.toString()} sats).`);
  }

  const noidProblem = noidPayoutProblem(o.bob_noid);
  if (noidProblem) return chainFail("INVALID_BOB_NOID", noidProblem);
  const pk = validateCompressedPubkey(o.bob_btc_pubkey);
  if (!pk.ok) return chainFail("INVALID_BOB_BTC_PUBKEY", `bob_btc_pubkey invalid: ${pk.reason}.`);

  const raw = {
    kind: KIND,
    v: BTC_INVITE_VERSION,
    chain: BTC_CHAIN,
    network: o.network,
    contract_version: o.contract_version,
    noid_micronoid: o.noid_micronoid,
    btc_sats: o.btc_sats,
    bob_noid: o.bob_noid,
    bob_btc_pubkey: o.bob_btc_pubkey,
  };
  const quoteAmount = toDecimal(sats, 8);
  const fields = {
    role: "alice",
    invite_version: BTC_INVITE_VERSION,
    chain: BTC_CHAIN,
    profile: net.profile,
    network: o.network,
    network_label: o.network === "mainnet" ? net.label : `${net.label} (test network)`,
    chain_id: null,
    genesis_hash: net.genesisHash,
    bech32_hrp: net.bech32Hrp,
    asset: "BTC",
    token: null,
    issuer: null,
    contract: null,
    contract_version: String(o.contract_version),
    noid_amount: toDecimal(noid.noidMicro, 6),
    noid_micronoid: o.noid_micronoid,
    quote_amount: quoteAmount,
    quote_base_units: o.btc_sats,
    quote_decimals: 8,
    btc_sats: o.btc_sats,
    btc_amount: quoteAmount,
    implied_noid_per_unit: impliedNoidPerUnit(noid.noidMicro, sats, 8),
    bob_noid: o.bob_noid,
    bob_btc_pubkey: o.bob_btc_pubkey,
    quote_party_label: "Bob Bitcoin public key",
  };
  return { ok: true, raw, fields, order: KEYS_V4, base: sats, decimals: 8, symbol: "BTC", noidMicro: noid.noidMicro };
}

/**
 * Validates a parsed `v: 3` (Solana) or `v: 4` (Bitcoin) invitation object and builds its
 * canonical `no1dinv1:` code and display fields. Never throws. Mainnet requires the pinned
 * Solana program (`v: 3`) or enabled Bitcoin P2WSH mainnet caps (`v: 4`); non-EVM invites stay copy-only (`uri: null`).
 * @param {object} o
 * @param {{checksumValid?:boolean|null, source?:string}} [meta]
 */
export function validateChainInvitationObject(o, meta = {}) {
  const fail = (code, error) => ({ ok: false, code, error });
  if (!isPlainObject(o)) return fail("DAMAGED", "Invitation must be a JSON object.");
  if (jsonDepth(o) > CHAIN_MAX_JSON_DEPTH) return fail("DAMAGED", "Invitation JSON is nested too deeply.");
  const forbidden = forbiddenKeyFailure(o);
  if (forbidden) return fail(forbidden.code, forbidden.why);
  const checked = o.v === SOL_INVITE_VERSION ? validateSolInvitation(o) : o.v === BTC_INVITE_VERSION ? validateBtcInvitation(o) : null;
  if (!checked) return fail("DAMAGED", "This is not a valid No1d Swap v3 or v4 invitation.");
  if (!checked.ok) return fail(checked.code, checked.why);

  const ordered = {};
  for (const k of checked.order) ordered[k] = checked.raw[k];
  const compact = JSON.stringify(ordered);
  const payload = utf8Bytes(compact);
  const csum = sha256(payload).subarray(0, CHECKSUM_BYTES);
  const combined = new Uint8Array(payload.length + CHECKSUM_BYTES);
  combined.set(payload, 0);
  combined.set(csum, payload.length);
  const code = CODE_PREFIX + base64urlEncode(combined);
  if (utf8ByteLength(code) > MAX_CHAIN_INVITE_BYTES) {
    return fail("TOO_LARGE", `Canonical invitation code exceeds ${MAX_CHAIN_INVITE_BYTES} bytes.`);
  }
  const isPinnedMainnet =
    (checked.fields.chain === SOL_CHAIN &&
      checked.fields.network === "mainnet" &&
      SOL_MAINNET_PINNED_PROGRAM !== null &&
      ordered.program === SOL_MAINNET_PINNED_PROGRAM) ||
    (checked.fields.chain === BTC_CHAIN &&
      checked.fields.network === "mainnet" &&
      BTC_MAINNET_ENABLED);
  return {
    ok: true,
    source: meta.source || "json",
    code,
    canonicalCode: code,
    contractPinned: isPinnedMainnet,
    testnetOnly: !isPinnedMainnet,
    uri: null,
    raw: Object.freeze(ordered),
    fields: checked.fields,
    rate: calculateRate(checked.noidMicro, checked.base, checked.decimals, checked.symbol),
    checks: {
      checksumValid: meta.checksumValid !== undefined ? meta.checksumValid : null,
      withinCaps: true,
      matchesPinnedContract: isPinnedMainnet,
      testnetOnly: !isPinnedMainnet,
      bobNoidValid: true,
      bobQuotePartyValid: true,
    },
  };
}

/**
 * Encodes public Solana/Bitcoin swap terms (the exact `v: 3` or `v: 4` wire object)
 * into a canonical invitation, re-verified through `decodeInvite`. Used by tests and tooling;
 * the desktop app builds Solana and Bitcoin invitations directly.
 * @param {object} invite
 */
export function encodeChainInvite(invite) {
  const checked = validateChainInvitationObject(invite, { source: "json" });
  if (!checked.ok) return checked;
  const verified = decodeInvite(checked.canonicalCode);
  if (!verified.ok) return verified;
  return verified;
}

/**
 * Independent defense-in-depth re-check of a decoded `v: 3` / `v: 4` invitation against the pinned
 * network, program/mint, and per-swap caps. Returns a short problem string, or `null` when it holds.
 * Refuses any network the public board does not list (including test networks).
 * @param {object|null} decoded
 * @returns {string|null}
 */
export function chainOfferProblem(decoded) {
  if (!decoded || decoded.ok !== true || !decoded.raw || !decoded.fields) return "not a decoded invitation";
  const raw = decoded.raw;
  const chain = chainOfFields(decoded.fields);
  if (chain === "ethereum") return "not a Solana or Bitcoin invitation";
  if (!BOARD_NETWORKS_BY_CHAIN[chain].includes(raw.network)) return `network ${chain} ${raw.network} is not listed`;
  try {
    const noidMicro = BigInt(raw.noid_micronoid);
    if (chain === SOL_CHAIN) {
      const net = SOL_NETWORK_SPECS[raw.network];
      const asset = SOL_ASSET_SPECS[raw.network] && SOL_ASSET_SPECS[raw.network][raw.asset];
      if (raw.v !== SOL_INVITE_VERSION || raw.contract_version !== 2 || !net || !asset) return "malformed Solana invite";
      if (net.pinnedProgram !== null && raw.program !== net.pinnedProgram) return "Solana HTLC program does not match the pinned program";
      if (raw.mint !== asset.mint) return "SPL mint is not the pinned mint";
      if (noidMicro < MIN_NOID_MICRO_CHAIN || noidMicro > net.maxNoidMicro) return "NOID amount outside network limits";
      const units = BigInt(raw.sol_amount_units);
      if (units < asset.minBaseUnits || units > asset.maxBaseUnits) return `${raw.asset} amount outside network limits`;
      if (raw.bob_sol === raw.program || raw.bob_sol === raw.mint) return "bob_sol collides with the program or mint";
      return null;
    }
    const net = BTC_NETWORK_SPECS[raw.network];
    if (raw.v !== BTC_INVITE_VERSION || !net) return "malformed Bitcoin invite";
    if (raw.contract_version !== 1 && raw.contract_version !== 2) return "disallowed contract_version";
    if (noidMicro < MIN_NOID_MICRO_CHAIN || noidMicro > net.maxNoidMicro) return "NOID amount outside network limits";
    const sats = BigInt(raw.btc_sats);
    if (sats < net.minLockSats || sats > net.maxLockSats) return "BTC amount outside network limits";
    return null;
  } catch {
    return "malformed invitation amounts";
  }
}

/**
 * True when a decoded invitation may appear on the public offer board: EVM mainnet v1/v2 only when
 * the HTLC contract is pinned; Solana mainnet v3 only with the pinned program; and Bitcoin mainnet v4
 * when `BTC_MAINNET_ENABLED` is true (Solana and Bitcoin invitations remain copy-only with `uri: null`).
 * @param {object|null} decoded
 */
export function isBoardEligible(decoded) {
  if (!decoded || decoded.ok !== true || !decoded.fields) return false;
  const chain = chainOfFields(decoded.fields);
  if (chain !== "ethereum") {
    if (!BOARD_NETWORKS_BY_CHAIN[chain].includes(decoded.fields.network)) return false;
    return decoded.fields.network === "mainnet" ? decoded.contractPinned === true : decoded.testnetOnly === true;
  }
  const pinned = requirePinnedContract(decoded);
  return pinned.ok === true && decoded.contractPinned === true;
}

// ---------------------------------------------------------------------------
// Core Invitation JSON Parser, Encoder, Decoder, and URI Helpers
// ---------------------------------------------------------------------------

function makeCodeFromRaw(rawObj) {
  const ordered =
    rawObj.v === 2
      ? {
          kind: rawObj.kind,
          v: rawObj.v,
          network: rawObj.network,
          asset: rawObj.asset,
          token: rawObj.token,
          contract: rawObj.contract,
          contract_version: rawObj.contract_version,
          noid_micronoid: rawObj.noid_micronoid,
          token_amount: rawObj.token_amount,
          bob_noid: rawObj.bob_noid,
          bob_eth: rawObj.bob_eth,
        }
      : {
          kind: rawObj.kind,
          v: rawObj.v,
          network: rawObj.network,
          contract: rawObj.contract,
          contract_version: rawObj.contract_version,
          noid_micronoid: rawObj.noid_micronoid,
          eth_wei: rawObj.eth_wei,
          bob_noid: rawObj.bob_noid,
          bob_eth: rawObj.bob_eth,
        };
  const compact = JSON.stringify(ordered);
  const payload = utf8Bytes(compact);
  const csum = sha256(payload).subarray(0, CHECKSUM_BYTES);
  const combined = new Uint8Array(payload.length + CHECKSUM_BYTES);
  combined.set(payload, 0);
  combined.set(csum, payload.length);
  return {
    compact,
    pretty: `${JSON.stringify(ordered, null, 2)}\n`,
    code: CODE_PREFIX + base64urlEncode(combined),
  };
}

/**
 * Parses and validates raw invitation JSON text (`v: 1` 9-key ETH or `v: 2` 11-key
 * ERC-20 USDT/USDC) with full desktop parity.
 * @param {string} text
 * @param {{checksumValid?:boolean|null, source?:"code"|"json"}} [meta]
 */
export function parseInvitationJson(text, meta = {}) {
  const fail = (code, error, field) => (field ? { ok: false, code, error, field } : { ok: false, code, error });
  if (typeof text !== "string") {
    return fail("DAMAGED", "Invitation input must be text.");
  }
  if (utf8ByteLength(text) > MAX_BYTES) {
    return fail("TOO_LARGE", `Invitation payload is too large (limit is ${MAX_BYTES} bytes).`);
  }
  let o;
  try {
    o = strictJsonParse(text);
  } catch (err) {
    if (err && err.code === "TOO_LARGE") {
      return fail("TOO_LARGE", `Invitation payload is too large (limit is ${MAX_BYTES} bytes).`);
    }
    return fail("DAMAGED", "Invitation is not valid strict JSON (or contains duplicate keys / BOM).");
  }
  if (!isPlainObject(o)) {
    return fail("DAMAGED", "Invitation must be a JSON object.");
  }

  // Solana (v3) and Bitcoin (v4) invitations use their own strict 2048-byte schema.
  if (o.v === SOL_INVITE_VERSION || o.v === BTC_INVITE_VERSION) {
    if (utf8ByteLength(text) > MAX_CHAIN_INVITE_BYTES) {
      return fail("TOO_LARGE", `Invitation payload is too large (limit is ${MAX_CHAIN_INVITE_BYTES} bytes).`);
    }
    return validateChainInvitationObject(o, meta);
  }

  const isV2 = o.v === 2;
  const expectedKeys = isV2 ? KEYS_V2 : KEYS;
  const keys = Object.keys(o);
  const unexpected = keys.filter((k) => !expectedKeys.includes(k));
  if (unexpected.length > 0) {
    const safeKey = sanitizeDisplayText(unexpected[0], 32);
    const count = expectedKeys.length;
    return fail(
      "UNEXPECTED_FIELD",
      safeKey
        ? `Invitation contains unexpected field "${safeKey}". Only the ${count} public invitation fields are allowed.`
        : `Invitation contains an unexpected field. Only the ${count} public invitation fields are allowed.`,
      safeKey || "unknown",
    );
  }
  const missing = expectedKeys.filter((k) => !Object.prototype.hasOwnProperty.call(o, k));
  if (missing.length > 0) {
    return fail("DAMAGED", `Invitation is missing required field "${missing[0]}".`, missing[0]);
  }
  if (o.kind !== KIND || (o.v !== 1 && o.v !== 2)) {
    return fail("DAMAGED", "This is not a valid No1d Swap v1 or v2 invitation.");
  }
  if (typeof o.network !== "string" || !Object.prototype.hasOwnProperty.call(NETWORK_SPECS, o.network)) {
    return fail(
      "NETWORK",
      "Unsupported network. Only Ethereum mainnet (mainnet), Base (base), Optimism (optimism), Arbitrum One (arbitrum), Polygon PoS (polygon), BNB Smart Chain (bsc), and Sepolia (sepolia) invitations are accepted.",
      "network",
    );
  }
  const spec = NETWORK_SPECS[o.network];
  if (o.contract_version !== 1 && o.contract_version !== 2) {
    return fail("VALUE", "Contract version must be 1 or 2.", "contract_version");
  }

  const stringFields = isV2
    ? ["asset", "token", "contract", "noid_micronoid", "token_amount", "bob_noid", "bob_eth"]
    : ["contract", "noid_micronoid", "eth_wei", "bob_noid", "bob_eth"];
  for (const k of stringFields) {
    if (typeof o[k] !== "string") {
      return fail("VALUE", `Field "${k}" must be a string.`, k);
    }
  }

  const contractErr = ethAddressProblem(o.contract);
  if (contractErr) return fail("VALUE", `Invalid HTLC contract address: ${contractErr}.`, "contract");
  if (o.contract.toLowerCase() === ZERO_ETH_ADDRESS) {
    return fail("VALUE", "Invalid HTLC contract address: zero address is not allowed.", "contract");
  }
  if (!NOID_MICRO_RE.test(o.noid_micronoid)) {
    return fail("VALUE", "NOID amount (micro-NOID) must be a positive integer string.", "noid_micronoid");
  }
  const bobNoidErr = noidAddressProblem(o.bob_noid);
  if (bobNoidErr) return fail("VALUE", `Invalid Bob NOID address: ${bobNoidErr}.`, "bob_noid");
  const bobEthErr = ethAddressProblem(o.bob_eth);
  if (bobEthErr) return fail("VALUE", `Invalid Bob Ethereum address: ${bobEthErr}.`, "bob_eth");
  if (o.bob_eth.toLowerCase() === ZERO_ETH_ADDRESS) {
    return fail("VALUE", "Invalid Bob Ethereum address: zero address is not allowed.", "bob_eth");
  }
  if (o.bob_eth.toLowerCase() === o.contract.toLowerCase()) {
    return fail("VALUE", "Invalid Bob Ethereum address: cannot be the HTLC contract address.", "bob_eth");
  }

  if (!spec.allowedContractVersions.includes(o.contract_version)) {
    return fail(
      "VERSION",
      `${spec.label} invitations only allow HTLC contract version 1.`,
      "contract_version",
    );
  }

  const noidMicro = BigInt(o.noid_micronoid);
  if (noidMicro > spec.maxNoidMicro) {
    return fail(
      "CAPS",
      `NOID amount exceeds the ${spec.label} per-swap cap of ${formatGroupedDecimal(spec.maxNoid)} NOID.`,
      "noid_micronoid",
    );
  }

  const noidAmount = toDecimal(o.noid_micronoid, 6);

  if (!isV2) {
    const nativeAsset = spec.nativeAsset || "ETH";
    if (!ETH_WEI_RE.test(o.eth_wei)) {
      return fail("VALUE", `${nativeAsset} amount (wei) must be a positive integer string.`, "eth_wei");
    }
    const ethWei = BigInt(o.eth_wei);
    if (ethWei > spec.maxEthWei) {
      return fail(
        "CAPS",
        `${nativeAsset} amount exceeds the ${spec.label} per-swap cap of ${formatGroupedDecimal(spec.maxEth)} ${nativeAsset}.`,
        "eth_wei",
      );
    }

    const raw = {
      kind: o.kind,
      v: o.v,
      network: o.network,
      contract: o.contract,
      contract_version: o.contract_version,
      noid_micronoid: o.noid_micronoid,
      eth_wei: o.eth_wei,
      bob_noid: o.bob_noid,
      bob_eth: o.bob_eth,
    };
    const built = makeCodeFromRaw(raw);
    const ethAmount = toDecimal(o.eth_wei, 18);
    const rate = calculateRate(noidMicro, ethWei, 18, nativeAsset);
    const contractPinned = isPinnedContract(spec.network, o.contract, nativeAsset);

    return {
      ok: true,
      source: meta.source || "json",
      code: built.code,
      canonicalCode: built.code,
      contractPinned,
      uri: contractPinned ? `${URI_PREFIX}${encodeURIComponent(built.code)}` : null,
      raw,
      fields: {
        role: "alice",
        invite_version: 1,
        profile: spec.profile,
        evm_chain: spec.chain,
        network: spec.network,
        network_label: spec.label,
        chain_id: spec.chainId,
        asset: nativeAsset,
        token: null,
        issuer: null,
        contract_version: String(o.contract_version),
        noid_amount: noidAmount,
        eth_amount: ethAmount,
        quote_amount: ethAmount,
        quote_base_units: o.eth_wei,
        quote_decimals: 18,
        noid_micronoid: o.noid_micronoid,
        eth_wei: o.eth_wei,
        contract: o.contract,
        bob_noid: o.bob_noid,
        bob_eth: o.bob_eth,
      },
      rate,
      checks: {
        checksumValid: meta.checksumValid !== undefined ? meta.checksumValid : null,
        withinCaps: true,
        matchesPinnedContract: contractPinned,
        contractVersionValid: true,
        bobNoidValid: true,
        bobEthValid: true,
      },
    };
  }

  // v: 2 (ERC-20 USDT / USDC)
  if (o.asset !== "USDT" && o.asset !== "USDC") {
    return fail(
      "ASSET",
      "Unsupported ERC-20 asset. Only canonical uppercase USDT and USDC are allowed.",
      "asset",
    );
  }
  const assetSpec = getAssetSpec(spec.network, o.asset);
  if (!assetSpec || !assetSpec.isErc20 || !assetSpec.token) {
    return fail("ASSET", `Asset ${o.asset} is not supported on ${spec.label}.`, "asset");
  }

  const tokenErr = ethAddressProblem(o.token);
  if (tokenErr) return fail("VALUE", `Invalid token contract address: ${tokenErr}.`, "token");
  if (o.token.toLowerCase() !== assetSpec.token.toLowerCase()) {
    return fail(
      "TOKEN",
      `Token address is not allowlisted for ${spec.label} ${assetSpec.symbol}.`,
      "token",
    );
  }
  if (o.token !== assetSpec.token) {
    return fail(
      "VALUE",
      `Token address must use exact EIP-55 checksum (${assetSpec.token}).`,
      "token",
    );
  }
  if (o.contract.toLowerCase() === o.token.toLowerCase()) {
    return fail(
      "VALUE",
      "Invalid HTLC contract address: cannot be the ERC-20 token address.",
      "contract",
    );
  }
  if (o.contract.toLowerCase() === spec.pinnedContract.toLowerCase()) {
    return fail(
      "VALUE",
      "Invalid ERC-20 HTLC contract address: cannot be the native ETH HTLC contract.",
      "contract",
    );
  }
  if (o.bob_eth.toLowerCase() === o.token.toLowerCase()) {
    return fail(
      "VALUE",
      "Invalid Bob Ethereum address: cannot be the ERC-20 token address.",
      "bob_eth",
    );
  }

  const tokenRe = assetSpec.decimals > 6 ? TOKEN_UNITS_18_RE : TOKEN_UNITS_6_RE;
  if (!tokenRe.test(o.token_amount)) {
    return fail(
      "VALUE",
      `${assetSpec.symbol} amount (base units) must be a positive integer string.`,
      "token_amount",
    );
  }
  const tokenBaseUnits = BigInt(o.token_amount);
  if (tokenBaseUnits > assetSpec.maxBaseUnits) {
    return fail(
      "CAPS",
      `${assetSpec.symbol} amount exceeds the ${spec.label} per-swap cap of ${formatGroupedDecimal(assetSpec.maxAmount)} ${assetSpec.symbol}.`,
      "token_amount",
    );
  }

  const raw = {
    kind: o.kind,
    v: o.v,
    network: o.network,
    asset: o.asset,
    token: o.token,
    contract: o.contract,
    contract_version: o.contract_version,
    noid_micronoid: o.noid_micronoid,
    token_amount: o.token_amount,
    bob_noid: o.bob_noid,
    bob_eth: o.bob_eth,
  };
  const built = makeCodeFromRaw(raw);
  const quoteAmount = toDecimal(o.token_amount, assetSpec.decimals);
  const rate = calculateRate(noidMicro, tokenBaseUnits, assetSpec.decimals, assetSpec.symbol);
  const contractPinned = isPinnedContract(spec.network, o.contract, assetSpec.asset);

  return {
    ok: true,
    source: meta.source || "json",
    code: built.code,
    canonicalCode: built.code,
    contractPinned,
    uri: contractPinned ? `${URI_PREFIX}${encodeURIComponent(built.code)}` : null,
    raw,
    fields: {
      role: "alice",
      invite_version: 2,
      profile: spec.profile,
      evm_chain: spec.chain,
      network: spec.network,
      network_label: spec.label,
      chain_id: spec.chainId,
      asset: assetSpec.asset,
      token: o.token,
      issuer: assetSpec.issuer,
      contract_version: String(o.contract_version),
      noid_amount: noidAmount,
      token_amount: o.token_amount,
      quote_amount: quoteAmount,
      quote_base_units: o.token_amount,
      quote_decimals: assetSpec.decimals,
      noid_micronoid: o.noid_micronoid,
      contract: o.contract,
      bob_noid: o.bob_noid,
      bob_eth: o.bob_eth,
    },
    rate,
    checks: {
      checksumValid: meta.checksumValid !== undefined ? meta.checksumValid : null,
      withinCaps: true,
      matchesPinnedContract: contractPinned,
      tokenAllowlisted: true,
      contractVersionValid: true,
      bobNoidValid: true,
      bobEthValid: true,
    },
  };
}

/**
 * Decodes either a compact `no1dinv1:...` invite code or raw invitation JSON
 * (`v: 1` 9-key ETH or `v: 2` 11-key ERC-20 USDT/USDC).
 * Verifies canonical base64url, size ceilings, 4-byte SHA-256 checksum, UTF-8 validity,
 * strict schema keys, allowlisted token addresses, address checksums, and network caps.
 * @param {string} input
 */
export function decodeInvite(input) {
  const fail = (code, error, field) => (field ? { ok: false, code, error, field } : { ok: false, code, error });
  if (typeof input !== "string") {
    return fail("DAMAGED", "Paste a no1dinv1: invitation code or raw invitation JSON.");
  }
  // Strip ASCII whitespace only (preserve leading UTF-8 BOM so strict JSON rejects it).
  const trimmed = input.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
  if (!trimmed) {
    return fail("DAMAGED", "Invitation input is empty.");
  }
  if (utf8ByteLength(trimmed) > MAX_CODE_CHARS) {
    return fail("TOO_LARGE", `Invitation code is too large (limit is ${MAX_CODE_CHARS} characters).`);
  }
  if (!trimmed.startsWith(CODE_PREFIX)) {
    return parseInvitationJson(trimmed, { checksumValid: null, source: "json" });
  }

  const body = trimmed.slice(CODE_PREFIX.length);
  if (!body) {
    return fail("TRUNCATED", "Invitation code is incomplete after the no1dinv1: prefix.");
  }
  if (!BASE64URL_RE.test(body)) {
    return fail("DAMAGED", "Invitation code contains invalid characters outside the base64url alphabet.");
  }
  const raw = base64urlDecodeCanonical(body);
  if (!raw) {
    return fail("DAMAGED", "Invitation code is truncated or uses non-canonical base64url encoding.");
  }
  if (raw.length > MAX_BYTES + CHECKSUM_BYTES) {
    return fail("TOO_LARGE", `Decoded invitation exceeds the ${MAX_BYTES}-byte limit.`);
  }
  if (raw.length <= CHECKSUM_BYTES) {
    return fail("TRUNCATED", "Invitation code is truncated and too short to hold a payload and checksum.");
  }

  const payload = raw.subarray(0, raw.length - CHECKSUM_BYTES);
  const gotChecksum = raw.subarray(raw.length - CHECKSUM_BYTES);
  const wantChecksum = sha256(payload).subarray(0, CHECKSUM_BYTES);
  if (!constantTimeEqual(gotChecksum, wantChecksum)) {
    return fail(
      "CHECKSUM",
      "Checksum mismatch — this invitation code was altered, truncated, or mistyped. Nothing was accepted.",
    );
  }

  let jsonText;
  try {
    jsonText = TEXT_DECODER_FATAL.decode(payload);
  } catch {
    return fail("DAMAGED", "Invitation payload is not valid UTF-8 text.");
  }

  const parsed = parseInvitationJson(jsonText, { checksumValid: true, source: "code" });
  if (parsed.ok && chainOfFields(parsed.fields) !== "ethereum") {
    // Solana and Bitcoin codes carry the desktop program's 2048-byte ceiling on the whole code and
    // refuse a byte order mark inside the payload (v1 and v2 payload handling is unchanged).
    if (utf8ByteLength(trimmed) > MAX_CHAIN_INVITE_BYTES) {
      return fail("TOO_LARGE", `Invitation code is too large (limit is ${MAX_CHAIN_INVITE_BYTES} bytes).`);
    }
    if (payload.length >= 3 && payload[0] === 0xef && payload[1] === 0xbb && payload[2] === 0xbf) {
      return fail("DAMAGED", "Invitation payload must not start with a byte order mark.");
    }
  }
  return parsed;
}

/** Alias matching the desktop program's `invitation.parseCode`. */
export const parseCode = decodeInvite;

/**
 * Validates public offer fields and constructs the canonical invitation JSON
 * (`v: 1` 9-key native ETH, or `v: 2` 11-key ERC-20 USDT / USDC).
 * Strictly rejects any unexpected or secret-looking properties.
 * @param {object} offer
 */
export function buildInvitationJson(offer) {
  const fail = (error, field) => (field ? { ok: false, error, field } : { ok: false, error });
  if (!isPlainObject(offer)) {
    return fail("Offer must be a plain object of public swap fields.");
  }
  for (const k of Object.keys(offer)) {
    if (!ALLOWED_INPUT_KEYS.has(k)) {
      const safeKey = sanitizeDisplayText(k, 32);
      return fail(
        safeKey
          ? `Unexpected field "${safeKey}". Only public swap terms are allowed — never enter private keys, secrets, or recovery codes.`
          : "Unexpected field. Only public swap terms are allowed — never enter private keys, secrets, or recovery codes.",
        safeKey || "unknown",
      );
    }
  }

  const rawNetwork = typeof offer.network === "string" ? offer.network.trim().toLowerCase() : "";
  const network = rawNetwork === "production" ? "mainnet" : rawNetwork;
  if (!Object.prototype.hasOwnProperty.call(NETWORK_SPECS, network)) {
    return fail(
      "Choose Ethereum mainnet (mainnet), Base (base), Optimism (optimism), Arbitrum One (arbitrum), Polygon PoS (polygon), BNB Smart Chain (bsc), or Sepolia (sepolia).",
      "network",
    );
  }
  const spec = NETWORK_SPECS[network];

  // Asset (default native gas asset for the network; "USDT" / "USDC" for v2 ERC-20)
  const defaultNativeAsset = spec.nativeAsset || "ETH";
  let asset = defaultNativeAsset;
  if (offer.asset !== undefined && offer.asset !== null && offer.asset !== "") {
    if (typeof offer.asset !== "string") {
      return fail("Asset must be ETH, POL, BNB, USDT, or USDC.", "asset");
    }
    const trimmedAsset = offer.asset.trim();
    if (
      trimmedAsset !== "ETH" &&
      trimmedAsset !== "POL" &&
      trimmedAsset !== "BNB" &&
      trimmedAsset !== "USDT" &&
      trimmedAsset !== "USDC"
    ) {
      return fail("Choose canonical asset ETH, POL, BNB, USDT, or USDC.", "asset");
    }
    asset = trimmedAsset;
  }
  const assetSpec = getAssetSpec(network, asset);
  if (!assetSpec) {
    return fail(`Asset ${asset} is not supported on ${spec.label}.`, "asset");
  }
  const isErc20 = assetSpec.isErc20;

  // Reject mixed ETH / ERC-20 input fields to prevent unit/schema confusion
  const hasVal = (v) => v !== undefined && v !== null && String(v).trim() !== "";
  if (isErc20) {
    if (hasVal(offer.ethAmount) || hasVal(offer.eth_amount) || hasVal(offer.ethWei) || hasVal(offer.eth_wei)) {
      return fail("ETH amount fields are not allowed for ERC-20 invitations.", "ethAmount");
    }
  } else {
    if (
      hasVal(offer.token) ||
      hasVal(offer.tokenAmount) ||
      hasVal(offer.token_amount) ||
      hasVal(offer.tokenBaseUnits) ||
      hasVal(offer.token_base_units)
    ) {
      return fail("ERC-20 token fields are not allowed for native invitations.", "token");
    }
  }

  // Contract version (default 1)
  const rawVer = offer.contractVersion !== undefined ? offer.contractVersion : offer.contract_version;
  let contractVersion = 1;
  if (rawVer !== undefined && rawVer !== null && rawVer !== "") {
    if (typeof rawVer === "number" && Number.isInteger(rawVer)) {
      contractVersion = rawVer;
    } else if (typeof rawVer === "string" && /^[12]$/.test(rawVer.trim())) {
      contractVersion = Number(rawVer.trim());
    } else {
      return fail("Contract version must be 1 or 2.", "contractVersion");
    }
  }
  if (!spec.allowedContractVersions.includes(contractVersion)) {
    return fail(`${spec.label} only allows HTLC contract version 1.`, "contractVersion");
  }

  // Token address (ERC-20 only; defaults to allowlisted EIP-55 token address)
  let token = null;
  if (isErc20) {
    const rawToken = typeof offer.token === "string" ? offer.token.trim() : "";
    token = rawToken || assetSpec.token;
    const tokenErr = ethAddressProblem(token);
    if (tokenErr) return fail(`Token address ${tokenErr}.`, "token");
    if (token.toLowerCase() !== assetSpec.token.toLowerCase()) {
      return fail(`Token address is not allowlisted for ${spec.label} ${assetSpec.symbol}.`, "token");
    }
    if (token !== assetSpec.token) {
      return fail(`Token address must use exact EIP-55 checksum (${assetSpec.token}).`, "token");
    }
  }

  // Contract address (defaults to pinned contract for the chosen network & asset)
  // Fail closed whenever an ERC-20 network has no deployed/pinned HTLC contract,
  // even if a custom offer.contract was passed programmatically (desktop parity).
  if (isErc20 && !assetSpec.pinnedContract) {
    return fail(
      `ERC-20 ${network} HTLC not yet deployed; no pinned contract address is available.`,
      "contract",
    );
  }
  const rawContract = typeof offer.contract === "string" ? offer.contract.trim() : "";
  const contract = rawContract || assetSpec.pinnedContract;
  if (!contract) {
    return fail("Contract address is required.", "contract");
  }
  const contractErr = ethAddressProblem(contract);
  if (contractErr) return fail(`Contract address ${contractErr}.`, "contract");
  if (contract.toLowerCase() === ZERO_ETH_ADDRESS) {
    return fail("Contract address cannot be the zero address.", "contract");
  }
  if (isErc20) {
    if (contract.toLowerCase() === token.toLowerCase()) {
      return fail("HTLC contract address cannot be the ERC-20 token address.", "contract");
    }
    if (contract.toLowerCase() === spec.pinnedContract.toLowerCase()) {
      return fail("ERC-20 HTLC contract address cannot be the native ETH HTLC contract.", "contract");
    }
  }

  // NOID amount: accept either decimal noidAmount or integer micro-NOID noidMicronoid
  const microInput = offer.noidMicronoid !== undefined ? offer.noidMicronoid : offer.noid_micronoid;
  const noidDecInput = offer.noidAmount !== undefined ? offer.noidAmount : offer.noid_amount;
  let noidMicroBig = null;
  if (microInput !== undefined && microInput !== null && String(microInput).trim() !== "") {
    const s = String(microInput).trim();
    if (!NOID_MICRO_RE.test(s)) return fail("NOID micro-units must be a positive integer.", "noidAmount");
    noidMicroBig = BigInt(s);
  } else if (noidDecInput !== undefined && noidDecInput !== null && String(noidDecInput).trim() !== "") {
    noidMicroBig = decimalToInt(String(noidDecInput).trim(), 6);
    if (noidMicroBig === null || noidMicroBig <= 0n) {
      return fail("Enter a positive NOID amount with up to 6 decimals (e.g. 250 or 12.5).", "noidAmount");
    }
  } else {
    return fail("NOID amount is required.", "noidAmount");
  }
  if (noidMicroBig > spec.maxNoidMicro) {
    return fail(
      `NOID amount exceeds the ${spec.label} limit of ${formatGroupedDecimal(spec.maxNoid)} NOID per swap.`,
      "noidAmount",
    );
  }

  // Quote amount: ETH (18 decimals) or ERC-20 USDT/USDC (6 decimals)
  let quoteBaseBig = null;
  if (!isErc20) {
    const weiInput = offer.ethWei !== undefined ? offer.ethWei : offer.eth_wei;
    const ethDecInput =
      offer.ethAmount !== undefined
        ? offer.ethAmount
        : offer.eth_amount !== undefined
          ? offer.eth_amount
          : offer.quoteAmount !== undefined
            ? offer.quoteAmount
            : offer.quote_amount;
    if (weiInput !== undefined && weiInput !== null && String(weiInput).trim() !== "") {
      const s = String(weiInput).trim();
      if (!ETH_WEI_RE.test(s)) return fail("ETH wei must be a positive integer.", "ethAmount");
      quoteBaseBig = BigInt(s);
    } else if (ethDecInput !== undefined && ethDecInput !== null && String(ethDecInput).trim() !== "") {
      quoteBaseBig = decimalToInt(String(ethDecInput).trim(), 18);
      if (quoteBaseBig === null || quoteBaseBig <= 0n) {
        return fail("Enter a positive ETH amount with up to 18 decimals (e.g. 0.05).", "ethAmount");
      }
    } else {
      return fail("ETH amount is required.", "ethAmount");
    }
    if (quoteBaseBig > spec.maxEthWei) {
      return fail(
        `${assetSpec.symbol} amount exceeds the ${spec.label} limit of ${formatGroupedDecimal(spec.maxEth)} ${assetSpec.symbol} per swap.`,
        "ethAmount",
      );
    }
  } else {
    const baseInput =
      offer.tokenBaseUnits !== undefined
        ? offer.tokenBaseUnits
        : offer.token_base_units !== undefined
          ? offer.token_base_units
          : offer.token_amount;
    const decInput =
      offer.tokenAmount !== undefined
        ? offer.tokenAmount
        : offer.quoteAmount !== undefined
          ? offer.quoteAmount
          : offer.quote_amount;
    const tokenRe = assetSpec.decimals > 6 ? TOKEN_UNITS_18_RE : TOKEN_UNITS_6_RE;
    if (baseInput !== undefined && baseInput !== null && String(baseInput).trim() !== "") {
      const s = String(baseInput).trim();
      if (!tokenRe.test(s)) {
        return fail(
          `${assetSpec.symbol} base units must be a positive integer (use tokenAmount or quoteAmount for decimals).`,
          "tokenAmount",
        );
      }
      quoteBaseBig = BigInt(s);
    } else if (decInput !== undefined && decInput !== null && String(decInput).trim() !== "") {
      quoteBaseBig = decimalToInt(String(decInput).trim(), assetSpec.decimals);
      if (quoteBaseBig === null || quoteBaseBig <= 0n) {
        return fail(
          `Enter a positive ${assetSpec.symbol} amount with up to ${assetSpec.decimals} decimals (e.g. 10 or 12.5).`,
          "tokenAmount",
        );
      }
    } else {
      return fail(`${assetSpec.symbol} amount is required.`, "tokenAmount");
    }
    if (quoteBaseBig > assetSpec.maxBaseUnits) {
      return fail(
        `${assetSpec.symbol} amount exceeds the ${spec.label} limit of ${formatGroupedDecimal(assetSpec.maxAmount)} ${assetSpec.symbol} per swap.`,
        "tokenAmount",
      );
    }
  }

  // Bob's Parano1d NOID payout address
  const rawBobNoid = offer.bobNoid !== undefined ? offer.bobNoid : offer.bob_noid;
  const bobNoid = typeof rawBobNoid === "string" ? rawBobNoid.trim() : "";
  if (!bobNoid) return fail("Bob's Parano1d NOID payout address (o1...) is required.", "bobNoid");
  const bobNoidErr = noidAddressProblem(bobNoid);
  if (bobNoidErr) return fail(`Bob's NOID address: ${bobNoidErr}.`, "bobNoid");

  // Bob's Ethereum swap address
  const rawBobEth = offer.bobEth !== undefined ? offer.bobEth : offer.bob_eth;
  const bobEth = typeof rawBobEth === "string" ? rawBobEth.trim() : "";
  if (!bobEth) return fail("Bob's Ethereum address (0x...) is required.", "bobEth");
  const bobEthErr = ethAddressProblem(bobEth);
  if (bobEthErr) return fail(`Bob's Ethereum address ${bobEthErr}.`, "bobEth");

  if (bobEth.toLowerCase() === ZERO_ETH_ADDRESS) {
    return fail("Bob's Ethereum address cannot be the zero address.", "bobEth");
  }
  if (bobEth.toLowerCase() === contract.toLowerCase()) {
    return fail("Bob's Ethereum address cannot be the HTLC contract address.", "bobEth");
  }
  if (isErc20 && bobEth.toLowerCase() === token.toLowerCase()) {
    return fail("Bob's Ethereum address cannot be the ERC-20 token address.", "bobEth");
  }

  const payload = isErc20
    ? {
        kind: KIND,
        v: 2,
        network,
        asset: assetSpec.asset,
        token,
        contract,
        contract_version: contractVersion,
        noid_micronoid: noidMicroBig.toString(),
        token_amount: quoteBaseBig.toString(),
        bob_noid: bobNoid,
        bob_eth: bobEth,
      }
    : {
        kind: KIND,
        v: 1,
        network,
        contract,
        contract_version: contractVersion,
        noid_micronoid: noidMicroBig.toString(),
        eth_wei: quoteBaseBig.toString(),
        bob_noid: bobNoid,
        bob_eth: bobEth,
      };
  const built = makeCodeFromRaw(payload);
  const check = parseInvitationJson(built.pretty);
  if (!check.ok) return fail(check.error, check.field);

  return {
    ok: true,
    json: built.pretty,
    compactJson: built.compact,
    payload,
  };
}

/**
 * Encodes public offer fields into a desktop-compatible `no1dinv1:` invite code and
 * `no1d-invite://invite?code=...` pre-fill handoff URI. Verifies round-trip decode before returning.
 * @param {object} offer
 */
export function encodeInvite(offer) {
  const built = buildInvitationJson(offer);
  if (!built.ok) return built;
  const encoded = makeCodeFromRaw(built.payload);
  const verified = decodeInvite(encoded.code);
  if (!verified.ok) return { ok: false, error: verified.error, field: verified.field };
  return {
    ok: true,
    code: verified.canonicalCode,
    canonicalCode: verified.canonicalCode,
    contractPinned: verified.contractPinned,
    uri: verified.uri,
    json: built.json,
    raw: verified.raw,
    fields: verified.fields,
    rate: verified.rate,
    checks: verified.checks,
  };
}

/**
 * Builds a `no1d-invite://invite?code=<encoded>` desktop pre-fill handoff URI from a valid,
 * pinned-contract `no1dinv1:` code. Pre-fill only: identical to pasting the code in the desktop program.
 * Always rebuilds from `canonicalCode` and refuses unpinned contracts.
 * @param {string} code
 * @returns {{ok:true, uri:string, code:string, canonicalCode:string}|{ok:false, error:string, code?:string}}
 */
export function buildInviteUri(code) {
  if (typeof code !== "string") {
    return { ok: false, error: "Invite code must be a string." };
  }
  const trimmed = code.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
  if (!trimmed.startsWith(CODE_PREFIX)) {
    return { ok: false, error: "Invite URI requires a valid no1dinv1: code." };
  }
  const decoded = decodeInvite(trimmed);
  if (!decoded.ok) return { ok: false, code: decoded.code, error: decoded.error };
  const pinnedCheck = requirePinnedContract(decoded);
  if (!pinnedCheck.ok) return pinnedCheck;
  const uri = `${URI_PREFIX}${encodeURIComponent(decoded.canonicalCode)}`;
  if (utf8ByteLength(uri) > MAX_CODE_CHARS) {
    return { ok: false, code: "TOO_LARGE", error: `Invite URI exceeds the ${MAX_CODE_CHARS}-byte limit.` };
  }
  return {
    ok: true,
    code: decoded.canonicalCode,
    canonicalCode: decoded.canonicalCode,
    uri,
  };
}

/**
 * Parses and validates a `no1d-invite://invite?code=<encoded>` URI, returning the decoded invite.
 * Enforces the same size cap (MAX_CODE_CHARS) and strict refusal rules as `no1dinv1:` paste:
 * rejects unexpected schemes, hosts, paths, credentials, ports, fragments, or extra query parameters.
 * @param {string} uri
 */
export function parseInviteUri(uri) {
  const fail = (error, code = "INVALID_URI") => ({ ok: false, code, error });
  if (typeof uri !== "string") return fail("Invite URI must be text.");
  const trimmed = uri.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
  if (!trimmed) return fail("Invite URI is empty.");
  if (utf8ByteLength(trimmed) > MAX_CODE_CHARS) {
    return fail(`Invite URI is too large (limit is ${MAX_CODE_CHARS} bytes).`, "TOO_LARGE");
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return fail("Not a valid no1d-invite://invite URI.");
  }
  if (parsed.protocol !== URI_SCHEME) {
    return fail("Invite URI must use the no1d-invite:// scheme.");
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== "invite" || (parsed.pathname !== "" && parsed.pathname !== "/")) {
    return fail("Invite URI must target no1d-invite://invite?code=...");
  }
  if (parsed.username !== "" || parsed.password !== "" || parsed.port !== "" || parsed.hash !== "") {
    return fail("Invite URI cannot include credentials, a port, or a fragment.");
  }
  const paramKeys = [...parsed.searchParams.keys()];
  if (paramKeys.length !== 1 || paramKeys[0] !== "code") {
    return fail("Invite URI must contain only the single ?code= parameter.");
  }
  const code = parsed.searchParams.get("code");
  if (!code || !code.startsWith(CODE_PREFIX)) {
    return fail("Invite URI ?code= parameter must be a valid no1dinv1: code.");
  }
  const decoded = decodeInvite(code);
  if (!decoded.ok) return decoded;
  return {
    ...decoded,
    source: "uri",
    uri: chainOfFields(decoded.fields) === "ethereum" && decoded.contractPinned ? `${URI_PREFIX}${encodeURIComponent(decoded.canonicalCode)}` : null,
  };
}

/**
 * Unified inspector entry point: accepts a `no1dinv1:` code, a `no1d-invite://invite?code=...` URI,
 * or raw 9-key invitation JSON.
 * @param {string} input
 */
export function inspectInput(input) {
  if (typeof input !== "string") {
    return { ok: false, code: "DAMAGED", error: "Paste a no1dinv1: code or no1d-invite:// URI." };
  }
  const trimmed = input.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
  if (trimmed.toLowerCase().startsWith("no1d-invite:")) {
    return parseInviteUri(trimmed);
  }
  return decodeInvite(input);
}
