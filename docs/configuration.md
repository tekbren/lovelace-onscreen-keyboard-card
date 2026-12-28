# Configuration

Settings belong to one screen: they are kept in that browser's `localStorage`, not in Home Assistant. Clearing the
browser's data, or a kiosk that starts with a fresh profile, loses them; see "Start address" below for that case.

## Settings card

```yaml
type: custom:onscreen-keyboard-card
title: Keyboard        # optional
```

Changes apply at once. The card has no other options: its controls change the screen you are looking at, so one card
on a shared dashboard serves every screen.

## Start address

Add `?keyboard=on`, `?keyboard=off` or `?keyboard=auto` to a dashboard address, for example
`https://<your Home Assistant>/lovelace/0?keyboard=on`. It is stored in the browser and survives moving around Home
Assistant and signing in. In a kiosk's start address it applies at every start, and then wins over a choice made on the
card earlier. A dashboard button that navigates to such an address works too.

## Automatic mode

On when the browser reports touch points or a coarse pointer, and its name is not that of Android, iPhone, iPad or Mac.
A screen whose touch the browser does not report needs **Always on**.

## Size and layout

Keys are made shorter than `keyHeight` where needed to fit the screen. The card covers sizes and capitals. Your own key rows are set from the developer console (or a kiosk's start-up
script), followed by a reload:

```js
localStorage.setItem("lovelace-osk-config", JSON.stringify({
  keyHeight: 60,            // pixels, 20 to 200 (default 74)
  fontSize: 24,             // pixels, 20 to 200 (default 30)
  autoCapitalise: false,    // default: the first letter of an empty field is a capital
  rows: [
    ["q", "w", "e", "r", "t", "z", "u", "i", "o", "p"],
    ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
    ["⇧", "y", "x", "c", "v", "b", "n", "m", "⌫"],
    ["123", ",", "SPACE", ".", "⏎"]
  ]
}));
```

`numericRows` replaces the number layout the same way; keep an `ABC` key in it, or there is no way back to letters.
Special keys: `⇧` shift, `⌫` delete, `⏎` Enter, `SPACE`, `123` numbers, `ABC` letters. Anything else is typed as
written. A value that does not fit is ignored.

The on or off choice is the item `lovelace-osk` (`on` or `off`; absent means automatic).

## Fields

Date, time, checkbox, slider, file and button inputs are left alone. Password, email, web address, telephone and number
fields, and fields that ask for no capitals, never get an automatic capital.
