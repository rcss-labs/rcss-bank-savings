// Builds ../index.html: one self-contained file with the fonts embedded. Run: node build.mjs
// Fonts (all SIL Open Font License 1.1): Rubik for every Hebrew character and for the whole page in Hebrew;
// Frank Ruhl Libre (figures, headings) and Heebo (text) for Latin in English.
import { readFileSync, writeFileSync } from 'node:fs';
const read = f => readFileSync(new URL(f, import.meta.url));
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const HEBREW = 'U+0307-0308,U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F';
const face = (family, weight, file, range) => `@font-face{font-family:'${family}';font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${read('./fonts/' + file).toString('base64')}) format('woff2');unicode-range:${range}}`;
const fonts = face('Rubik', '300 900', 'rubik-hebrew-wght-normal.woff2', HEBREW) + face('Rubik', '300 900', 'rubik-latin-wght-normal.woff2', LATIN)
  + face('Frank Ruhl Libre', '300 900', 'frank-ruhl-libre-latin-wght-normal.woff2', LATIN) + face('Heebo', '100 900', 'heebo-latin-wght-normal.woff2', LATIN);
const js = ['base', 'money', 'kid', 'router'].map(f => read(`./s2.${f}.js`).toString()).join('\n');
writeFileSync(new URL('../index.html', import.meta.url), read('./bank.src.html').toString().replace('/*FONTS*/', () => fonts).replace('/*S2CSS*/', () => read('./s2.css').toString()).replace('/*S2JS*/', () => js));
console.log('built');
