// PassForge engine — pure logic, no DOM, no non-crypto randomness.
// Every random choice goes through crypto.getRandomValues (Web Crypto),
// with rejection sampling so there is no modulo bias.
// This module is imported by app.js and by the Node test harness.

import { WORDLIST, WORDLIST_SIZE } from "./wordlist.js";

export { WORDLIST_SIZE };

export const SITE_URL = "https://passforge-tool.vercel.app/";
export const REPO_URL = "https://github.com/codewithkrrish/passforge";
export const INSTAGRAM_URL = "https://www.instagram.com/krrishx.ai";

// Offline guessing rate the crack-time estimate assumes (guesses/second).
export const GUESSES_PER_SECOND = 1e10;

export const LOWERCASE = "abcdefghijklmnopqrstuvwxyz";
export const UPPERCASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const NUMBERS = "0123456789";
export const SYMBOLS_BASIC = "!@#$%^&*";
export const SYMBOLS_EXTENDED = "!@#$%^&*()-_=+[]{};:,.<>?/~`";
// Characters people commonly misread: zero / capital O / one / lowercase L /
// capital I. "Exclude similar" strips exactly these.
export const SIMILAR_CHARS = "0O1lI";

export const MIN_LENGTH = 8;
export const MAX_LENGTH = 128;
export const DEFAULT_LENGTH = 16;

export const MIN_WORDS = 3;
export const MAX_WORDS = 8;
export const DEFAULT_WORDS = 4;

export const SEPARATORS = {
  space: " ",
  hyphen: "-",
  dot: ".",
  underscore: "_",
  digit: null, // a fresh random digit between every pair of words
};

export const BULK_COUNTS = [5, 10];

// --- Secure randomness -------------------------------------------------

/** The Web Crypto object, or null where it is unavailable. */
export function getCrypto() {
  if (typeof globalThis !== "undefined" && globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    return globalThis.crypto;
  }
  return null;
}

/**
 * Uniform random integer in [0, max). Rejection sampling on a Uint32 so
 * the result has no modulo bias. Throws if crypto is unavailable or max
 * is out of range. `rand` is injectable for tests only — production code
 * always passes the real crypto-backed sampler.
 */
export function secureRandomInt(max, rand) {
  if (!Number.isInteger(max) || max < 1 || max > 0xffffffff) {
    throw new RangeError(`secureRandomInt: max must be an integer in [1, 2^32), got ${max}`);
  }
  const sample = rand || defaultRandomUint32;
  const range = 0x100000000;
  const limit = range - (range % max);
  let value;
  do {
    value = sample();
  } while (value >= limit);
  return value % max;
}

function defaultRandomUint32() {
  const cryptoObj = getCrypto();
  if (!cryptoObj) throw new Error("Web Crypto (crypto.getRandomValues) is not available in this environment.");
  const buf = new Uint32Array(1);
  cryptoObj.getRandomValues(buf);
  return buf[0];
}

/** Fisher-Yates shuffle driven by the same secure sampler. */
export function secureShuffle(array, rand) {
  const out = array.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1, rand);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// --- Charset building --------------------------------------------------

/**
 * Build the character pool from the user's toggles.
 * options: { lower, upper, numbers, symbols, symbolSet: "basic"|"extended",
 *            excludeSimilar }
 * Returns "" when every set is off (the UI re-enables lowercase in that case).
 */
export function buildCharset(options) {
  let pool = "";
  if (options.lower) pool += LOWERCASE;
  if (options.upper) pool += UPPERCASE;
  if (options.numbers) pool += NUMBERS;
  if (options.symbols) pool += options.symbolSet === "extended" ? SYMBOLS_EXTENDED : SYMBOLS_BASIC;
  if (options.excludeSimilar) {
    pool = [...pool].filter((ch) => !SIMILAR_CHARS.includes(ch)).join("");
  }
  return [...new Set(pool)].join("");
}

/** The individual sets that are switched on, for the "one of each" guarantee. */
export function activeSets(options) {
  const sets = [];
  if (options.lower) sets.push(options.excludeSimilar ? stripSimilar(LOWERCASE) : LOWERCASE);
  if (options.upper) sets.push(options.excludeSimilar ? stripSimilar(UPPERCASE) : UPPERCASE);
  if (options.numbers) sets.push(options.excludeSimilar ? stripSimilar(NUMBERS) : NUMBERS);
  if (options.symbols) {
    const syms = options.symbolSet === "extended" ? SYMBOLS_EXTENDED : SYMBOLS_BASIC;
    sets.push(options.excludeSimilar ? stripSimilar(syms) : syms);
  }
  return sets.filter((s) => s.length > 0);
}

export function stripSimilar(chars) {
  return [...chars].filter((ch) => !SIMILAR_CHARS.includes(ch)).join("");
}

export function clampLength(n) {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v)) return DEFAULT_LENGTH;
  return Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, v));
}

// --- Random passwords --------------------------------------------------

/**
 * Generate a password of exactly `length` characters from `charset`.
 * Guarantees at least one character from every enabled set (when the
 * length allows it), then fills the rest from the full pool and shuffles.
 * `rand` is the injectable sampler (tests only).
 */
export function generatePassword(length, charset, options = {}, rand) {
  const len = clampLength(length);
  if (!charset || charset.length === 0) throw new Error("generatePassword: empty character set.");
  const sets = activeSets(options);
  const chars = [];
  // One guaranteed character from each enabled set (only if it fits).
  for (const set of sets) {
    if (chars.length < len) chars.push(set[secureRandomInt(set.length, rand)]);
  }
  while (chars.length < len) {
    chars.push(charset[secureRandomInt(charset.length, rand)]);
  }
  return secureShuffle(chars, rand).join("");
}

/** Generate `count` independent passwords. */
export function generateBulk(count, length, charset, options = {}, rand) {
  const n = Math.min(10, Math.max(1, Math.floor(count) || 1));
  const out = [];
  for (let i = 0; i < n; i++) out.push(generatePassword(length, charset, options, rand));
  return out;
}

// --- Pronounceable passwords -------------------------------------------

// Syllable building blocks. A syllable is one onset + one vowel (+ optional
// coda). The pool is deliberately small so results stay readable.
export const ONSETS = [
  "b", "c", "d", "f", "g", "h", "j", "k", "l", "m", "n", "p", "r", "s", "t",
  "v", "w", "z", "br", "ch", "cl", "cr", "dr", "fl", "fr", "gl", "gr", "pl",
  "pr", "sh", "sl", "sn", "sp", "st", "sw", "th", "tr", "tw", "qu",
];
export const VOWELS = ["a", "e", "i", "o", "u", "ai", "ea", "ee", "oa", "oo"];
export const CODAS = ["", "", "", "b", "d", "g", "k", "l", "m", "n", "p", "r", "s", "t", "x", "z"];

/** Number of distinct syllables the pronounceable generator can produce. */
export const SYLLABLE_POOL_SIZE = ONSETS.length * VOWELS.length * CODAS.length;

function randomSyllable(rand) {
  const onset = ONSETS[secureRandomInt(ONSETS.length, rand)];
  const vowel = VOWELS[secureRandomInt(VOWELS.length, rand)];
  const coda = CODAS[secureRandomInt(CODAS.length, rand)];
  return onset + vowel + coda;
}

/**
 * Generate a pronounceable password of exactly `length` characters.
 * Builds syllables until the target length is reached, then trims.
 * options: { addNumber } appends one random digit (length still exact —
 * the digit replaces the last character when it would overflow).
 * Returns { password, syllables } so the caller can compute honest entropy.
 */
export function generatePronounceable(length, options = {}, rand) {
  const len = clampLength(length);
  let built = "";
  let syllables = 0;
  while (built.length < len) {
    built += randomSyllable(rand);
    syllables += 1;
  }
  let password = built.slice(0, len);
  if (options.addNumber) {
    const digit = String(secureRandomInt(10, rand));
    password = password.slice(0, len - 1) + digit;
  }
  // Capitalise the first letter so it reads like a word, not a blob.
  password = password.charAt(0).toUpperCase() + password.slice(1);
  return { password, syllables };
}

/** Honest entropy for a pronounceable password: one pool-sized choice per syllable. */
export function pronounceableEntropyBits(syllables) {
  return syllables * Math.log2(SYLLABLE_POOL_SIZE);
}

// --- Passphrases --------------------------------------------------------

/**
 * Generate a diceware-style passphrase from the embedded wordlist.
 * options: { words, separator: "space"|"hyphen"|"dot"|"underscore"|"digit",
 *            capitalise, trailingNumber }
 * Returns { passphrase, entropyBits } — capitalisation and the separator
 * choice add no entropy (an attacker who knows the format knows them), so
 * only the word draws and the trailing number count.
 */
export function generatePassphrase(options = {}, wordlist = WORDLIST, rand) {
  const count = Math.min(MAX_WORDS, Math.max(MIN_WORDS, Math.floor(options.words) || DEFAULT_WORDS));
  const words = [];
  for (let i = 0; i < count; i++) {
    let w = wordlist[secureRandomInt(wordlist.length, rand)];
    if (options.capitalise) w = w.charAt(0).toUpperCase() + w.slice(1);
    words.push(w);
  }
  let phrase;
  if (options.separator === "digit") {
    const parts = [words[0]];
    for (let i = 1; i < words.length; i++) {
      parts.push(String(secureRandomInt(10, rand)), words[i]);
    }
    phrase = parts.join("");
  } else {
    const sep = SEPARATORS[options.separator] ?? SEPARATORS.space;
    phrase = words.join(sep);
  }
  let entropyBits = count * Math.log2(wordlist.length);
  if (options.trailingNumber) {
    phrase += String(secureRandomInt(10, rand)) + String(secureRandomInt(10, rand));
    entropyBits += Math.log2(100);
  }
  return { passphrase: phrase, entropyBits };
}

/** Entropy of a passphrase with `count` words from a list of `listSize` words. */
export function passphraseEntropyBits(count, listSize = WORDLIST_SIZE) {
  return count * Math.log2(listSize);
}

// --- Strength: entropy, labels, crack time ------------------------------

/** Entropy in bits of a random password: length * log2(charset size). */
export function entropyBits(charsetSize, length) {
  if (!charsetSize || charsetSize < 2 || !length || length < 1) return 0;
  return length * Math.log2(charsetSize);
}

/** Strength label derived from entropy only — never from vibes. */
export function strengthLabel(bits) {
  if (bits < 28) return "Weak";
  if (bits < 50) return "Fair";
  if (bits < 80) return "Strong";
  return "Very strong";
}

/** 0-100 meter value for the strength bar. */
export function strengthScore(bits) {
  return Math.max(0, Math.min(100, Math.round((bits / 128) * 100)));
}

/**
 * Average time to crack by brute force at `guessesPerSecond` (default
 * 10^10, a fast offline attack). Average case = half the keyspace.
 * Returns seconds (Infinity when the number overflows a double).
 */
export function crackTimeSeconds(bits, guessesPerSecond = GUESSES_PER_SECOND) {
  if (bits <= 0) return 0;
  const guesses = Math.pow(2, bits - 1);
  return guesses / guessesPerSecond;
}

/** Human-readable crack time, e.g. "about 3 hours", "≈ 12 thousand years". */
export function formatCrackTime(seconds) {
  if (!Number.isFinite(seconds)) return "effectively uncrackable by brute force";
  if (seconds < 1) return "less than a second";
  if (seconds < 60) return `about ${Math.round(seconds)} second${Math.round(seconds) === 1 ? "" : "s"}`;
  const minutes = seconds / 60;
  if (minutes < 60) return `about ${Math.round(minutes)} minute${Math.round(minutes) === 1 ? "" : "s"}`;
  const hours = minutes / 60;
  if (hours < 48) return `about ${Math.round(hours)} hour${Math.round(hours) === 1 ? "" : "s"}`;
  const days = hours / 24;
  if (days < 365) return `about ${Math.round(days)} day${Math.round(days) === 1 ? "" : "s"}`;
  const years = days / 365.25;
  if (years < 1000) return `about ${formatNumber(Math.round(years))} year${Math.round(years) === 1 ? "" : "s"}`;
  if (years < 1e6) return `about ${formatNumber(Math.round(years / 1000))} thousand years`;
  if (years < 1e9) return `about ${formatNumber(Math.round(years / 1e6))} million years`;
  if (years < 1e12) return `about ${formatNumber(Math.round(years / 1e9))} billion years`;
  return "longer than the age of the universe";
}

export function formatNumber(n) {
  return n.toLocaleString("en-US");
}

export function formatBits(bits) {
  return `${bits < 10 ? bits.toFixed(1) : Math.round(bits)} bits`;
}

// --- History export -----------------------------------------------------

/** Plain-text export of the session history (one password per line). */
export function historyAsText(entries) {
  const stamp = new Date().toISOString().slice(0, 10);
  const lines = [`PassForge session history — ${stamp}`, "Generated locally in your browser. Nothing was uploaded or stored.", ""];
  entries.forEach((entry, i) => {
    lines.push(`${i + 1}. ${entry.value}  (${entry.kind}, ${entry.detail})`);
  });
  return lines.join("\n") + "\n";
}

export function historyFilename() {
  const stamp = new Date().toISOString().slice(0, 10);
  return `passforge-history-${stamp}.txt`;
}
