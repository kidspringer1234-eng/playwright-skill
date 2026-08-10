#!/usr/bin/env node
/**
 * Screenshot a generated site for the pitch: a phone-shaped image attached to
 * a cold email converts far better than a bare link.
 *
 * Usage:
 *   node scripts/screenshot-site.mjs --site ./out/sites/joes-plumbing
 *   node scripts/screenshot-site.mjs --all --dir ./out/sites
 */

import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { c, parseArgs } from '../lib/io.mjs';
import { launchChromium } from '../lib/browser.mjs';

const args = parseArgs(process.argv.slice(2));

const baseDir = args.dir || './out/sites';
const sites = args.all
  ? readdirSync(resolve(baseDir), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(resolve(baseDir, entry.name, 'index.html')))
    .map((entry) => resolve(baseDir, entry.name))
  : [resolve(args.site || '.')];

if (!sites.length) {
  console.error(c.red(`No generated sites found in ${baseDir}.`));
  process.exit(1);
}

const browser = await launchChromium({ headless: !args.headed });

for (const dir of sites) {
  const file = resolve(dir, 'index.html');
  if (!existsSync(file)) {
    console.error(c.red(`No index.html in ${dir}`));
    continue;
  }
  const url = pathToFileURL(file).href;

  for (const [label, viewport, fullPage] of [
    ['mobile', { width: 390, height: 844 }, true],
    ['desktop', { width: 1440, height: 900 }, false],
  ]) {
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 2,
      isMobile: label === 'mobile',
      hasTouch: label === 'mobile',
      colorScheme: 'light',
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(300); // let the open/closed badge settle
    const path = resolve(dir, `preview-${label}.png`);
    await page.screenshot({ path, fullPage });
    await context.close();
    console.log(`${c.green('Shot')} ${path.replace(process.cwd() + '/', '')}`);
  }
}

await browser.close();
console.log(c.dim('\nAttach preview-mobile.png to the cold email. Owners check on their phone.'));
