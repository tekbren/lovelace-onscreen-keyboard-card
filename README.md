# On-Screen Keyboard

<img src="images/icon.png" alt="" width="96">

A dependency-free on-screen keyboard for Home Assistant dashboards on screens without a physical keyboard:
wall displays, kiosks and information boards.

![The keyboard open under a text field](screenshot.png)

Once loaded as a **dashboard resource**, it appears whenever a text field or text area has focus, including fields
inside other cards, dialogs and pickers. It needs no accessibility tree or operating-system keyboard, which are
costly and unreliable on small kiosk hardware. An optional card holds its settings.

## Install

**Updating from a copy installed by hand (0.3.0 or earlier)?** Remove its old resource under Settings > Dashboards >
Resources first, or you may get two keyboards.

<!-- ha-marketplace:exclude-start -->
[![Open in Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=tekbren&repository=lovelace-onscreen-keyboard-card&category=plugin)

In **Settings > Marketplace** (HACS on older versions), add `https://github.com/tekbren/lovelace-onscreen-keyboard-card` as a custom repository of type **Dashboard**, then download it.

**By hand:** copy `onscreen-keyboard-card.js` to `config/www/` and add `/local/onscreen-keyboard-card.js` (JavaScript module) under Settings > Dashboards > Resources.
<!-- ha-marketplace:exclude-end -->

Nothing has to be added to a view: it works on every dashboard once the resource is loaded.

## Which screens get it

**Automatic** (the default) turns it on for a touch screen on a device that is not expected to have a keyboard of its
own. It stays off on Android, iPhone, iPad and Mac, and on any computer without touch.

Android wall tablets and boards are therefore **off until you turn them on**, because most have their own keyboard.

To change one screen, either:

- open `https://<your Home Assistant>/lovelace?keyboard=on` on it (`off` or `auto` also work), using any dashboard
  address; the choice is remembered in that browser; or
- add the settings card to a dashboard, by searching for **On-Screen Keyboard settings** in the card picker or with:

  ```yaml
  type: custom:onscreen-keyboard-card
  ```

  It offers Automatic, Always on and Off, key and letter size and auto-capitals, and shows why the keyboard is on or
  off. It needs no typing.

Details and custom layouts: [docs/configuration.md](docs/configuration.md).

## Limits

- Not on the sign-in page, and not until a dashboard has been opened.
- Code editors and rich-text editors do not open it.
- It cannot tell whether a physical keyboard is plugged in: turn it off for such a screen.

## Help

[FAQ and troubleshooting](docs/faq.md) · [Changes](CHANGELOG.md) · [Report a problem](https://github.com/tekbren/lovelace-onscreen-keyboard-card/issues)

## Tests

`node --test test/*.test.mjs` (needs Node 22 or later, and Chrome or Chromium).

## License

MIT
