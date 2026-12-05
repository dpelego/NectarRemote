# Bed Remote

Phone remote for a Nectar / DewertOkin (Okin CST) adjustable base, using Web Bluetooth in Chrome on Android.

## Deploy
1. Create a GitHub repo (e.g. `bed-remote`) and upload everything in this folder, keeping the folder structure.
2. Settings → Pages → Deploy from branch → `main`, root.
3. Open `https://<username>.github.io/bed-remote/` in Chrome on Android → menu → Add to Home screen.

## Test locally
`python -m http.server` in this folder, then open http://localhost:8000. Turn on Settings → Demo mode to try it without the bed.

## Files
- `js/commands.js` – protocol: UUIDs, command codes, frame builder
- `js/ble.js` – connection, command loop (real + demo)
- `js/settings.js` – per-phone settings in localStorage
- `js/components/` – `<bed-button>`, `<debug-log>`
- `css/themes.css` – one variable block per theme
- `manifest.json` – install info + long-press shortcuts (Flat, Zero-G, TV)

## Command status
Tested on hardware: Head up. Everything else comes from the ha-adjustable-bed Okin CST docs and needs testing.
