// Baut fonts.js aus den npm-Paketen @fontsource/saira-condensed und @fontsource/saira-stencil-one:
// node modules/ui/tools/fonts.mjs <ordner mit node_modules>
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = process.argv[2] ?? '.';
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
const FACES = [
  ['Saira Stencil One', '400', LATIN, 'saira-stencil-one/files/saira-stencil-one-latin-400-normal'],
  ['Saira Condensed', '500', LATIN, 'saira-condensed/files/saira-condensed-latin-500-normal'],
  ['Saira Condensed', '700', LATIN, 'saira-condensed/files/saira-condensed-latin-700-normal'],
  ['Saira Condensed', '800', LATIN, 'saira-condensed/files/saira-condensed-latin-800-normal'],
  ['Saira Condensed', '500', EXT, 'saira-condensed/files/saira-condensed-latin-ext-500-normal'],
  ['Saira Condensed', '700', EXT, 'saira-condensed/files/saira-condensed-latin-ext-700-normal'],
];
const rows = FACES.map(([family, weight, range, file]) =>
  `  ['${family}', '${weight}', '${range}',\n    '${readFileSync(`${dir}/node_modules/@fontsource/${file}.woff2`).toString('base64')}'],`);
writeFileSync(fileURLToPath(new URL('../fonts.js', import.meta.url)), `// Erzeugt von tools/fonts.mjs. Saira von Omnibus-Type, SIL Open Font License 1.1 (https://openfontlicense.org).
// Eingebettet, damit nichts von außen geladen wird und die Schrift beim ersten Bild schon da ist.
const FACES = [
${rows.join('\n')}
];

if (globalThis.document?.head && !document.querySelector('style[data-hu-fonts]')) {
  const el = document.createElement('style');
  el.dataset.huFonts = '';
  el.textContent = FACES.map(([family, weight, range, data]) => \`@font-face{font-family:"\${family}";font-weight:\${weight};font-display:block;unicode-range:\${range};src:url(data:font/woff2;base64,\${data}) format("woff2")}\`).join('');
  document.head.append(el);
}
export const FAMILIES = ['Saira Stencil One', 'Saira Condensed'];
`);
