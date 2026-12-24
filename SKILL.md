---
name: rn-arabic-rtl
description: Find and fix Arabic and right-to-left (RTL) bugs in React Native and Expo apps. Use when adding Arabic, Hebrew, Persian or Urdu to an app, checking an app before an Arabic release, or fixing symptoms such as a layout that does not flip, arrows pointing the wrong way, "$US" in prices, wrong Arabic plurals, or a direction that only changes after a restart.
---

# Arabic and RTL for React Native

Start with the checker. It finds the mechanical bugs, so you can spend your attention on the ones that need judgement.

## 1. Run the checker

The script is in `scripts/` next to this file. Run it on the app folder (the one with `package.json`):

```bash
node <this skill's folder>/scripts/rtl-check.mjs <app folder>
```

It needs Node 21 or later, only reads files, and has no dependencies. Exit code 0 means no errors, 1 means errors were found, 2 means it could not run. Add `--json` for structured output.

## 2. Judge each finding before changing code

Read the code around every finding. The checker matches patterns and can be wrong. [references/rules.md](references/rules.md) explains each rule and when the code is correct as it is.

First find out how the app handles direction, because the right fix depends on it:

- **Native mirroring** (most apps): calls `I18nManager.forceRTL(true)` for Arabic and reloads. React Native mirrors rows and left/right styles. Extra `isRTL ? … : …` on layout flips it back.
- **Mirroring in JS**: calls `allowRTL(false)` and flips styles by hand. There, `isRTL ? 'row-reverse' : 'row'` is correct. Do not mix the two.

If code must stay left-to-right (OTP boxes, keypads, QR codes, media controls), keep it and add `// rtl-ok: <reason>`.

Tell the user what you found and what you plan to change. Do not switch an app from one approach to the other unless they ask.

## 3. Fix in this order

1. **Setup**: `rtl-disabled`, `no-reload`. Nothing else can be tested until these work.
2. **Shared components**: mirror icons once in the shared `Icon`, not on each screen.
3. **Screens**: what is left.
4. **Text**: plurals, currency, digits.

Run the checker again after the fixes.

## 4. Check what the script cannot see

- **Card, phone and order numbers in Arabic text** can be reordered on screen. Wrap them in Unicode isolates: `\u2066${value}\u2069`.
- **Digits typed on an Arabic keyboard** arrive as `٠-٩`, and `Number('١٢')` is `NaN`. Convert them before validating.
- **Alerts shown right after a language change**: `t` from `useTranslation()` still has the old language inside that handler. Use `i18n.t`.
- **Launch**: apply the saved direction before the first screen shows. The phone's language may have changed since the last run.
- **Letter spacing** can pull joined Arabic letters apart. Look at headings and buttons on a device.
- **Arabic copy**: list new or changed Arabic strings for the user to review. Do not present your own translations as checked by a native speaker.

## 5. Ask for a device check

A clean report does not prove the app looks right. Give the user this list, or run it yourself if you can drive a simulator:

- [ ] Switch English → Arabic: the text and the layout both change
- [ ] Close the app fully and reopen it: still right-to-left
- [ ] Back arrows point right
- [ ] Prices, dates and counts of 0, 1, 2, 3, 11 and 100 read correctly
- [ ] Switch back to English: everything returns to normal
- [ ] Repeat on a release build, where the reload works differently

Say plainly which of these were tested and which were not.
