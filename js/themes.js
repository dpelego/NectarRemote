// Theme + button-style registry.
// style: null → theme uses the user's chosen button style (defaultStyle until they pick one).
//        'theme' → the theme draws its own buttons (style setting ignored).
// labels: theme-specific wording for the title, STOP and the nav tabs.

const L = (title, stop, remote, settings, debug = 'Debug') => ({ title, stop, navRemote: remote, navSettings: settings, navDebug: debug });

export const THEMES = [
  { id: 'dark',     name: 'Dark',            style: null, defaultStyle: 'flat',  labels: L('Bed Remote', 'STOP', 'Remote', 'Settings') },
  { id: 'light',    name: 'Light',           style: null, defaultStyle: 'card',  labels: L('Bed Remote', 'STOP', 'Remote', 'Settings') },
  { id: 'synth',    name: 'Synthwave',       style: null, defaultStyle: 'neon',  labels: L('BED REMOTE', 'STOP', 'REMOTE', 'SETUP', 'DEBUG') },
  { id: 'glass',    name: 'Frosted glass',   style: null, defaultStyle: 'glass', labels: L('Bed Remote', 'STOP', 'Remote', 'Settings') },
  { id: 'xp',       name: 'Windows XP',      style: 'theme', labels: L('Bed Remote', 'STOP', 'start', 'Settings') },
  { id: 'w95',      name: 'Windows 95',      style: 'theme', labels: L('Bed Remote.exe', 'STOP', 'Start', 'Settings') },
  { id: 'mac',      name: 'Classic Mac',     style: 'theme', labels: L('Bed Remote', 'Stop', 'Remote', 'Control Panel', 'Debug') },
  { id: 'handheld', name: "Handheld '89",    style: 'theme', labels: L('BED REMOTE', 'STOP', 'PLAY', 'OPTIONS', 'DEBUG') },
  { id: 'crt',      name: 'CRT terminal',    style: 'theme', labels: L('bed', 'kill -9', '[1] remote', '[2] config', '[3] debug') },
  { id: 'blueprint',name: 'Blueprint',       style: 'theme', labels: L('Bed Remote · Rev C', 'E-STOP', 'Sheet 1: Remote', 'Sheet 2: Settings', 'Sheet 3') },
  { id: 'arcade',   name: 'Arcade cabinet',  style: 'theme', labels: L('BED FIGHTER', 'STOP', '1P PLAY', 'OPTIONS', 'TEST') },
  { id: 'sketch',   name: 'Napkin sketch',   style: 'theme', labels: L('bed remote ✎', 'STOP!!', 'remote', 'settings', 'debug') },
  { id: 'hud',      name: 'Starship HUD',    style: 'theme', labels: L('BED CTRL', 'ABORT', 'HELM', 'SYSTEMS', 'DIAG') },
  { id: 'cockpit',  name: 'Cockpit',         style: 'theme', labels: L('BED-1 CONTROL', 'MASTER CAUTION · STOP', 'REMOTE', 'SETUP', 'DIAG') },
  { id: 'polaroid', name: 'Polaroid wall',   style: 'theme', labels: L('bed remote', 'STOP!', 'Remote', 'Settings', 'Debug') },
  { id: 'wrist',    name: 'Wrist computer',  style: 'theme', labels: L('BED-OS 2.1', '!! STOP !!', 'BED', 'CFG', 'LOG') },
  { id: 'origami',  name: 'Origami',         style: 'theme', labels: L('bed remote', 'STOP', 'REMOTE', 'SETTINGS', 'DEBUG') },
];

export const themeById = id => THEMES.find(t => t.id === id) || THEMES[0];

export const BUTTON_STYLES = [
  { id: 'flat', name: 'Flat' }, { id: 'outlined', name: 'Outlined' }, { id: 'pill', name: 'Pill' },
  { id: 'circle', name: 'Circle' }, { id: 'card', name: 'Card' }, { id: 'glass', name: 'Glass' },
  { id: 'neon', name: 'Neon tube' }, { id: 'pixel', name: 'Pixel' }, { id: 'keycap', name: 'Keycap' },
  { id: 'gel', name: 'Aqua gel' }, { id: 'sketch', name: 'Sketch' }, { id: 'metal', name: 'Brushed metal' },
  { id: 'tile', name: 'Tile' }, { id: 'toggle', name: 'Toggle switch' }, { id: 'typewriter', name: 'Typewriter key' },
];

// The button style actually in effect for a theme + settings.
export function effectiveStyle(theme, s) {
  if (theme.style === 'theme') return 'theme';
  if (theme.custom) return theme.custom.style || 'flat';   // custom themes bundle their own style
  return s.buttonStyle && s.buttonStyle !== 'auto' ? s.buttonStyle : theme.defaultStyle;
}
