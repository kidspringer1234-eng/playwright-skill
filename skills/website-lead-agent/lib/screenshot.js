'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Renders desktop and phone previews of a generated site. The phone shot is the
 * one that sells: most owners look at the link on their phone, and it is where
 * the tap-to-call bar shows up.
 */
async function captureSites(entries, options = {}) {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    throw new Error(
      'Playwright is not installed. Run "npm run setup" in the skill directory first.',
    );
  }

  const launchOptions = { headless: options.headless !== false };
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  }

  const browser = await launchWithFallback(chromium, launchOptions);
  const results = [];

  try {
    for (const entry of entries) {
      const fileUrl = `file://${path.resolve(entry.siteFile)}`;
      const outDir = path.dirname(entry.siteFile);

      const desktop = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 2,
      });
      await desktop.goto(fileUrl, { waitUntil: 'load' });
      const desktopShot = path.join(outDir, 'preview-desktop.png');
      await desktop.screenshot({ path: desktopShot, fullPage: options.fullPage !== false });
      await desktop.close();

      const mobile = await browser.newPage({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      });
      await mobile.goto(fileUrl, { waitUntil: 'load' });
      const mobileShot = path.join(outDir, 'preview-mobile.png');
      await mobile.screenshot({ path: mobileShot, fullPage: options.fullPage !== false });
      await mobile.close();

      results.push({ ...entry, desktopShot, mobileShot });
      if (options.onProgress) options.onProgress(entry, results.length, entries.length);
    }
  } finally {
    await browser.close();
  }

  return results;
}

/**
 * Finds a Chromium binary already on disk. Managed environments often ship one
 * whose build number does not match the installed Playwright package, which
 * makes `launch()` fail even though a perfectly usable browser is sitting there.
 */
function findInstalledChromium() {
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    '/opt/pw-browsers',
    path.join(process.env.HOME || '', '.cache', 'ms-playwright'),
  ].filter((root) => root && fs.existsSync(root));

  for (const root of roots) {
    let entries;
    try {
      entries = fs.readdirSync(root);
    } catch {
      continue;
    }
    const builds = entries
      .filter((name) => name.startsWith('chromium-'))
      .sort()
      .reverse();

    for (const build of builds) {
      const candidate = path.join(root, build, 'chrome-linux', 'chrome');
      const mac = path.join(
        root,
        build,
        'chrome-mac',
        'Chromium.app',
        'Contents',
        'MacOS',
        'Chromium',
      );
      if (fs.existsSync(candidate)) return candidate;
      if (fs.existsSync(mac)) return mac;
    }
  }
  return null;
}

async function launchWithFallback(chromium, launchOptions) {
  try {
    return await chromium.launch(launchOptions);
  } catch (err) {
    if (launchOptions.executablePath || !/Executable doesn't exist/i.test(err.message)) {
      throw err;
    }
    const fallback = findInstalledChromium();
    if (!fallback) throw err;
    return chromium.launch({ ...launchOptions, executablePath: fallback });
  }
}

/** Quick check used by the CLI so a missing browser fails with advice, not a stack trace. */
function playwrightAvailable() {
  try {
    require.resolve('playwright');
    return true;
  } catch {
    return false;
  }
}

function siteEntriesFrom(leads) {
  return leads
    .filter((lead) => lead.siteFile && fs.existsSync(lead.siteFile))
    .map((lead) => ({ name: lead.name, slug: lead.slug, siteFile: lead.siteFile }));
}

module.exports = {
  captureSites,
  playwrightAvailable,
  siteEntriesFrom,
  findInstalledChromium,
};
