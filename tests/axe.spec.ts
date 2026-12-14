import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// WCAG 2.1 AA (plus 2.2 AA rules) scan with axe-core on every built page except the individual
// part pages, of which a few stand in for the rest (they share one template), at phone and
// desktop widths. It reads the production build served by `astro preview` and sends nothing
// anywhere: requests that leave the local server are blocked and no form is submitted.
// Automated checks find only part of what WCAG covers; they do not certify conformance.

const LOCAL_ORIGIN = `http://127.0.0.1:${Number(process.env.PW_PORT) || 4321}`;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function pages(dir = 'dist', base = ''): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name.startsWith('_')) continue;
      out.push(...pages(full, `${base}/${name}`));
    } else if (name === 'index.html') {
      out.push(`${base}/`);
    }
  }
  return out;
}

const all = existsSync('dist') ? pages() : [];
const isPart = (p: string) => /^\/shop\/vffs\/[^/]+\/[^/]+\/$/.test(p);
const urls = [...all.filter((p) => !isPart(p)), ...all.filter(isPart).slice(0, 4)].sort();

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => (new URL(route.request().url()).origin === LOCAL_ORIGIN ? route.fallback() : route.abort()));
});

for (const width of [390, 1280]) {
  for (const url of urls) {
    test(`axe ${width}px ${url}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(url);
      const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      const summary = violations.map(
        (v) => `${v.impact} ${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`,
      );
      expect(summary, `axe violations on ${url} at ${width}px`).toEqual([]);
    });
  }
}
