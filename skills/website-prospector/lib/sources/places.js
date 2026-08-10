/**
 * Source: Google Places API (New).
 *
 * The most accurate "does this business have a website" signal available,
 * because Google's own `websiteUri` field is what shows up as the Website
 * button on a Maps listing. Requires GOOGLE_MAPS_API_KEY with the
 * Places API (New) enabled. Paid per request - see Google's pricing.
 */

const { fetchWithTimeout, retry, toE164, sleep, log } = require('../util');
const { detectIndustry } = require('../categories');
const { geocode } = require('../geocode');

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchText';

const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.addressComponents',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.websiteUri',
  'places.rating',
  'places.userRatingCount',
  'places.primaryTypeDisplayName',
  'places.types',
  'places.location',
  'places.googleMapsUri',
  'places.regularOpeningHours.weekdayDescriptions',
  'places.businessStatus',
  'nextPageToken',
].join(',');

function componentOf(components, type) {
  const hit = (components || []).find((c) => (c.types || []).includes(type));
  return hit ? hit.shortText || hit.longText || '' : '';
}

async function searchPage({ apiKey, query, center, radius, pageToken }) {
  const body = {
    textQuery: query,
    maxResultCount: 20,
    ...(pageToken ? { pageToken } : {}),
    ...(center
      ? {
          locationBias: {
            circle: {
              center: { latitude: center.lat, longitude: center.lon },
              radius: Math.min(Number(radius) || 15000, 50000),
            },
          },
        }
      : {}),
  };

  return retry(async () => {
    const response = await fetchWithTimeout(ENDPOINT, {
      method: 'POST',
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': FIELD_MASK,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(
        `Places API HTTP ${response.status}: ${detail.slice(0, 300)}`,
      );
    }
    return response.json();
  });
}

async function search({ location, niche, radius = 15000, limit = 40 }) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GOOGLE_MAPS_API_KEY is not set. Use --source osm for the free path, or export a key with Places API (New) enabled.',
    );
  }

  let center = null;
  try {
    center = await geocode(location);
  } catch (error) {
    log(`   ! geocode failed (${error.message}); relying on text query alone`);
  }

  const query = `${niche} in ${location}`;
  const leads = [];
  let pageToken;

  for (let page = 0; page < 3 && leads.length < Number(limit) * 3; page++) {
    const data = await searchPage({
      apiKey,
      query,
      center,
      radius,
      pageToken,
    });
    const places = data.places || [];

    for (const place of places) {
      const category =
        place.primaryTypeDisplayName?.text ||
        (place.types || [])[0]?.replace(/_/g, ' ') ||
        '';
      const phone = place.nationalPhoneNumber || place.internationalPhoneNumber || '';

      leads.push({
        id: `places-${place.id}`,
        name: place.displayName?.text || '',
        category,
        industry: detectIndustry(niche, category, place.displayName?.text),
        phone,
        phoneE164: toE164(place.internationalPhoneNumber || phone),
        email: '',
        street: [
          componentOf(place.addressComponents, 'street_number'),
          componentOf(place.addressComponents, 'route'),
        ]
          .filter(Boolean)
          .join(' '),
        city:
          componentOf(place.addressComponents, 'locality') ||
          componentOf(place.addressComponents, 'sublocality'),
        region: componentOf(place.addressComponents, 'administrative_area_level_1'),
        postcode: componentOf(place.addressComponents, 'postal_code'),
        country: componentOf(place.addressComponents, 'country'),
        formattedAddress: place.formattedAddress || '',
        lat: place.location?.latitude ?? null,
        lon: place.location?.longitude ?? null,
        website: place.websiteUri || '',
        social: {},
        hours: (place.regularOpeningHours?.weekdayDescriptions || []).join('; '),
        rating: place.rating ?? null,
        reviews: place.userRatingCount ?? null,
        businessStatus: place.businessStatus || '',
        source: 'places',
        sourceUrl: place.googleMapsUri || '',
        searchLocation: location,
        searchNiche: niche,
      });
    }

    pageToken = data.nextPageToken;
    if (!pageToken) break;
    await sleep(2000); // next-page tokens need a moment to become valid
  }

  return leads.filter(
    (lead) => lead.name && lead.businessStatus !== 'CLOSED_PERMANENTLY',
  );
}

module.exports = { search };
