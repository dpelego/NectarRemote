# Bed Remote

Phone remote for a Nectar / DewertOkin (Okin CST) adjustable base, using Web Bluetooth in Chrome on Android.

## Deploy
1. Create a GitHub repo (e.g. `bed-remote`) and upload everything in this folder, keeping the folder structure.
2. Settings → Pages → Deploy from branch → `main`, root.
3. Open `https://<username>.github.io/bed-remote/` in Chrome on Android → menu → Add to Home screen.

## Test locally
`python -m http.server` in this folder, then open http://localhost:8000. Turn on Settings → Demo mode to try it without the bed.

## Features
- Toggle (default) or Hold movement; STOP appears only while the bed is moving
- 17 themes with a live-preview gallery, plus custom themes (colors, button style, size, icon position, gradient or photo wallpaper)
- 15 button styles, Buttons / Rocker / Slider controls, per-button labels and icons (emoji picker with search)
- Demo mode and a Debug tab (log, send any command code, raw bytes)

## Files
- `js/commands.js` – protocol: UUIDs, command codes, frame builder
- `js/ble.js` – connection, command loop (real + demo)
- `js/settings.js` – per-phone settings in localStorage
- `js/themes.js` – theme + button style registry; `css/themes/*.css` one file per theme; `css/buttons.css` button styles
- `js/custom-themes.js` – custom theme model, CSS variables, photo shrinking
- `js/emoji.js` – icon picker data
- `js/components/` – `<bed-button>`, `<bed-pair>` (rocker/slider), `<debug-log>`
- `manifest.json` – install info + long-press shortcuts (Flat, Zero-G, TV)

## Command status
Tested on hardware: Head up. Everything else comes from the ha-adjustable-bed Okin CST docs and needs testing.
