/**
 * Launch Chromium, tolerating environments where the installed Playwright
 * version and the available browser build do not match (CI images, sandboxes,
 * and Claude Code's remote environment all pre-install their own Chromium).
 */

import { existsSync } from 'node:fs';

const FALLBACK_PATHS = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  process.env.CHROME_PATH,
  '/opt/pw-browsers/chromium',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

export async function importPlaywright() {
  try {
    return await import('playwright');
  } catch {
    throw new Error('Playwright is not installed. Run:  npm install   (in the skill directory)');
  }
}

export async function launchChromium(options = {}) {
  const { chromium } = await importPlaywright();
  try {
    return await chromium.launch(options);
  } catch (err) {
    const executablePath = FALLBACK_PATHS.find((path) => existsSync(path));
    if (!executablePath) {
      throw new Error(`${err.message}\n\nNo Chromium found. Run:  npx playwright install chromium`);
    }
    return chromium.launch({ ...options, executablePath });
  }
}
