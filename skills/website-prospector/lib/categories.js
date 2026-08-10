/**
 * Maps free-text niches and provider category strings onto the internal
 * industry keys used for scoring, site themes, and outreach copy.
 */

// Each industry lists the substrings that should map onto it.
const INDUSTRY_MATCHERS = {
  plumbing: ['plumb', 'drain', 'septic', 'water heater'],
  hvac: ['hvac', 'heating', 'air condition', 'furnace', 'ac repair', 'ventilation'],
  electrical: ['electric', 'electrician'],
  roofing: ['roof', 'gutter', 'siding'],
  landscaping: ['landscap', 'lawn', 'garden', 'tree service', 'irrigation', 'snow removal'],
  cleaning: ['clean', 'janitor', 'maid', 'housekeep', 'pressure wash', 'window wash'],
  auto_repair: ['auto', 'car repair', 'mechanic', 'tire', 'body shop', 'transmission', 'detailing'],
  salon_barber: ['salon', 'barber', 'hair', 'nail', 'spa', 'beauty', 'lash', 'esthetic'],
  restaurant_cafe: ['restaurant', 'cafe', 'coffee', 'bakery', 'deli', 'pizza', 'diner', 'food', 'bar', 'catering'],
  dentist: ['dentist', 'dental', 'orthodont'],
  medical: ['clinic', 'doctor', 'physician', 'chiropract', 'physio', 'therap', 'optometr', 'veterinar'],
  legal: ['law', 'attorney', 'lawyer', 'legal', 'notary'],
  fitness: ['gym', 'fitness', 'yoga', 'pilates', 'martial art', 'crossfit', 'personal train'],
  pet_services: ['pet', 'groom', 'dog', 'kennel', 'boarding'],
  construction: ['construct', 'contractor', 'remodel', 'renovat', 'carpent', 'handyman', 'concrete', 'paint', 'floor', 'tile', 'drywall', 'mason'],
  moving: ['moving', 'mover', 'haul', 'storage', 'junk removal'],
  pest_control: ['pest', 'exterminat', 'termite'],
  photography: ['photo', 'videograph', 'studio'],
  real_estate: ['real estate', 'realtor', 'property manage'],
  accounting: ['account', 'bookkeep', 'tax', 'payroll'],
};

// Industries where a $500 site tends to pay for itself fastest: high job value,
// urgent/searched-in-the-moment demand.
const HIGH_VALUE_INDUSTRIES = new Set([
  'plumbing',
  'hvac',
  'electrical',
  'roofing',
  'construction',
  'legal',
  'dentist',
  'medical',
  'pest_control',
  'moving',
  'auto_repair',
]);

/**
 * Overpass/OSM tag filters per industry, used to build the query.
 * Each entry is a raw Overpass tag filter fragment.
 */
const OSM_FILTERS = {
  plumbing: ['["craft"="plumber"]', '["shop"="plumber"]'],
  hvac: ['["craft"="hvac"]', '["craft"="heating_engineer"]'],
  electrical: ['["craft"="electrician"]'],
  roofing: ['["craft"="roofer"]'],
  landscaping: ['["craft"="gardener"]', '["shop"="garden_centre"]', '["landuse"="plant_nursery"]'],
  cleaning: ['["shop"="dry_cleaning"]', '["shop"="laundry"]', '["office"="cleaning"]'],
  auto_repair: ['["shop"="car_repair"]', '["shop"="tyres"]', '["shop"="car_parts"]'],
  salon_barber: ['["shop"="hairdresser"]', '["shop"="beauty"]', '["shop"="massage"]'],
  restaurant_cafe: ['["amenity"="restaurant"]', '["amenity"="cafe"]', '["shop"="bakery"]', '["amenity"="fast_food"]'],
  dentist: ['["amenity"="dentist"]', '["healthcare"="dentist"]'],
  medical: ['["amenity"="doctors"]', '["healthcare"="physiotherapist"]', '["amenity"="veterinary"]'],
  legal: ['["office"="lawyer"]', '["office"="notary"]'],
  fitness: ['["leisure"="fitness_centre"]', '["leisure"="sports_centre"]'],
  pet_services: ['["shop"="pet"]', '["shop"="pet_grooming"]', '["amenity"="animal_boarding"]'],
  construction: ['["craft"="carpenter"]', '["craft"="painter"]', '["craft"="builder"]', '["office"="construction_company"]', '["craft"="floorer"]'],
  moving: ['["shop"="storage_rental"]', '["office"="moving_company"]'],
  pest_control: ['["craft"="pest_control"]'],
  photography: ['["shop"="photo"]', '["craft"="photographer"]'],
  real_estate: ['["office"="estate_agent"]'],
  accounting: ['["office"="accountant"]', '["office"="tax_advisor"]'],
};

/** Best-effort industry key for a free-text niche or provider category. */
function detectIndustry(...inputs) {
  const haystack = inputs.filter(Boolean).join(' ').toLowerCase();
  if (!haystack) return 'default';
  for (const [industry, needles] of Object.entries(INDUSTRY_MATCHERS)) {
    if (needles.some((needle) => haystack.includes(needle))) return industry;
  }
  return 'default';
}

function isHighValue(industry) {
  return HIGH_VALUE_INDUSTRIES.has(industry);
}

/**
 * Overpass tag filters for a niche. Falls back to a name-substring match so
 * arbitrary niches ("mobile welding") still return something usable.
 */
function osmFiltersFor(niche) {
  const industry = detectIndustry(niche);
  const filters = OSM_FILTERS[industry];
  if (filters && filters.length) return { industry, filters };
  const escaped = String(niche || '').replace(/["\\]/g, '');
  return { industry, filters: [`["name"~"${escaped}",i]`] };
}

function humanIndustry(industry) {
  return String(industry || 'default')
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

module.exports = {
  detectIndustry,
  isHighValue,
  osmFiltersFor,
  humanIndustry,
  INDUSTRY_MATCHERS,
  HIGH_VALUE_INDUSTRIES,
};
