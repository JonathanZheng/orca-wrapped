import fs from 'node:fs';

const assets = new URL('../assets/', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, assets), 'utf8');

const fontFace = (family, file, weight, extra = '') =>
  `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${fs.readFileSync(new URL(`fonts/${file}`, assets)).toString('base64')}) format("woff2");font-weight:${weight};font-display:block;${extra}}`;

/** One offline HTML file holding the player, the fonts and the summary. */
export function buildHtml(summary) {
  const parts = {
    '/*__FONTS__*/': [
      fontFace('Bricolage Grotesque', 'bricolage-grotesque.woff2', '200 800', 'font-stretch:75% 100%;'),
      fontFace('JetBrains Mono', 'jetbrains-mono.woff2', '100 800'),
    ].join('\n'),
    '/*__SLIDES__*/': read('slides.js'),
    '/*__CARD__*/': read('card.js'),
    // Escaping "<" stops any text in the data from closing the script tag.
    '/*__WRAPPED_DATA__*/null': JSON.stringify(summary).replaceAll('<', '\\u003c'),
  };
  // One pass, so nothing inside an inserted part is treated as a placeholder.
  return read('template.html').replace(/\/\*__(?:FONTS|SLIDES|CARD)__\*\/|\/\*__WRAPPED_DATA__\*\/null/g, (slot) => parts[slot]);
}
