// Okin CST protocol (14-byte frames) used by Nectar / DewertOkin bases.
// Source: ha-adjustable-bed docs/beds/okin-cst.md. Head Up confirmed on hardware 2026-12-03.

export const SERVICE = '62741523-52f9-8864-b1ab-3b3a8d65950b';
export const WRITE_CHAR = '62741525-52f9-8864-b1ab-3b3a8d65950b';
export const NOTIFY_CHAR = '62741625-52f9-8864-b1ab-3b3a8d65950b';

export const REPEAT_MS = 100;   // held buttons repeat every 100 ms
export const PRESET_MS = 500;   // one-shot commands stream for 500 ms

// kind: 'hold' = runs while pressed; 'preset' = one tap, base finishes the move
export const BUTTONS = [
  { id: 'head-up', icon: '⬆️',    label: 'Head up',    kind: 'hold',   code: 0x00000001, confirmed: true },
  { id: 'head-down', icon: '⬇️',  label: 'Head down',  kind: 'hold',   code: 0x00000002 },
  { id: 'foot-up', icon: '⤴️',    label: 'Foot up',    kind: 'hold',   code: 0x00000004 },
  { id: 'foot-down', icon: '⤵️',  label: 'Foot down',  kind: 'hold',   code: 0x00000008 },
  { id: 'both-up', icon: '⏫',    label: 'Both up',    kind: 'hold',   code: 0x00000005 },
  { id: 'both-down', icon: '⏬',  label: 'Both down',  kind: 'hold',   code: 0x0000000A },
  { id: 'flat', icon: '🛏️',       label: 'Flat',       kind: 'preset', code: 0x08000000 },
  { id: 'zero-g', icon: '🚀',     label: 'Zero-G',     kind: 'preset', code: 0x00001000 },
  { id: 'lounge', icon: '🛋️',     label: 'Lounge',     kind: 'preset', code: 0x00002000 },
  { id: 'tv', icon: '📺',         label: 'TV',         kind: 'preset', code: 0x00004000 },
  { id: 'anti-snore', icon: '😴', label: 'Anti-snore', kind: 'preset', code: 0x00008000 },
  // Remote's M1/M2, found with the (now removed) Memory finder on 2026-12-04.
  { id: 'mem1',       icon: '⭐', label: 'Memory 1',   kind: 'preset', code: 0x00010000, confirmed: true },
  { id: 'mem2',       icon: '🌙', label: 'Memory 2',   kind: 'preset', code: 0x00040000, confirmed: true },
];

// Saving the bed's current position into a slot = Flat bit + the slot's recall code (documented for Okin CST).
export const SAVE_BIT = 0x08000000;
export const SAVABLE = ['zero-g', 'lounge', 'tv', 'mem1', 'mem2'];

// Plain-words name for a primary code, for the log.
export function describeCode(code) {
  code >>>= 0;
  if (code === 0) return 'Stop';
  const hit = BUTTONS.find(b => b.code === code);
  if (hit) return hit.label;
  if ((code & SAVE_BIT) && code !== SAVE_BIT) return 'Save position → ' + describeCode(code & ~SAVE_BIT);
  const singles = BUTTONS.filter(b => b.kind === 'hold' && b.code && (b.code & (b.code - 1)) === 0 && (code & b.code));
  if (singles.length > 1 && singles.reduce((m, b) => m | b.code, 0) === code) return singles.map(b => b.label).join(' + ');
  return 'Unknown code ' + hex8(code);
}
export const describeFrame = bytes => describeCode(new DataView(bytes.buffer, bytes.byteOffset).getUint32(2));

export const hex8 = n => (n >>> 0).toString(16).toUpperCase().padStart(8, '0');

export const STOP = 0x00000000;

// [0x0C, 0x02, primary(4, big-endian), secondary(4, big-endian), 0,0,0,0]
export function frame(primary, secondary = 0) {
  const b = new Uint8Array(14);
  const v = new DataView(b.buffer);
  b[0] = 0x0C; b[1] = 0x02;
  v.setUint32(2, primary >>> 0);
  v.setUint32(6, secondary >>> 0);
  return b;
}

export const toHex = bytes =>
  Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('').toUpperCase();

export function fromHex(str) {
  const s = str.replace(/[\s:-]/g, '');
  if (!/^([0-9a-fA-F]{2})+$/.test(s)) return null;
  return new Uint8Array(s.match(/../g).map(h => parseInt(h, 16)));
}
