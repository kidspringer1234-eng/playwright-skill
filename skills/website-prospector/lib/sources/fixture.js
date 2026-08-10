/**
 * Source: built-in sample data. No network, no API key.
 *
 * Use `--source fixture` to see exactly what a run produces - the lead list,
 * the demo sites, the outreach packs - before pointing the real sources at a
 * city. Also what the offline tests run against.
 *
 * Every business below is invented. The website URLs are deliberately chosen
 * so that verify.js can classify them from the hostname alone, without making
 * a single request.
 */

const { toE164 } = require('../util');
const { detectIndustry } = require('../categories');

const SAMPLES = [
  {
    name: 'Redline Drain & Plumbing',
    category: 'plumber',
    phone: '(208) 555-0142',
    street: '1420 W Bannock St',
    city: 'Boise',
    region: 'ID',
    postcode: '83702',
    website: '',
    rating: 4.8,
    reviews: 96,
    hours: 'Mo-Fr 07:00-18:00; Sa 08:00-14:00',
  },
  {
    name: 'Cortez Brothers Roofing',
    category: 'roofer',
    phone: '(208) 555-0188',
    street: '3307 S Federal Way',
    city: 'Boise',
    region: 'ID',
    postcode: '83705',
    website: 'https://www.facebook.com/cortezbrosroofing',
    rating: 4.6,
    reviews: 61,
    hours: 'Mo-Fr 07:30-17:00',
  },
  {
    name: 'Kettle & Crumb Bakery',
    category: 'bakery',
    phone: '(208) 555-0119',
    street: '911 N 8th St',
    city: 'Boise',
    region: 'ID',
    postcode: '83702',
    website: '',
    email: 'hello@kettleandcrumb.example',
    rating: 4.9,
    reviews: 214,
    hours: 'Tu-Sa 07:00-15:00; Su 08:00-13:00',
  },
  {
    name: 'Northside Auto & Tire',
    category: 'car repair',
    phone: '(208) 555-0173',
    street: '5820 W State St',
    city: 'Boise',
    region: 'ID',
    postcode: '83703',
    website: 'https://www.yelp.com/biz/northside-auto-tire-boise',
    rating: 4.3,
    reviews: 38,
    hours: 'Mo-Fr 08:00-17:30',
  },
  {
    name: 'Willow & Pine Grooming',
    category: 'pet grooming',
    phone: '(208) 555-0166',
    street: '2210 E Warm Springs Ave',
    city: 'Boise',
    region: 'ID',
    postcode: '83712',
    website: '',
    rating: 5.0,
    reviews: 47,
    hours: 'Tu-Sa 09:00-17:00',
  },
  {
    name: 'Basin Electric Services',
    category: 'electrician',
    phone: '(208) 555-0154',
    street: '760 S Vista Ave',
    city: 'Boise',
    region: 'ID',
    postcode: '83705',
    website: '',
    rating: 4.7,
    reviews: 29,
    hours: 'Mo-Fr 07:00-16:00',
  },
  {
    name: 'Foothills Landscape Co',
    category: 'gardener',
    phone: '(208) 555-0131',
    street: '4415 N Hill Rd',
    city: 'Boise',
    region: 'ID',
    postcode: '83703',
    website: 'https://www.instagram.com/foothillslandscapeco',
    rating: 4.4,
    reviews: 18,
    hours: 'Mo-Sa 08:00-18:00',
  },
  {
    name: 'Ridgeway Family Dental',
    category: 'dentist',
    phone: '(208) 555-0107',
    street: '1188 W Myrtle St',
    city: 'Boise',
    region: 'ID',
    postcode: '83702',
    website: '',
    rating: 4.9,
    reviews: 133,
    hours: 'Mo-Th 08:00-17:00; Fr 08:00-13:00',
  },
];

async function search({ location = 'Boise, ID', niche = 'local business' } = {}) {
  return SAMPLES.map((sample, index) => ({
    id: `fixture-${index + 1}`,
    name: sample.name,
    category: sample.category,
    industry: detectIndustry(sample.category, sample.name),
    phone: sample.phone,
    phoneE164: toE164(sample.phone),
    email: sample.email || '',
    street: sample.street,
    city: sample.city,
    region: sample.region,
    postcode: sample.postcode,
    country: 'US',
    lat: null,
    lon: null,
    website: sample.website || '',
    social: {},
    hours: sample.hours || '',
    rating: sample.rating ?? null,
    reviews: sample.reviews ?? null,
    source: 'fixture',
    sourceUrl: '',
    searchLocation: location,
    searchNiche: niche,
  }));
}

module.exports = { search, SAMPLES };
