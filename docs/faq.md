# FAQ and troubleshooting

**Do I have to restart Home Assistant?** No. Reload the dashboard after downloading or updating.

**It does not appear.** Open any dashboard with `?keyboard=on` added to the address, or add the settings card and read
what it says. Check the resource is listed under Settings > Dashboards > Resources.

**It stopped appearing after an update to 1.1.0.** Automatic mode now needs a touch screen on every system. If your
screen does not report touch, choose Always on.

**Do I have to add the card?** No. The resource alone is enough; the card only changes settings.

**Another keyboard appears as well.** Turn this one off for that screen (`?keyboard=off` or the card), or turn off the
system keyboard.

**Two keyboards on an Android device.** A browser set to "desktop site" reports itself as a Linux computer with a
touch screen, which cannot be told apart. Choose Off on the settings card (or `?keyboard=off`), or turn off desktop
mode.

**Two copies of this keyboard.** An older copy is still listed under Settings > Dashboards > Resources: remove it.

**The keys are smaller than the size I set.** Keys shrink where needed so that the keyboard fits the screen.

**The keyboard covers the field.** It scrolls the page, or moves an open dialog up, where there is room. A view that
cannot scroll may still hide a field near the bottom; smaller keys help.

**Other languages?** Set your own rows: see [configuration](configuration.md).

**Does it record what I type?** No. It writes into the focused field and sends nothing anywhere.

**Reporting a problem:** open an [issue](https://github.com/tekbren/lovelace-onscreen-keyboard-card/issues) with your Home Assistant version, device and browser, and the two lines the settings card shows.
