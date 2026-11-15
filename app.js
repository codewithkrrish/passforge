// PassForge app — DOM wiring only. All generation lives in js/engine.js
// and uses crypto.getRandomValues; nothing here touches the built-in PRNG.
import {
  WORDLIST_SIZE,
  buildCharset,
  clampLength,
  crackTimeSeconds,
  entropyBits,
  formatBits,
  formatCrackTime,
  generateBulk,
  generatePassphrase,
  generatePassword,
  generatePronounceable,
  historyAsText,
  historyFilename,
  pronounceableEntropyBits,
  strengthLabel,
  strengthScore,
} from "./js/engine.js";

const $ = (id) => document.getElementById(id);

const MAX_HISTORY = 50;

const state = {
  mode: "password", // "password" | "passphrase"
  current: null, // { value, kind, detail, bits }
  history: [],
  bulk: [],
};

let toastTimer = null;

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

async function copyText(text, label) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
    } else if (typeof document.execCommand === "function") {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (!ok) throw new Error("execCommand copy returned false");
    } else {
      throw new Error("no clipboard API available");
    }
    toast(label ? `Copied ${label}` : "Copied");
    return true;
  } catch (err) {
    toast("Copy failed — select the text and copy it manually");
    return false;
  }
}

function flashCopied(button, originalText) {
  button.textContent = "Copied";
  setTimeout(() => { button.textContent = originalText; }, 1400);
}

// --- Settings -----------------------------------------------------------

function passwordOptions() {
  return {
    lower: $("chk-lower").checked,
    upper: $("chk-upper").checked,
    numbers: $("chk-numbers").checked,
    symbols: $("chk-symbols").checked,
    symbolSet: $("symbol-set").value,
    excludeSimilar: $("chk-similar").checked,
  };
}

function passphraseOptions() {
  return {
    words: Number($("words-number").value),
    separator: $("separator-select").value,
    capitalise: $("chk-capitalise").checked,
    trailingNumber: $("chk-trailing").checked,
  };
}

function currentLength() {
  return clampLength(Number($("length-number").value));
}

function syncLengthInputs(value) {
  const len = clampLength(value);
  $("length-range").value = String(len);
  $("length-number").value = String(len);
  $("length-value").textContent = String(len);
  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.length) === len);
  });
  updateCharsetNote();
}

function syncWordInputs(value) {
  const n = Math.min(8, Math.max(3, Math.floor(Number(value)) || 4));
  $("words-range").value = String(n);
  $("words-number").value = String(n);
  $("words-value").textContent = String(n);
}

function updateCharsetNote() {
  const note = $("charset-note");
  const style = $("style-select").value;
  if (state.mode === "passphrase") {
    note.innerHTML = `Wordlist: <strong>${WORDLIST_SIZE.toLocaleString("en-US")} common words</strong> — each word adds ${Math.log2(WORDLIST_SIZE).toFixed(1)} bits`;
    return;
  }
  if (style === "pronounceable") {
    note.textContent = "Pronounceable mode — built from random syllables, so it reads like a word. Entropy is estimated from the syllable choices.";
    return;
  }
  const charset = buildCharset(passwordOptions());
  const len = currentLength();
  const bits = entropyBits(charset.length, len);
  note.innerHTML = charset.length === 0
    ? "No character sets selected — turn at least one on."
    : `Character pool: <strong>${charset.length} characters</strong> · ${formatBits(bits)} at ${len} characters`;
}

// --- Generation ---------------------------------------------------------

function generateCurrent() {
  let result;
  if (state.mode === "passphrase") {
    const opts = passphraseOptions();
    const { passphrase, entropyBits: bits } = generatePassphrase(opts);
    result = {
      value: passphrase,
      kind: "Passphrase",
      detail: `${opts.words} words${opts.trailingNumber ? " + number" : ""}`,
      bits,
    };
  } else if ($("style-select").value === "pronounceable") {
    const len = currentLength();
    const { password, syllables } = generatePronounceable(len, { addNumber: $("chk-add-number").checked });
    result = {
      value: password,
      kind: "Pronounceable",
      detail: `${len} chars, ${syllables} syllables`,
      bits: pronounceableEntropyBits(syllables),
    };
  } else {
    const options = passwordOptions();
    const charset = buildCharset(options);
    if (charset.length === 0) {
      $("chk-lower").checked = true;
      toast("At least one character set must stay on — lowercase re-enabled");
      return generateCurrent();
    }
    const len = currentLength();
    const value = generatePassword(len, charset, options);
    result = {
      value,
      kind: "Password",
      detail: `${len} chars, ${charset.length}-char pool`,
      bits: entropyBits(charset.length, len),
    };
  }
  state.current = result;
  renderOutput(result);
  pushHistory(result);
  return result;
}

function renderOutput(result) {
  const out = $("password-output");
  out.textContent = result.value;
  out.classList.remove("placeholder");

  const label = strengthLabel(result.bits);
  const labelEl = $("strength-label");
  labelEl.textContent = label;
  labelEl.className = `strength-label ${label.toLowerCase().replace(" ", "-")}`;
  $("entropy-value").textContent = `${formatBits(result.bits)} of entropy`;
  const fill = $("strength-fill");
  fill.style.width = `${strengthScore(result.bits)}%`;
  fill.className = `strength-fill ${label.toLowerCase().replace(" ", "-")}`;
  const meter = $("strength-meter");
  meter.setAttribute("aria-valuenow", String(strengthScore(result.bits)));
  meter.setAttribute("aria-valuetext", `${label}, ${formatBits(result.bits)}`);
  $("crack-value").textContent = formatCrackTime(crackTimeSeconds(result.bits));
  $("strength-block").hidden = false;
}

// --- History ------------------------------------------------------------

function pushHistory(result) {
  state.history.unshift({
    value: result.value,
    kind: result.kind,
    detail: result.detail,
    time: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
  });
  if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY;
  renderHistory();
}

function renderHistory() {
  const list = $("history-list");
  list.innerHTML = "";
  for (const entry of state.history) {
    const li = document.createElement("li");
    const value = document.createElement("span");
    value.className = "value";
    value.textContent = entry.value;
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = `${entry.kind} · ${entry.time}`;
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "mini-copy";
    copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", async () => {
      if (await copyText(entry.value)) flashCopied(copyBtn, "Copy");
    });
    li.append(value, meta, copyBtn);
    list.appendChild(li);
  }
  $("history-empty").hidden = state.history.length > 0;
  $("btn-download-history").disabled = state.history.length === 0;
  $("btn-clear-history").disabled = state.history.length === 0;
}

function clearHistory() {
  state.history = [];
  renderHistory();
  toast("History cleared");
}

function downloadHistory() {
  if (state.history.length === 0) return null;
  const text = historyAsText(state.history);
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = historyFilename();
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("History downloaded");
  return text;
}

// --- Bulk ---------------------------------------------------------------

function generateBulkList() {
  let values;
  if (state.mode === "passphrase") {
    const opts = passphraseOptions();
    values = [];
    for (let i = 0; i < Number($("bulk-count").value); i++) {
      values.push(generatePassphrase(opts).passphrase);
    }
  } else if ($("style-select").value === "pronounceable") {
    values = [];
    for (let i = 0; i < Number($("bulk-count").value); i++) {
      values.push(generatePronounceable(currentLength(), { addNumber: $("chk-add-number").checked }).password);
    }
  } else {
    const options = passwordOptions();
    const charset = buildCharset(options);
    if (charset.length === 0) {
      $("chk-lower").checked = true;
      toast("At least one character set must stay on — lowercase re-enabled");
      return generateBulkList();
    }
    values = generateBulk(Number($("bulk-count").value), currentLength(), charset, options);
  }
  state.bulk = values;
  const list = $("bulk-list");
  list.innerHTML = "";
  for (const value of values) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.className = "value";
    span.textContent = value;
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "mini-copy";
    copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", async () => {
      if (await copyText(value)) flashCopied(copyBtn, "Copy");
    });
    li.append(span, copyBtn);
    list.appendChild(li);
  }
  $("btn-copy-all").disabled = false;
  toast(`${values.length} passwords generated`);
  return values;
}

async function copyAllBulk() {
  if (state.bulk.length === 0) return false;
  return copyText(state.bulk.join("\n"), `${state.bulk.length} passwords`);
}

// --- Mode switching -----------------------------------------------------

function setMode(mode) {
  state.mode = mode;
  const isPass = mode === "password";
  $("tab-password").classList.toggle("active", isPass);
  $("tab-passphrase").classList.toggle("active", !isPass);
  $("tab-password").setAttribute("aria-selected", String(isPass));
  $("tab-passphrase").setAttribute("aria-selected", String(!isPass));
  $("panel-password").hidden = !isPass;
  $("panel-passphrase").hidden = isPass;
  updateCharsetNote();
}

// --- Init ---------------------------------------------------------------

function init() {
  // Length controls
  $("length-range").addEventListener("input", (e) => syncLengthInputs(e.target.value));
  $("length-number").addEventListener("change", (e) => syncLengthInputs(e.target.value));
  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => syncLengthInputs(Number(btn.dataset.length)));
  });

  // Word-count controls
  $("words-range").addEventListener("input", (e) => syncWordInputs(e.target.value));
  $("words-number").addEventListener("change", (e) => syncWordInputs(e.target.value));

  // Charset toggles
  ["chk-lower", "chk-upper", "chk-numbers", "chk-symbols", "chk-similar"].forEach((id) => {
    $(id).addEventListener("change", () => {
      $("symbol-set-field").style.opacity = $("chk-symbols").checked ? "1" : "0.45";
      updateCharsetNote();
    });
  });
  $("symbol-set").addEventListener("change", updateCharsetNote);

  // Style
  $("style-select").addEventListener("change", () => {
    const pronounceable = $("style-select").value === "pronounceable";
    $("pronounceable-field").hidden = !pronounceable;
    $("style-note").textContent = pronounceable
      ? "Syllable-based, so it is easier to read and type — but weaker than random characters at the same length."
      : "Fully random. At least one character from each selected set is guaranteed.";
    ["chk-lower", "chk-upper", "chk-numbers", "chk-symbols"].forEach((id) => { $(id).disabled = pronounceable; });
    $("symbol-set").disabled = pronounceable;
    $("chk-similar").disabled = pronounceable;
    updateCharsetNote();
  });

  // Passphrase options re-render the note only (generation happens on demand)
  ["separator-select", "chk-capitalise", "chk-trailing"].forEach((id) => {
    $(id).addEventListener("change", updateCharsetNote);
  });

  // Mode tabs
  $("tab-password").addEventListener("click", () => setMode("password"));
  $("tab-passphrase").addEventListener("click", () => setMode("passphrase"));

  // Actions
  $("btn-generate").addEventListener("click", generateCurrent);
  $("btn-regenerate").addEventListener("click", generateCurrent);
  $("btn-copy").addEventListener("click", async (e) => {
    // Capture the button now: after the await, e.currentTarget is null
    // (the event has finished dispatching by then).
    const btn = e.currentTarget;
    if (state.current && await copyText(state.current.value)) flashCopied(btn, "Copy");
  });
  $("btn-bulk").addEventListener("click", generateBulkList);
  $("btn-copy-all").addEventListener("click", copyAllBulk);
  $("btn-clear-history").addEventListener("click", clearHistory);
  $("btn-download-history").addEventListener("click", downloadHistory);

  // Ctrl+Enter generates anywhere on the page.
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      generateCurrent();
    }
  });

  updateCharsetNote();
  generateCurrent(); // forge one immediately so the tool is useful on arrival
}

if (typeof document !== "undefined") init();

export {
  generateCurrent,
  generateBulkList,
  copyAllBulk,
  copyText,
  clearHistory,
  downloadHistory,
  setMode,
  syncLengthInputs,
  syncWordInputs,
  updateCharsetNote,
  getState,
};

function getState() {
  return {
    mode: state.mode,
    current: state.current,
    historyCount: state.history.length,
    history: state.history.map((h) => ({ ...h })),
    bulk: state.bulk.slice(),
    outputText: $("password-output") ? $("password-output").textContent : "",
    strengthLabel: $("strength-label") ? $("strength-label").textContent : "",
    entropyText: $("entropy-value") ? $("entropy-value").textContent : "",
    crackText: $("crack-value") ? $("crack-value").textContent : "",
    charsetNote: $("charset-note") ? $("charset-note").textContent : "",
  };
}
