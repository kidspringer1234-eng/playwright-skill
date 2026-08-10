'use strict';

/**
 * Dependency-free HTTP client with CONNECT-proxy support, retries and
 * per-host rate limiting.
 *
 * The public data sources this agent uses (Nominatim, Overpass) publish usage
 * policies that require a real User-Agent and modest request rates, so both are
 * enforced here rather than left to callers.
 */

const http = require('node:http');
const https = require('node:https');
const tls = require('node:tls');
const { URL } = require('node:url');

const USER_AGENT =
  process.env.LEAD_AGENT_UA ||
  'website-lead-agent/1.0 (local web design prospecting; +https://github.com/lackeyjb/playwright-skill)';

const lastRequestAt = new Map();

function proxyFor(target) {
  const noProxy = (process.env.NO_PROXY || process.env.no_proxy || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const host = target.hostname.toLowerCase();
  const bypass = noProxy.some((rule) => {
    if (rule === host) return true;
    if (rule.startsWith('*.')) return host.endsWith(rule.slice(1));
    if (rule.startsWith('.')) return host.endsWith(rule);
    return false;
  });
  if (bypass) return null;

  const raw =
    target.protocol === 'https:'
      ? process.env.HTTPS_PROXY || process.env.https_proxy
      : process.env.HTTP_PROXY || process.env.http_proxy;

  return raw ? new URL(raw) : null;
}

/** Opens a TLS socket to `target` through an HTTP CONNECT proxy. */
function connectThroughProxy(proxy, target) {
  return new Promise((resolve, reject) => {
    const port = target.port || (target.protocol === 'https:' ? 443 : 80);
    const req = http.request({
      host: proxy.hostname,
      port: proxy.port || 80,
      method: 'CONNECT',
      path: `${target.hostname}:${port}`,
      headers: { Host: `${target.hostname}:${port}` },
    });

    req.once('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        reject(
          new Error(
            `proxy refused CONNECT to ${target.hostname} (HTTP ${res.statusCode})`,
          ),
        );
        return;
      }
      resolve(socket);
    });
    req.once('error', reject);
    req.end();
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Waits out the remaining cooldown for `host` so we never exceed one request
 * per `minIntervalMs` against a shared public endpoint.
 */
async function throttle(host, minIntervalMs) {
  if (!minIntervalMs) return;
  const previous = lastRequestAt.get(host) || 0;
  const wait = previous + minIntervalMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(host, Date.now());
}

async function once(url, options) {
  const target = new URL(url);
  const proxy = proxyFor(target);
  const body = options.body || null;

  const headers = {
    'User-Agent': USER_AGENT,
    'Accept-Encoding': 'identity',
    ...options.headers,
  };
  if (body) headers['Content-Length'] = Buffer.byteLength(body);

  const requestOptions = {
    method: options.method || 'GET',
    host: target.hostname,
    port: target.port || (target.protocol === 'https:' ? 443 : 80),
    path: `${target.pathname}${target.search}`,
    headers,
    timeout: options.timeout || 45000,
  };

  if (proxy && target.protocol === 'https:') {
    const socket = await connectThroughProxy(proxy, target);
    requestOptions.createConnection = () =>
      tls.connect({ socket, servername: target.hostname });
  } else if (proxy) {
    requestOptions.host = proxy.hostname;
    requestOptions.port = proxy.port || 80;
    requestOptions.path = url;
  }

  const transport = target.protocol === 'https:' ? https : http;

  return new Promise((resolve, reject) => {
    const req = transport.request(requestOptions, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () =>
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        }),
      );
    });

    req.once('timeout', () => req.destroy(new Error('request timed out')));
    req.once('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

/**
 * Performs a request, retrying on transport errors and on the 429/5xx statuses
 * that Overpass and Nominatim use for backpressure.
 */
async function request(url, options = {}) {
  const { retries = 3, minIntervalMs = 0, ...rest } = options;
  const host = new URL(url).hostname;
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++) {
    await throttle(host, minIntervalMs);
    try {
      const res = await once(url, rest);
      if (res.status === 429 || res.status >= 500) {
        lastError = new Error(`${url} responded ${res.status}`);
      } else {
        return res;
      }
    } catch (err) {
      lastError = err;
    }
    if (attempt < retries) await sleep(2000 * 2 ** attempt);
  }

  throw lastError;
}

async function getJson(url, options = {}) {
  const res = await request(url, {
    ...options,
    headers: { Accept: 'application/json', ...options.headers },
  });
  if (res.status !== 200) {
    throw new Error(`${url} responded ${res.status}: ${res.body.slice(0, 200)}`);
  }
  try {
    return JSON.parse(res.body);
  } catch {
    throw new Error(`${url} did not return JSON: ${res.body.slice(0, 200)}`);
  }
}

module.exports = { request, getJson, sleep, USER_AGENT };
