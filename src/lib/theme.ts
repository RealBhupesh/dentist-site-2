import { practice } from './practice.ts';

const t = practice.theme;
const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// Every colour pair the design uses for text (4.5) or for controls and focus rings (3). A brand colour that fails stops the build.
const pairs: [string, string, number, string][] = [
  [t.ink, '#FFFFFF', 4.5, 'text on white'], [t.ink, t.mist, 4.5, 'text on mist'], [t.ink, t.mint, 4.5, 'text on mint'], [t.soft, '#FFFFFF', 4.5, 'quiet text on white'],
  [t.soft, t.mist, 4.5, 'quiet text on mist'], ['#FFFFFF', t.pine, 4.5, 'white on pine'], [t.pine, '#FFFFFF', 4.5, 'links on white'], [t.pine, t.mist, 4.5, 'links on mist'], [t.mint, t.pine, 4.5, 'mint on pine'],
];
for (const [a, b, min, what] of pairs) if (contrast(a, b) < min) throw new Error(`practice.json theme: ${what} is ${contrast(a, b).toFixed(2)}:1 and needs ${min}:1. Change ${a} or ${b}.`);
export const themeCSS = `:root{${Object.entries(t).map(([k, v]) => `--${k}:${v}`).join(';')}}`;
