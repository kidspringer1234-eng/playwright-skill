/** Loads your own details (name, phone, price) once, for use in every deliverable. */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_SELLER } from './copy.mjs';

/**
 * Precedence: CLI flags > --seller file > ./seller.json > env vars > defaults.
 * Nothing is required - unset fields render as obvious [placeholders].
 */
export function loadSeller(args = {}) {
  let fromFile = {};
  const path = args.seller && args.seller !== true ? args.seller : './seller.json';
  if (existsSync(resolve(path))) {
    try {
      fromFile = JSON.parse(readFileSync(resolve(path), 'utf8'));
    } catch (err) {
      console.error(`Could not read seller config at ${path}: ${err.message}`);
    }
  }

  const fromEnv = {
    ...(process.env.SELLER_NAME && { name: process.env.SELLER_NAME }),
    ...(process.env.SELLER_BUSINESS && { business: process.env.SELLER_BUSINESS }),
    ...(process.env.SELLER_PHONE && { phone: process.env.SELLER_PHONE }),
    ...(process.env.SELLER_EMAIL && { email: process.env.SELLER_EMAIL }),
    ...(process.env.SELLER_PRICE && { price: Number(process.env.SELLER_PRICE) }),
    ...(process.env.SELLER_DEMO_BASE && { demoBase: process.env.SELLER_DEMO_BASE }),
  };

  const fromArgs = {
    ...(args['seller-name'] && { name: args['seller-name'] }),
    ...(args['seller-business'] && { business: args['seller-business'] }),
    ...(args['seller-phone'] && { phone: String(args['seller-phone']) }),
    ...(args['seller-email'] && { email: args['seller-email'] }),
    ...(args.price && { price: Number(args.price) }),
    ...(args['demo-base'] && { demoBase: args['demo-base'] }),
  };

  return { ...DEFAULT_SELLER, ...fromEnv, ...fromFile, ...fromArgs };
}
