/**
 * Niche definitions: how to recognise a business type from OpenStreetMap tags,
 * and what its generated website should say and look like.
 */

// Colour palettes. Each is [brand, brandDark, accent, heroFrom, heroTo].
const PALETTES = {
  trade: { brand: '#1d4ed8', brandDark: '#1e3a8a', accent: '#f59e0b', heroFrom: '#0f172a', heroTo: '#1e3a8a' },
  fire: { brand: '#c2410c', brandDark: '#7c2d12', accent: '#facc15', heroFrom: '#1c1917', heroTo: '#7c2d12' },
  green: { brand: '#15803d', brandDark: '#14532d', accent: '#84cc16', heroFrom: '#052e16', heroTo: '#14532d' },
  clean: { brand: '#0891b2', brandDark: '#155e75', accent: '#22d3ee', heroFrom: '#083344', heroTo: '#155e75' },
  warm: { brand: '#b45309', brandDark: '#78350f', accent: '#fbbf24', heroFrom: '#1c1917', heroTo: '#78350f' },
  lux: { brand: '#7e22ce', brandDark: '#581c87', accent: '#e879f9', heroFrom: '#1e1b4b', heroTo: '#581c87' },
  care: { brand: '#0d9488', brandDark: '#115e59', accent: '#5eead4', heroFrom: '#042f2e', heroTo: '#115e59' },
  slate: { brand: '#334155', brandDark: '#0f172a', accent: '#38bdf8', heroFrom: '#0f172a', heroTo: '#334155' },
};

/**
 * Each niche: label, palette, hero tagline, default service list, and the
 * proof points customers of that trade actually care about.
 */
export const NICHES = {
  plumber: {
    label: 'Plumbing',
    palette: 'trade',
    tagline: 'Fast, honest plumbing you can count on',
    services: ['Emergency leak repair', 'Drain cleaning & unclogging', 'Water heater repair & install', 'Burst pipe repair', 'Toilet & faucet replacement', 'Sewer line inspection'],
    trust: ['Licensed & insured', 'Upfront pricing', 'Same-day service'],
    emergency: true,
  },
  electrician: {
    label: 'Electrical',
    palette: 'fire',
    tagline: 'Safe, code-compliant electrical work',
    services: ['Panel upgrades', 'Outlet & switch installation', 'Lighting installation', 'EV charger install', 'Troubleshooting & repair', 'Generator hookup'],
    trust: ['Licensed & insured', 'Free estimates', 'Up to code, guaranteed'],
    emergency: true,
  },
  hvac: {
    label: 'Heating & Cooling',
    palette: 'clean',
    tagline: 'Comfortable all year round',
    services: ['AC repair & installation', 'Furnace repair', 'Seasonal tune-ups', 'Duct cleaning', 'Thermostat installation', 'Indoor air quality'],
    trust: ['Licensed & insured', '24/7 emergency service', 'All makes & models'],
    emergency: true,
  },
  roofing: {
    label: 'Roofing',
    palette: 'slate',
    tagline: 'Roofs built to last, storms and all',
    services: ['Roof replacement', 'Leak repair', 'Storm damage repair', 'Gutter installation', 'Roof inspections', 'Insurance claim help'],
    trust: ['Licensed & insured', 'Free inspections', 'Workmanship warranty'],
  },
  landscaping: {
    label: 'Landscaping',
    palette: 'green',
    tagline: 'A yard the whole street notices',
    services: ['Lawn mowing & maintenance', 'Landscape design', 'Tree & shrub trimming', 'Mulching & bed care', 'Irrigation systems', 'Seasonal cleanup'],
    trust: ['Free quotes', 'Weekly & one-off jobs', 'Fully insured'],
  },
  cleaning: {
    label: 'Cleaning',
    palette: 'clean',
    tagline: 'Come home to spotless',
    services: ['Recurring house cleaning', 'Deep cleaning', 'Move-in / move-out', 'Office cleaning', 'Post-construction cleanup', 'Carpet & upholstery'],
    trust: ['Background-checked cleaners', 'Bonded & insured', 'Satisfaction guarantee'],
  },
  auto_repair: {
    label: 'Auto Repair',
    palette: 'fire',
    tagline: 'Honest repairs, done right the first time',
    services: ['Diagnostics & check engine', 'Brake service', 'Oil & fluid changes', 'Tires & alignment', 'Engine & transmission', 'Pre-purchase inspections'],
    trust: ['Certified technicians', 'Warranty on repairs', 'Free estimates'],
  },
  towing: {
    label: 'Towing & Roadside',
    palette: 'fire',
    tagline: 'Stranded? We are on the way',
    services: ['24/7 towing', 'Jump starts', 'Lockout service', 'Flat tire change', 'Fuel delivery', 'Winch-outs & recovery'],
    trust: ['24/7 dispatch', 'Fast response', 'Flat-rate pricing'],
    emergency: true,
  },
  restaurant: {
    label: 'Restaurant',
    palette: 'warm',
    tagline: 'Good food, made fresh, served right',
    services: ['Dine in', 'Takeout', 'Catering', 'Private events'],
    trust: ['Made fresh daily', 'Local favourite', 'Family owned'],
    menu: true,
  },
  cafe: {
    label: 'Café',
    palette: 'warm',
    tagline: 'Your neighbourhood coffee stop',
    services: ['Espresso & pour over', 'Fresh pastries', 'Breakfast & lunch', 'Catering & bulk orders'],
    trust: ['Locally roasted', 'Free Wi-Fi', 'Order ahead'],
    menu: true,
  },
  bakery: {
    label: 'Bakery',
    palette: 'warm',
    tagline: 'Baked fresh every morning',
    services: ['Breads & pastries', 'Custom cakes', 'Wedding cakes', 'Party trays', 'Special orders'],
    trust: ['Baked in house', 'Custom orders welcome', 'Family recipes'],
    menu: true,
  },
  bar: {
    label: 'Bar',
    palette: 'lux',
    tagline: 'Good drinks. Better company.',
    services: ['Craft cocktails', 'Local beer on tap', 'Happy hour', 'Live music', 'Private bookings'],
    trust: ['Happy hour daily', 'Local taps', 'Book the space'],
    menu: true,
  },
  salon: {
    label: 'Hair Salon',
    palette: 'lux',
    tagline: 'Leave looking like the best version of you',
    services: ['Cuts & styling', 'Colour & highlights', 'Balayage', 'Blowouts', 'Treatments', 'Special occasion styling'],
    trust: ['Online booking', 'Experienced stylists', 'Walk-ins welcome'],
    booking: true,
  },
  barber: {
    label: 'Barbershop',
    palette: 'slate',
    tagline: 'Sharp cuts, no waiting around',
    services: ['Haircuts', 'Beard trim & shape', 'Hot towel shave', 'Kids cuts', 'Line-ups', 'Grey blending'],
    trust: ['Walk-ins welcome', 'Book online', 'Cash & card'],
    booking: true,
  },
  spa: {
    label: 'Spa & Beauty',
    palette: 'care',
    tagline: 'An hour that resets your whole week',
    services: ['Massage therapy', 'Facials', 'Waxing', 'Body treatments', 'Couples packages', 'Gift cards'],
    trust: ['Licensed therapists', 'Online booking', 'Gift cards available'],
    booking: true,
  },
  nails: {
    label: 'Nail Salon',
    palette: 'lux',
    tagline: 'Nails that last past the weekend',
    services: ['Manicures', 'Pedicures', 'Gel & dip powder', 'Acrylic full set', 'Nail art', 'Group bookings'],
    trust: ['Sanitised tools', 'Walk-ins welcome', 'Group parties'],
    booking: true,
  },
  gym: {
    label: 'Fitness',
    palette: 'fire',
    tagline: 'Show up. We handle the rest.',
    services: ['Open gym membership', 'Personal training', 'Group classes', 'Strength & conditioning', 'Nutrition coaching', 'Day passes'],
    trust: ['Free first class', 'No long contracts', 'Open early & late'],
    booking: true,
  },
  dentist: {
    label: 'Dental',
    palette: 'care',
    tagline: 'Gentle dentistry for the whole family',
    services: ['Cleanings & exams', 'Fillings & crowns', 'Teeth whitening', 'Emergency dental', 'Root canals', 'Kids dentistry'],
    trust: ['New patients welcome', 'Most insurance accepted', 'Emergency appointments'],
    booking: true,
  },
  chiropractor: {
    label: 'Chiropractic',
    palette: 'care',
    tagline: 'Get back to moving without pain',
    services: ['Spinal adjustments', 'Back & neck pain', 'Sports injuries', 'Auto accident recovery', 'Massage therapy', 'Posture correction'],
    trust: ['Same-week appointments', 'Insurance accepted', 'Personalised plans'],
    booking: true,
  },
  veterinary: {
    label: 'Veterinary',
    palette: 'care',
    tagline: 'Care your pet actually looks forward to',
    services: ['Wellness exams', 'Vaccinations', 'Dental care', 'Surgery', 'Spay & neuter', 'Urgent care'],
    trust: ['Compassionate care', 'Same-day sick visits', 'All pets welcome'],
    booking: true,
  },
  daycare: {
    label: 'Childcare',
    palette: 'green',
    tagline: 'A safe, happy place to spend the day',
    services: ['Full-day care', 'Half-day programs', 'Before & after school', 'Summer programs', 'Infant care', 'Preschool curriculum'],
    trust: ['Licensed & inspected', 'Background-checked staff', 'Tours available'],
    booking: true,
  },
  florist: {
    label: 'Florist',
    palette: 'lux',
    tagline: 'Flowers that say it better',
    services: ['Bouquets & arrangements', 'Weddings', 'Funeral & sympathy', 'Same-day delivery', 'Subscriptions', 'Corporate accounts'],
    trust: ['Same-day delivery', 'Fresh daily', 'Custom arrangements'],
  },
  pest_control: {
    label: 'Pest Control',
    palette: 'green',
    tagline: 'Gone, and staying gone',
    services: ['Ant & roach control', 'Rodent removal', 'Termite treatment', 'Bed bugs', 'Wasp & hornet nests', 'Quarterly plans'],
    trust: ['Licensed applicators', 'Pet & family safe options', 'Free inspections'],
  },
  moving: {
    label: 'Moving',
    palette: 'slate',
    tagline: 'Moving day without the stress',
    services: ['Local moves', 'Long distance', 'Packing services', 'Loading & unloading', 'Furniture assembly', 'Storage'],
    trust: ['Licensed & insured', 'Flat-rate quotes', 'No hidden fees'],
  },
  locksmith: {
    label: 'Locksmith',
    palette: 'slate',
    tagline: 'Locked out? We are minutes away',
    services: ['Emergency lockouts', 'Rekeying', 'Lock installation', 'Car key replacement', 'Safes', 'Commercial access control'],
    trust: ['24/7 service', 'Fast arrival', 'Licensed & bonded'],
    emergency: true,
  },
  photography: {
    label: 'Photography',
    palette: 'slate',
    tagline: 'Photos you will actually print',
    services: ['Portraits', 'Weddings', 'Family sessions', 'Headshots', 'Events', 'Product photography'],
    trust: ['Booking now', 'Fast turnaround', 'Print packages'],
    booking: true,
  },
  contractor: {
    label: 'Construction',
    palette: 'trade',
    tagline: 'Built right, finished on time',
    services: ['Kitchen remodels', 'Bathroom remodels', 'Additions', 'Decks & patios', 'Flooring', 'Drywall & painting'],
    trust: ['Licensed & insured', 'Free estimates', 'Written warranty'],
  },
  laundry: {
    label: 'Laundry & Dry Cleaning',
    palette: 'clean',
    tagline: 'Clean clothes, zero effort',
    services: ['Wash & fold', 'Dry cleaning', 'Alterations', 'Pickup & delivery', 'Comforters & bedding', 'Commercial accounts'],
    trust: ['Next-day service', 'Pickup & delivery', 'Care guarantee'],
  },
  tattoo: {
    label: 'Tattoo Studio',
    palette: 'slate',
    tagline: 'Custom work, clean shop',
    services: ['Custom tattoos', 'Cover-ups', 'Fine line', 'Traditional & neo-traditional', 'Piercings', 'Touch-ups'],
    trust: ['Licensed & sterile', 'Consultations free', 'Portfolio on request'],
    booking: true,
  },
  generic: {
    label: 'Local Business',
    palette: 'trade',
    tagline: 'Serving the neighbourhood with pride',
    services: ['Our services', 'Free consultation', 'Local & family owned'],
    trust: ['Locally owned', 'Fair pricing', 'Friendly service'],
  },
};

/** OSM tag combinations that map to a niche. Order matters: first match wins. */
const TAG_RULES = [
  ['craft', { plumber: 'plumber', electrician: 'electrician', hvac: 'hvac', roofer: 'roofing', gardener: 'landscaping', carpenter: 'contractor', painter: 'contractor', builder: 'contractor', locksmith: 'locksmith', photographer: 'photography', tiler: 'contractor', floorer: 'contractor', caterer: 'restaurant' }],
  ['shop', { car_repair: 'auto_repair', tyres: 'auto_repair', car_parts: 'auto_repair', hairdresser: 'salon', beauty: 'spa', massage: 'spa', nails: 'nails', tattoo: 'tattoo', bakery: 'bakery', butcher: 'restaurant', florist: 'florist', laundry: 'laundry', dry_cleaning: 'laundry', pet_grooming: 'veterinary', funeral_directors: 'generic', garden_centre: 'landscaping', hardware: 'contractor', doityourself: 'contractor' }],
  ['amenity', { restaurant: 'restaurant', fast_food: 'restaurant', cafe: 'cafe', bar: 'bar', pub: 'bar', ice_cream: 'cafe', dentist: 'dentist', doctors: 'dentist', clinic: 'dentist', veterinary: 'veterinary', childcare: 'daycare', kindergarten: 'daycare', driving_school: 'generic' }],
  ['healthcare', { dentist: 'dentist', chiropractor: 'chiropractor', physiotherapist: 'chiropractor', doctor: 'dentist', veterinary: 'veterinary', optometrist: 'dentist', podiatrist: 'chiropractor' }],
  ['leisure', { fitness_centre: 'gym', sports_centre: 'gym', dance: 'gym' }],
  ['office', { estate_agent: 'generic', insurance: 'generic', lawyer: 'generic', accountant: 'generic', company: 'generic' }],
  ['tourism', { hotel: 'generic', guest_house: 'generic', motel: 'generic' }],
];

/** Keyword fallbacks read from the business name when tags are too generic. */
const NAME_HINTS = [
  [/\bplumb/i, 'plumber'],
  [/\belectric/i, 'electrician'],
  [/\bhvac|heating|air condition|furnace\b/i, 'hvac'],
  [/\broof/i, 'roofing'],
  [/\blandscap|lawn care|tree service\b/i, 'landscaping'],
  [/\bclean(ing|ers)?\b|\bmaid/i, 'cleaning'],
  [/\btow(ing)?\b|wrecker/i, 'towing'],
  [/\bpest|exterminat|termite/i, 'pest_control'],
  [/\bmovers?\b|\bmoving\b/i, 'moving'],
  [/\blocksmith\b/i, 'locksmith'],
  [/\bbarber/i, 'barber'],
  [/\bsalon|hair studio/i, 'salon'],
  [/\bnails?\b/i, 'nails'],
  [/\bspa\b|\bmassage\b/i, 'spa'],
  [/\bgym\b|fitness|crossfit/i, 'gym'],
  [/\bdental|dentist/i, 'dentist'],
  [/\bchiroprac/i, 'chiropractor'],
  [/\bvet(erinary)?\b|animal hospital/i, 'veterinary'],
  [/\bphotograph/i, 'photography'],
  [/\bconstruction|remodel|contracting|renovat/i, 'contractor'],
  [/\bbakery|bake shop|patisserie/i, 'bakery'],
  [/\bcafe|coffee|espresso/i, 'cafe'],
  [/\bpizza|grill|kitchen|diner|taqueria|bbq|restaurant/i, 'restaurant'],
  [/\btattoo/i, 'tattoo'],
  [/\bflorist|flowers\b/i, 'florist'],
  [/\blaundr|dry clean/i, 'laundry'],
];

/**
 * Decide which niche an OSM element belongs to.
 *
 * Tags win when they are specific. Vague tags like `office=company` fall
 * through to the business name, which is where a roofer tagged as a generic
 * office actually announces itself.
 */
export function classify(tags = {}) {
  let fromTags = null;
  for (const [key, values] of TAG_RULES) {
    const value = tags[key];
    if (value && values[value]) { fromTags = values[value]; break; }
  }
  if (fromTags && fromTags !== 'generic') return fromTags;

  const name = tags.name || '';
  for (const [pattern, niche] of NAME_HINTS) {
    if (pattern.test(name)) return niche;
  }
  if (fromTags) return fromTags;

  // Any named shop/craft/office we did not recognise is still a valid prospect.
  if (tags.shop || tags.craft || tags.office || tags.amenity || tags.healthcare) return 'generic';
  return null;
}

export function getNiche(key) {
  return NICHES[key] || NICHES.generic;
}

export function getPalette(key) {
  return PALETTES[getNiche(key).palette] || PALETTES.trade;
}

/**
 * How much a website is typically worth to this niche, used for lead scoring.
 * Trades that sell high-ticket emergency jobs feel the absence of a site most.
 */
export const NICHE_VALUE = {
  plumber: 10, electrician: 10, hvac: 10, roofing: 10, contractor: 9, towing: 9,
  locksmith: 9, pest_control: 8, moving: 8, dentist: 8, chiropractor: 8,
  landscaping: 7, cleaning: 7, auto_repair: 7, veterinary: 7, daycare: 7,
  photography: 6, salon: 6, spa: 6, gym: 6, tattoo: 5, nails: 5, barber: 5,
  restaurant: 5, bakery: 4, cafe: 4, bar: 4, florist: 4, laundry: 4, generic: 3,
};

export const NICHE_KEYS = Object.keys(NICHES);
