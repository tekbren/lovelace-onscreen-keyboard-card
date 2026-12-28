# Changes

## 1.0.0 (not yet released)

**Before updating:** automatic mode now needs a touch screen on Linux and ChromeOS too. A screen that reports no touch
has to be set to on: add `?keyboard=on` to its address. If you also installed an older copy by hand, remove that
dashboard resource, or you may get two keyboards.

- New: a settings card, `custom:onscreen-keyboard-card`, and the `?keyboard=on|off|auto` address parameter.
- New: optional key and letter size, capitals and your own key rows, applied without a reload from the card.
- Fixed: the keyboard can be used inside Home Assistant dialogs and pickers, and tapping it no longer closes them.
- Fixed: typed values are saved by fields that save when you leave them.
- Fixed: number fields keep the decimal point and minus sign.
- Fixed: no automatic capital in password, email, web address, telephone or number fields.
- Fixed: Enter adds a line in text areas and submits forms.
- Fixed: the length limit is obeyed, and an emoji is deleted whole.
- Fixed: the closed keyboard cannot be reached with Tab; right and middle clicks do not type.
- Fixed: moving between two fields of one card is followed.
- Tests, a configuration guide and an FAQ.

Earlier releases: see the [release notes](https://github.com/tekbren/lovelace-onscreen-keyboard-card/releases).
