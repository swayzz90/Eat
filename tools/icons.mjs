// Zeichnet das App-Symbol. Aufruf: node tools/icons.mjs (braucht Playwright)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>
<radialGradient id="a" cx="1" cy=".1" r=".9"><stop offset="0" stop-color="#ff8a3d" stop-opacity=".75"/><stop offset="1" stop-color="#ff8a3d" stop-opacity="0"/></radialGradient>
<radialGradient id="b" cx="0" cy=".95" r=".75"><stop offset="0" stop-color="#ff8a3d" stop-opacity=".5"/><stop offset="1" stop-color="#ff8a3d" stop-opacity="0"/></radialGradient></defs>
<rect width="512" height="512" fill="#0b0b0d"/><rect width="512" height="512" fill="url(#a)"/><rect width="512" height="512" fill="url(#b)"/>
<g fill="none" stroke-width="40" stroke-linecap="round"><circle cx="256" cy="256" r="142" stroke="#fff" stroke-opacity=".22"/>
<path d="M256 114a142 142 0 1 1-135 98" stroke="#ff8a3d"/></g>
<g fill="none" stroke="#fff" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"><path d="M184 182v40a29 29 0 0 0 58 0v-40M213 182v148M319 330v-62M319 268c-24 0-32-20-32-44 0-26 13-42 32-42z"/></g></svg>`;
const b = await chromium.launch();
for (const s of [180, 192, 512]) {
  const p = await b.newPage({ viewport: { width: s, height: s } });
  await p.setContent(`<style>body{margin:0}svg{display:block;width:${s}px;height:${s}px}</style>${svg}`);
  await p.screenshot({ path: new URL(`../icons/icon-${s}.png`, import.meta.url).pathname });
}
await b.close();
