# rn-arabic-rtl

A free [Claude Code](https://claude.com/claude-code) skill that finds and fixes Arabic and right-to-left bugs in React Native and Expo apps.

It comes with a checker you can also run on its own, without Claude:

```text
$ node scripts/rtl-check.mjs ~/my-app

ERROR src/i18n/locales/ar/shop.json:34 (plural-polyfill)
  Hermes on iOS has no Intl.PluralRules, so i18next only uses "one" and "other" there.
  Fix: Import @formatjs/intl-pluralrules/polyfill.js and its en and ar locale data before i18next starts.

1 error, 0 warnings in 135 files.
```

That is a real bug it finds in an older version of my own shop app.

## Install

```bash
git clone https://github.com/youdevgomaa/rn-arabic-rtl.git ~/.claude/skills/rn-arabic-rtl
```

Then, in your app folder, ask Claude Code to "check this app for Arabic RTL bugs", or type `/rn-arabic-rtl`.

To update: `git -C ~/.claude/skills/rn-arabic-rtl pull`

## What it finds

| Rule | Bug |
|---|---|
| `rtl-disabled` | RTL is turned off in the Expo config |
| `no-reload` | `forceRTL` is called, but nothing reloads the app |
| `unmirrored-icon` | Arrows and chevrons that never mirror, so they are wrong in Arabic or in English |
| `plural-polyfill` | Arabic plurals that break on iOS |
| `arabic-plurals` | Missing Arabic plural forms: there are six, not two |
| `double-flip` | `isRTL ? 'row-reverse' : 'row'`, which undoes the mirroring |
| `physical-style` | `marginLeft` and friends in apps that also run on web |
| `fixed-translate-x` | Movements that ignore direction |
| `currency-symbol` | Prices that show `$US` |

Each one is explained in [references/rules.md](references/rules.md), including when to leave the code as it is.

Claude also gets a list of things a script cannot see: card numbers in Arabic text, Arabic keyboard digits, stale translations after a language change, and what to test on a device.

## Good to know

- **It can be wrong.** It matches patterns and does not run your app. Silence a finding with `// rtl-ok: reason`.
- **It only reads files.** No dependencies, no network. Needs Node 21 or later. Files over 1 MB are skipped, and it tells you which.
- **Tested on** 13 React Native apps, all mine or ones I worked on. Rules follow the React Native 0.88 source.
- **Works best with** i18next and JSON translation files. Hebrew, Persian and Urdu get the layout rules, but the plural and currency rules are Arabic only.

Found a false alarm? Open an issue with the line of code.

## Related

- [expo-rtl-kit](https://github.com/youdevgomaa/expo-rtl-kit): small helpers for direction, icons, digits and currency
- [rn-starter-kit-lite](https://github.com/youdevgomaa/rn-starter-kit-lite): free Expo + Supabase starter
- [Live demo](https://youdevgomaa.github.io/midnight-lime-demo/): 52 React Native screens with Arabic RTL already done. Source code of all three kits: [$2.50 on Gumroad](https://yoyogomaa.gumroad.com/l/lsqpkn)

## Development

```bash
npm test
```

MIT
