# On-Screen Keyboard

> **Beta.** Used on one touch kiosk so far; behaviour may change before 1.0.

A dependency-free on-screen keyboard for Home Assistant dashboards on touch screens (wall tablets, kiosk PCs).

![The keyboard open under a text field](screenshot.png)

It is a **dashboard resource**, not a card: once loaded it appears whenever a text field or text area has focus,
including fields inside other cards, and does nothing otherwise. It needs no accessibility tree or operating-system
keyboard, which are costly and unreliable on small kiosk hardware.

## Install

<!-- ha-marketplace:exclude-start -->
[![Open in Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=tekbren&repository=lovelace-onscreen-keyboard-card&category=plugin)

In **Settings > Marketplace** (HACS on older versions), add `https://github.com/tekbren/lovelace-onscreen-keyboard-card` as a custom repository of type **Dashboard**, then download it.

**By hand:** copy `onscreen-keyboard-card.js` to `config/www/` and add `/local/onscreen-keyboard-card.js` (JavaScript module) under Settings > Dashboards > Resources.
<!-- ha-marketplace:exclude-end -->

Nothing is added to a view: it works on every dashboard once the resource is loaded.

## Configuration

Nothing is required. It stays off on phones, tablets, Macs and non-touch Windows PCs, which have keyboards of their own.
To force it on or off, or to change the layout, see [docs/configuration.md](docs/configuration.md).

## Help

[FAQ and troubleshooting](docs/faq.md) · [Changes](CHANGELOG.md) · [Report a problem](https://github.com/tekbren/lovelace-onscreen-keyboard-card/issues)

## Tests

`node --test test/*.test.mjs` (needs Chrome or Chromium).

## License

MIT
