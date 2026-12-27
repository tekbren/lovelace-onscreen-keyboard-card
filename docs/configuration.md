# Configuration

Settings belong to one browser, so they are kept in that browser's `localStorage`. Set them once from the developer
console (or your kiosk's start-up script) and reload.

## On or off

```js
localStorage.setItem("lovelace-osk", "on");   // or "off"; remove the item for the automatic choice
```

## Size and layout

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

`numericRows` replaces the number layout the same way. Special keys: `⇧` shift, `⌫` delete, `⏎` Enter, `SPACE`,
`123` numbers, `ABC` letters. Anything else is typed as written. A value that does not fit is ignored.

## Fields

Date, time, checkbox, slider, file and button inputs are left alone.
