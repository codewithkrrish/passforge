# PassForge — Free Password Generator

I built PassForge because every password generator I tried either hid how it
worked or gave me a "strength" verdict with no numbers behind it. This one
shows its working: the entropy in bits, the crack-time estimate, and the
assumption that estimate rests on. Nothing it generates ever leaves your
browser — there is no server, no analytics, and no storage at all.

Try it: https://passforge-tool.vercel.app/

Built by krrish — [Instagram @krrishx.ai](https://www.instagram.com/krrishx.ai) · [Source on GitHub](https://github.com/codewithkrrish/passforge)

## What it does

- **Random passwords** — length 8–128 (slider + number input, with quick
  presets), toggles for lowercase, uppercase, numbers and symbols, a basic or
  extended symbol set, and an "exclude similar characters" option (0 O 1 l I).
  At least one character from each selected set is guaranteed.
- **Pronounceable passwords** — syllable-based, so they are easier to read
  and type by hand. Weaker than fully random at the same length, and the
  readout says so.
- **Passphrases** — diceware-style, 3–8 words from an embedded list of 2,048
  common words, with a choice of separator (space, hyphen, dot, underscore,
  or a random digit), optional capitalisation, and an optional trailing
  two-digit number.
- **Honest strength meter** — entropy in bits, computed from the pool size
  and length (or word count for passphrases), a Weak / Fair / Strong / Very
  strong label derived from that entropy, and a crack-time estimate that
  assumes an offline attack at 10^10 guesses per second, average case.
- **Bulk generate** — 5 or 10 passwords at once, each with its own copy
  button, plus copy-all.
- **Session history** — everything generated this session, newest first, with
  copy buttons and a .txt download. History lives only in the page's memory
  and vanishes on refresh.
- **Copy everywhere** — the main password, every bulk row, every history row,
  each with a visible "Copied" confirmation. Ctrl+Enter generates again.

## How it works

All randomness comes from `crypto.getRandomValues` (Web Crypto), with
rejection sampling so there is no modulo bias. `Math.random` is never used
for generation — grep the code if you don't believe me. The pure logic
(charset building, entropy, crack time, passphrase assembly) lives in
`js/engine.js` and is covered by a Node test harness; `app.js` is DOM wiring
only. No build step, no dependencies, no backend.

## Honest limitations

- **The strength meter is an estimate.** It measures the size of the
  keyspace, not your safety. A "Very strong" password can still be stolen by
  phishing, malware, or reuse across sites. Use a password manager; no
  generator replaces one.
- **The crack time is a model, not a promise.** It assumes 10^10 guesses per
  second offline. A slow hash (bcrypt, Argon2) makes real attacks far slower;
  a leaked plaintext database makes them instant. Either way, unique
  passwords per site matter more than any single score.
- **The passphrase list is a compact sample.** It is 2,048 common words
  sampled from the EFF large wordlist, not the full 7,776-word list — so six
  words here (66 bits) are weaker than six words drawn from the full EFF
  list (about 78 bits). Six words is still the sweet spot if you type it
  often.
- **Pronounceable passwords are weaker by design.** Their entropy comes from
  syllable choices, not from the full character pool. Fine for a Wi-Fi
  password you type by hand; not the pick for your email account.
- **History is memory-only by design.** Refresh the tab and it is gone. That
  is a privacy feature, not a bug — copy anything you need into your password
  manager before you close the page.

## Run it locally

Any static server works — for example `npx serve .` — or just open
`index.html` (ES modules need to be served over HTTP, not `file://`).

## Licence

MIT — see [LICENSE](LICENSE).
