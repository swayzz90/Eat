// Rechnet das App-Symbol (tools/icon.png, 1024 px) auf alle Größen um. Aufruf: node tools/icons.mjs (braucht Playwright)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const src = 'data:image/png;base64,' + readFileSync(new URL('icon.png', import.meta.url)).toString('base64');
const b = await chromium.launch();
for (const s of [180, 192, 512]) {
  const p = await b.newPage({ viewport: { width: s, height: s } });
  await p.setContent(`<style>body{margin:0}img{display:block;width:${s}px;height:${s}px}</style><img src="${src}">`);
  await p.locator('img').evaluate((i) => i.decode());
  await p.screenshot({ path: new URL(`../icons/icon-${s}.png`, import.meta.url).pathname });
}
await b.close();
