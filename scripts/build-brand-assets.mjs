// Vector construction from the user-approved November 2026 reference; no generated imagery.
// PNGs are deterministic derivatives using sharp already installed with the build toolchain.
import {writeFile} from 'node:fs/promises';
import sharp from 'sharp';
const root = new URL('../public/', import.meta.url);
const symbol = `<g fill="none" stroke="currentColor" stroke-width="7.5"><path d="M39 126 A126 126 0 0 1 214 46"/><path d="M261 89 A126 126 0 1 1 39 199"/></g><g fill="currentColor"><circle cx="160" cy="160" r="58"/><circle cx="244" cy="61" r="18.5"/><circle cx="34" cy="165" r="11.5"/></g>`;
const wordmark = `<g fill="none" stroke="currentColor" stroke-width="5.5" stroke-linejoin="miter"><path d="M4 54 30 5 57 54 M79 6H120 M79 27H117 M79 27V54H120 M139 6H186 M162 6V54 M210 6V54 M235 6 260 54 286 6 M311 54 337 5 365 54"/></g>`;
const svg = (viewBox, color, content) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" style="color:${color}">${content}</svg>\n`;
const save = (name, value) => writeFile(new URL(name, root), value);
await save('branding/aetiva-symbol.svg', svg('0 0 320 320', '#141D27', symbol));
await save('branding/aetiva-symbol-small.svg', svg('0 0 320 320', '#141D27', symbol.replace('7.5','10')));
await save('branding/aetiva-wordmark.svg', svg('0 0 370 60', '#141D27', wordmark));
for (const [name, color] of [['dark','#141D27'],['light','#F8F7F3'],['cobalt','#205FDF']]) {
  await save(`branding/aetiva-logo-${name}.svg`, svg('0 0 680 180',color,`<g transform="scale(.5625)">${symbol}</g><g transform="translate(225 45) scale(1.2)">${wordmark}</g><text x="448" y="145" text-anchor="middle" fill="currentColor" font-family="Arial,sans-serif" font-size="13" letter-spacing="4">YOUR LIFE. ADAPTIVELY.</text>`));
}
for (const [name, bg, fg] of [['dark','#111A24','#F8F7F3'],['light','#F8F7F3','#141D27']]) {
  const icon=svg('0 0 512 512',fg,`<rect width="512" height="512" fill="${bg}"/><g transform="translate(72 72) scale(1.15)">${symbol}</g>`);
  await save(`branding/aetiva-icon-${name}.svg`,icon);
  await save(`icons/aetiva-${name}-512.png`,await sharp(Buffer.from(icon)).resize(512,512).png().toBuffer());
  if(name==='dark') for(const [file,size] of [['icon-192',192],['icon-512',512],['maskable-icon-512',512],['apple-touch-icon-180',180],['favicon-32',32],['favicon-16',16]]) {
    await save(`icons/${file}.png`,await sharp(Buffer.from(icon)).resize(size,size).png().toBuffer());
  }
}
await save('favicon.svg',svg('0 0 320 320','#141D27',`<style>@media(prefers-color-scheme:dark){svg{color:#F8F7F3!important}}</style>${symbol.replace('7.5','10')}`));
