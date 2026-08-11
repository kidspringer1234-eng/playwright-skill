// categories.js
// Maps friendly business categories to OpenStreetMap tag filters.
//
// OSM is the data source because it is openly licensed (ODbL) and explicitly
// allows programmatic querying. Scraping Google Maps / Yelp results instead
// would violate their terms of service.

const CATEGORIES = {
  // --- Home services: highest-value leads, almost never have good sites ---
  plumber: { tags: [['craft', 'plumber']], label: 'Plumber', value: 5 },
  electrician: { tags: [['craft', 'electrician']], label: 'Electrician', value: 5 },
  hvac: { tags: [['craft', 'hvac']], label: 'HVAC Contractor', value: 5 },
  roofer: { tags: [['craft', 'roofer']], label: 'Roofing Contractor', value: 5 },
  carpenter: { tags: [['craft', 'carpenter']], label: 'Carpenter', value: 4 },
  painter: { tags: [['craft', 'painter']], label: 'Painting Contractor', value: 4 },
  landscaper: { tags: [['craft', 'gardener']], label: 'Landscaper', value: 4 },
  builder: { tags: [['craft', 'builder']], label: 'General Contractor', value: 5 },
  locksmith: { tags: [['craft', 'locksmith'], ['shop', 'locksmith']], label: 'Locksmith', value: 4 },
  cleaner: { tags: [['craft', 'cleaning'], ['shop', 'dry_cleaning'], ['shop', 'laundry']], label: 'Cleaning Service', value: 4 },

  // --- Food & drink ---
  restaurant: { tags: [['amenity', 'restaurant']], label: 'Restaurant', value: 3 },
  cafe: { tags: [['amenity', 'cafe']], label: 'Cafe', value: 3 },
  bakery: { tags: [['shop', 'bakery']], label: 'Bakery', value: 3 },
  bar: { tags: [['amenity', 'bar'], ['amenity', 'pub']], label: 'Bar', value: 3 },
  caterer: { tags: [['craft', 'caterer']], label: 'Caterer', value: 4 },
  butcher: { tags: [['shop', 'butcher']], label: 'Butcher', value: 3 },

  // --- Beauty & wellness ---
  salon: { tags: [['shop', 'hairdresser']], label: 'Hair Salon', value: 3 },
  beauty: { tags: [['shop', 'beauty']], label: 'Beauty Salon', value: 3 },
  spa: { tags: [['leisure', 'spa'], ['shop', 'massage']], label: 'Spa', value: 4 },
  tattoo: { tags: [['shop', 'tattoo']], label: 'Tattoo Studio', value: 3 },
  gym: { tags: [['leisure', 'fitness_centre']], label: 'Gym', value: 4 },

  // --- Health ---
  dentist: { tags: [['amenity', 'dentist']], label: 'Dental Practice', value: 5 },
  doctor: { tags: [['amenity', 'doctors']], label: 'Medical Practice', value: 5 },
  vet: { tags: [['amenity', 'veterinary']], label: 'Veterinary Clinic', value: 5 },
  chiropractor: { tags: [['healthcare', 'chiropractor']], label: 'Chiropractor', value: 5 },
  optician: { tags: [['shop', 'optician']], label: 'Optician', value: 4 },

  // --- Professional services ---
  lawyer: { tags: [['office', 'lawyer']], label: 'Law Firm', value: 5 },
  accountant: { tags: [['office', 'accountant'], ['office', 'tax_advisor']], label: 'Accountant', value: 5 },
  insurance: { tags: [['office', 'insurance']], label: 'Insurance Agency', value: 4 },
  realestate: { tags: [['office', 'estate_agent']], label: 'Real Estate Agency', value: 5 },
  photographer: { tags: [['craft', 'photographer']], label: 'Photographer', value: 4 },
  funeral: { tags: [['shop', 'funeral_directors']], label: 'Funeral Home', value: 5 },

  // --- Auto ---
  autorepair: { tags: [['shop', 'car_repair']], label: 'Auto Repair Shop', value: 5 },
  tires: { tags: [['shop', 'tyres']], label: 'Tire Shop', value: 4 },
  carwash: { tags: [['amenity', 'car_wash']], label: 'Car Wash', value: 3 },

  // --- Retail & other ---
  florist: { tags: [['shop', 'florist']], label: 'Florist', value: 3 },
  petgrooming: { tags: [['shop', 'pet_grooming']], label: 'Pet Groomer', value: 4 },
  jeweler: { tags: [['shop', 'jewelry']], label: 'Jeweler', value: 3 },
  hardware: { tags: [['shop', 'hardware'], ['shop', 'doityourself']], label: 'Hardware Store', value: 3 },
  furniture: { tags: [['shop', 'furniture']], label: 'Furniture Store', value: 3 },
  childcare: { tags: [['amenity', 'childcare']], label: 'Childcare', value: 4 },
  storage: { tags: [['shop', 'storage_rental']], label: 'Storage Facility', value: 3 },
};

// Named bundles so you can sweep a whole vertical in one command.
const PRESETS = {
  home_services: ['plumber', 'electrician', 'hvac', 'roofer', 'carpenter', 'painter', 'landscaper', 'builder', 'locksmith', 'cleaner'],
  food: ['restaurant', 'cafe', 'bakery', 'bar', 'caterer', 'butcher'],
  beauty: ['salon', 'beauty', 'spa', 'tattoo', 'gym'],
  health: ['dentist', 'doctor', 'vet', 'chiropractor', 'optician'],
  professional: ['lawyer', 'accountant', 'insurance', 'realestate', 'photographer', 'funeral'],
  auto: ['autorepair', 'tires', 'carwash'],
  retail: ['florist', 'petgrooming', 'jeweler', 'hardware', 'furniture', 'childcare', 'storage'],
  // The default sweep: trades and practices that can comfortably justify $500.
  best_bets: ['plumber', 'electrician', 'hvac', 'roofer', 'builder', 'autorepair', 'dentist', 'lawyer', 'accountant', 'landscaper', 'spa', 'vet'],
};

/**
 * Expand a comma-separated list of categories/presets into concrete keys.
 * @param {string} input e.g. "home_services,dentist" or "all"
 * @returns {string[]} category keys
 */
function resolveCategories(input) {
  if (!input || input === 'all') return Object.keys(CATEGORIES);
  const out = new Set();
  for (const raw of String(input).split(',')) {
    const key = raw.trim().toLowerCase();
    if (!key) continue;
    if (PRESETS[key]) {
      PRESETS[key].forEach((c) => out.add(c));
    } else if (CATEGORIES[key]) {
      out.add(key);
    } else {
      throw new Error(
        `Unknown category "${key}". Categories: ${Object.keys(CATEGORIES).join(', ')}. Presets: ${Object.keys(PRESETS).join(', ')}`
      );
    }
  }
  return [...out];
}

module.exports = { CATEGORIES, PRESETS, resolveCategories };
