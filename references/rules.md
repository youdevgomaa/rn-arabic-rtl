# Rules

What each rule means, how to fix it, and when to leave the code alone. Claims about React Native come from reading the 0.88.2 source. Other versions may differ.

To silence one finding, add `rtl-ok: reason` in a comment on its line or the line above.

## Errors

### `rtl-disabled`
`supportsRTL: false` in `app.json` or `app.config.*`. The app cannot switch to right-to-left. Set it to `true` in the `expo-localization` plugin and make a new native build: a JS update is not enough.

### `no-reload`
`forceRTL()` stores a setting that native code reads at startup, so the layout stays the same until the app reloads.

```ts
if (__DEV__) DevSettings.reload();
else await Updates.reloadAsync();
```

**Leave it** if the app asks users to restart by hand. Silent when every `forceRTL` call passes `false`, because the app then mirrors in JS.

### `unmirrored-icon`
A left/right arrow or chevron drawn straight from an icon library, in a file that never looks at direction. Icons do not mirror by themselves, so the arrow is wrong in one of the two directions.

Check which one first. In an app built Arabic-first, a back button may use `arrow-forward`: right in Arabic, wrong in English. Change it to `arrow-back` before mirroring, or you break the Arabic side.

```tsx
<Feather name={name} style={isRtl && isDirectional(name) ? { transform: [{ scaleX: -1 }] } : undefined} />
```

Mirror arrows, chevrons, "send" and "log out". Do not mirror logos, check marks or play buttons.

**Leave it** if the arrow means a real direction, such as a map or a game control.

### `plural-polyfill`
Hermes on iOS has no `Intl.PluralRules`. Without it, i18next only picks `one` or `other`, so Arabic shows "٣ منتج" instead of "٣ منتجات". Import this before i18next starts:

```ts
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-pluralrules/locale-data/en.js';
import '@formatjs/intl-pluralrules/locale-data/ar.js';
```

Seen on Expo SDK 58. If your version has `Intl.PluralRules`, the polyfill does nothing.

### `invalid-json`
An Arabic translation file could not be parsed, so its plurals were not checked.

## Warnings

### `double-flip`
React Native already mirrors this, and the code mirrors it again, which puts it back.

```tsx
flexDirection: isRTL ? 'row-reverse' : 'row'   // stays left-to-right in Arabic
flexDirection: 'row'                           // mirrors

textAlign: isRTL ? 'right' : 'left'            // on <Text>, 'right' means left in RTL
textAlign: 'left'                              // mirrors on iOS and Android
textAlign: 'start'                             // mirrors on web too (React Native 0.88)
```

**Leave it** when:
- The row must stay left-to-right: OTP boxes, keypads, QR codes.
- The style is for a `TextInput`. On Android it does not swap left and right, so choosing by hand is right. The checker skips styles whose name or tag contains "input", but can miss others.

### `physical-style`
Only checked when the app uses `react-native-web`. On iOS and Android, React Native swaps `left`/`right` in margin, padding, border, radius and position by default. On web it does not.

Use `marginStart`, `paddingEnd`, `borderTopStartRadius`, `start` and `end`. Matching pairs such as `left: 0, right: 0` are not reported.

### `fixed-translate-x`
Transforms never mirror. A drawer that slides in with `translateX: 300` comes from the same side in both directions. Use `isRtl ? -300 : 300`.

**Leave it** for effects with no direction, such as a shake. Animated values and `interpolate` are not checked, so look at those yourself.

### `arabic-plurals`
i18next picks from `zero`, `one`, `two`, `few` (3–10), `many` (11–99) and `other` in Arabic. A missing form falls back to `other`, which reads as a grammar mistake. `zero` is optional and only listed when another form is missing too.

Only JSON files are checked: a file named `ar.json` or `ar-*.json`, or any JSON inside an `ar` folder. Translations in `.ts` files are not read.

### `currency-symbol`
`Intl.NumberFormat('ar-EG', { style: 'currency', currency: 'USD' })` returns `US$`. Inside right-to-left text it shows as `$US`. Replace it after formatting:

```ts
formatter.format(amount).replace(/US\$/g, '$');
```
