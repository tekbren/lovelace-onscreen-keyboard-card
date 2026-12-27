# FAQ and troubleshooting

**Do I have to restart Home Assistant?** No. Reload the dashboard after downloading or updating.

**It does not appear.** It stays off on phones, tablets, Macs and non-touch PCs. Force it on with `localStorage.setItem("lovelace-osk", "on")` and reload. Check the resource is listed under Settings > Dashboards > Resources.

**Should I add it as a card?** No. It is a resource; there is no card to place.

**Another keyboard appears as well.** Turn this one off with `localStorage.setItem("lovelace-osk", "off")`, or turn off the system keyboard.

**Other languages?** Set your own rows: see [configuration](configuration.md).

**Does it record what I type?** No. It writes into the focused field and sends nothing anywhere.

**Reporting a problem:** open an [issue](https://github.com/tekbren/lovelace-onscreen-keyboard-card/issues) with your Home Assistant version, device and browser.
