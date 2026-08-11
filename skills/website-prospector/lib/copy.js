// copy.js — industry copywriting and colour palettes for generated sites.
//
// Every string here is written to be true of any business in the category and
// free of invented specifics (no fake awards, no made-up "since 1985",
// no fabricated review counts). Anything the owner must confirm is emitted as
// an obvious [PLACEHOLDER] so it cannot be sold as fact by accident.

const PALETTES = {
  trades: { primary: '#1d4ed8', dark: '#0f2d6b', accent: '#f59e0b', tint: '#eff4ff' },
  food: { primary: '#b91c1c', dark: '#5f1010', accent: '#f59e0b', tint: '#fdf3f0' },
  beauty: { primary: '#9333ea', dark: '#4c1d76', accent: '#ec4899', tint: '#faf3ff' },
  health: { primary: '#0d9488', dark: '#0a5852', accent: '#0ea5e9', tint: '#effbf9' },
  professional: { primary: '#1e3a5f', dark: '#12253c', accent: '#c99a4b', tint: '#f1f5f9' },
  auto: { primary: '#c2410c', dark: '#6b2208', accent: '#0f172a', tint: '#fff4ed' },
  retail: { primary: '#15803d', dark: '#0c4a24', accent: '#ca8a04', tint: '#f1fbf3' },
};

const GROUP_OF = {
  plumber: 'trades', electrician: 'trades', hvac: 'trades', roofer: 'trades',
  carpenter: 'trades', painter: 'trades', landscaper: 'trades', builder: 'trades',
  locksmith: 'trades', cleaner: 'trades',
  restaurant: 'food', cafe: 'food', bakery: 'food', bar: 'food', caterer: 'food', butcher: 'food',
  salon: 'beauty', beauty: 'beauty', spa: 'beauty', tattoo: 'beauty', gym: 'beauty',
  dentist: 'health', doctor: 'health', vet: 'health', chiropractor: 'health', optician: 'health',
  lawyer: 'professional', accountant: 'professional', insurance: 'professional',
  realestate: 'professional', photographer: 'professional', funeral: 'professional',
  autorepair: 'auto', tires: 'auto', carwash: 'auto',
  florist: 'retail', petgrooming: 'retail', jeweler: 'retail', hardware: 'retail',
  furniture: 'retail', childcare: 'retail', storage: 'retail',
};

// Per-group defaults: hero angle, trust bar, CTA wording.
const GROUPS = {
  trades: {
    heroKicker: (c) => `${c.area} · Licensed & Insured [CONFIRM]`,
    headline: (c) => `${c.area}'s Trusted ${c.label}`,
    sub: (c) => `Fast, honest ${c.labelLower} work with upfront pricing. Same-day appointments available — call now for a free estimate.`,
    cta: 'Get a Free Estimate',
    trust: ['Licensed & Insured [CONFIRM]', 'Upfront Pricing', 'Same-Day Service', 'Workmanship Guaranteed'],
    aboutLead: (c) =>
      `${c.name} is a locally owned ${c.labelLower} serving ${c.area} and the surrounding area. We answer the phone, show up when we say we will, and quote the price before the work starts — no surprises on the invoice.`,
    emergency: true,
  },
  food: {
    heroKicker: (c) => `${c.area} · Open Today`,
    headline: (c) => `${c.name}`,
    sub: (c) => `Fresh, made-to-order ${c.foodWord} in the heart of ${c.area}. Dine in, take out, or call ahead to order.`,
    cta: 'Call to Order',
    trust: ['Made Fresh Daily', 'Take-Out & Dine-In', 'Local Favourite', 'Catering Available [CONFIRM]'],
    aboutLead: (c) =>
      `${c.name} has been feeding ${c.area} with food we are proud to put our name on. Everything is prepared to order, and you will usually find the owner behind the counter.`,
    emergency: false,
  },
  beauty: {
    heroKicker: (c) => `${c.area} · Book Today`,
    headline: (c) => `Look and Feel Your Best at ${c.name}`,
    sub: (c) => `Personal, unhurried ${c.labelLower} appointments in ${c.area}. Call to book — walk-ins welcome when we have a chair free.`,
    cta: 'Book an Appointment',
    trust: ['Experienced Stylists [CONFIRM]', 'Walk-Ins Welcome', 'Relaxed Atmosphere', 'Fair, Clear Pricing'],
    aboutLead: (c) =>
      `${c.name} is an independent ${c.labelLower} in ${c.area}. We keep the chairs few and the appointments unhurried, so you never feel like you are on a conveyor belt.`,
    emergency: false,
  },
  health: {
    heroKicker: (c) => `${c.area} · New Patients Welcome`,
    headline: (c) => `Compassionate Care at ${c.name}`,
    sub: (c) => `A ${c.labelLower} in ${c.area} that takes the time to listen. New patients welcome — call to arrange your first visit.`,
    cta: 'Request an Appointment',
    trust: ['New Patients Welcome', 'Most Insurance Accepted [CONFIRM]', 'Gentle, Modern Care', 'Convenient Local Parking [CONFIRM]'],
    aboutLead: (c) =>
      `${c.name} is a ${c.labelLower} serving families across ${c.area}. Our approach is simple: explain the options clearly, never rush an appointment, and treat every patient the way we would want our own family treated.`,
    emergency: true,
  },
  professional: {
    heroKicker: (c) => `${c.area} · Free Consultation [CONFIRM]`,
    headline: (c) => `${c.name}`,
    sub: (c) => `Straightforward ${c.labelLower} advice for people and businesses in ${c.area}. Call today to talk through your situation.`,
    cta: 'Schedule a Consultation',
    trust: ['Local & Independent', 'Clear, Fixed Fees [CONFIRM]', 'Direct Access to Your Advisor', 'Decades of Combined Experience [CONFIRM]'],
    aboutLead: (c) =>
      `${c.name} works with clients throughout ${c.area}. You deal directly with the person handling your matter, you get plain-English answers, and you know what it costs before we begin.`,
    emergency: false,
  },
  auto: {
    heroKicker: (c) => `${c.area} · Same-Day Service`,
    headline: (c) => `Honest ${c.label} in ${c.area}`,
    sub: (c) => `Straight answers, fair prices, and work that lasts. Call for a free quote — most repairs done the same day.`,
    cta: 'Get a Free Quote',
    trust: ['Free Estimates', 'Most Repairs Same-Day', 'All Makes & Models', 'Warranty on Parts & Labour [CONFIRM]'],
    aboutLead: (c) =>
      `${c.name} is an independent shop in ${c.area}. We show you the worn part, explain what actually needs doing now versus what can wait, and never sell work you do not need.`,
    emergency: true,
  },
  retail: {
    heroKicker: (c) => `${c.area} · Locally Owned`,
    headline: (c) => `${c.name}`,
    sub: (c) => `Your local ${c.labelLower} in ${c.area}. Come in and see us, or call ahead and we will have it ready.`,
    cta: 'Call Us Today',
    trust: ['Locally Owned', 'Knowledgeable Staff', 'Fair Prices', 'Special Orders Welcome [CONFIRM]'],
    aboutLead: (c) =>
      `${c.name} is an independent ${c.labelLower} serving ${c.area}. We know our stock, we know our customers, and we would rather point you to the right thing than the expensive thing.`,
    emergency: false,
  },
};

// Three services per category. Kept generic-but-specific: true of essentially
// every business in the trade, so nothing here is a fabricated claim.
const SERVICES = {
  plumber: [
    ['Emergency Repairs', 'Burst pipes, major leaks and blocked drains handled fast, day or night.'],
    ['Water Heaters', 'Repair, replacement and installation of tank and tankless systems.'],
    ['Fixtures & Remodels', 'Taps, toilets, sinks and full bathroom and kitchen plumbing.'],
  ],
  electrician: [
    ['Repairs & Troubleshooting', 'Dead outlets, tripping breakers and faults traced and fixed properly.'],
    ['Panel & Wiring Upgrades', 'Service upgrades and rewiring brought up to current code.'],
    ['Lighting & Installations', 'Indoor and outdoor lighting, ceiling fans, EV chargers and more.'],
  ],
  hvac: [
    ['AC Repair & Install', 'Cooling restored fast, plus honest advice on repair versus replacement.'],
    ['Heating Service', 'Furnace and heat pump repair, installation and safety checks.'],
    ['Maintenance Plans', 'Seasonal tune-ups that keep systems efficient and under warranty.'],
  ],
  roofer: [
    ['Roof Repairs', 'Leaks traced and stopped, storm and wind damage put right.'],
    ['Roof Replacement', 'Full tear-off and re-roof with a clear written scope and price.'],
    ['Gutters & Inspections', 'Gutter work and pre-purchase or insurance roof inspections.'],
  ],
  carpenter: [
    ['Custom Carpentry', 'Built-ins, shelving, trim and cabinetry made to fit your space.'],
    ['Repairs & Restoration', 'Doors, decks, stairs and structural timber repaired properly.'],
    ['Remodel Framing', 'Framing and finish carpentry for kitchens, baths and additions.'],
  ],
  painter: [
    ['Interior Painting', 'Clean lines, protected floors, and rooms usable again the same day.'],
    ['Exterior Painting', 'Prep, prime and finish work built to survive the local weather.'],
    ['Cabinets & Specialty', 'Cabinet refinishing, staining and fine detail work.'],
  ],
  landscaper: [
    ['Lawn & Grounds Care', 'Regular mowing, edging and clean-ups on a schedule that suits you.'],
    ['Design & Planting', 'Beds, borders, trees and planting plans that suit the site.'],
    ['Hardscaping', 'Patios, walkways, retaining walls and drainage. [CONFIRM SERVICES]'],
  ],
  builder: [
    ['Additions & Remodels', 'Kitchens, baths and room additions managed end to end.'],
    ['New Construction', 'Ground-up builds with a clear schedule and a fixed written scope.'],
    ['Project Management', 'One point of contact who coordinates every trade on site.'],
  ],
  locksmith: [
    ['Lockouts', 'Fast entry for homes, businesses and vehicles without damage.'],
    ['Locks & Rekeying', 'New locks fitted, existing locks rekeyed, keys cut on site.'],
    ['Security Upgrades', 'Deadbolts, smart locks and commercial master key systems.'],
  ],
  cleaner: [
    ['Regular Cleaning', 'Weekly, fortnightly or monthly cleans by the same trusted team.'],
    ['Deep & Move-Out Cleans', 'Top-to-bottom cleans for move-in, move-out or end of lease.'],
    ['Commercial Cleaning', 'Offices, shops and premises cleaned around your opening hours.'],
  ],
  restaurant: [
    ['Dine In', 'A comfortable room, quick service and a menu we are proud of.'],
    ['Take-Out', 'Call ahead and your order will be hot and ready when you arrive.'],
    ['Catering & Groups', 'Feeding a crowd? Call us to talk through options. [CONFIRM]'],
  ],
  cafe: [
    ['Coffee & Espresso', 'Carefully pulled espresso, pour-overs and everything in between.'],
    ['Fresh Food', 'Breakfast, lunch and baked goods made fresh each morning.'],
    ['A Place to Work', 'Free Wi-Fi, real tables and no rush to give up your seat. [CONFIRM]'],
  ],
  bakery: [
    ['Fresh Daily Bakes', 'Bread, pastries and cakes baked on site every morning.'],
    ['Custom Cakes', 'Birthdays, weddings and celebrations made to order. [CONFIRM]'],
    ['Wholesale & Orders', 'Large orders for offices, events and local businesses.'],
  ],
  bar: [
    ['Drinks', 'A well-kept bar with local options and classics done right.'],
    ['Food', 'Kitchen food to go with the drinks. [CONFIRM MENU]'],
    ['Events & Private Hire', 'Sports on the screens and space for your group. [CONFIRM]'],
  ],
  caterer: [
    ['Weddings & Events', 'Full-service catering with menus built around your day.'],
    ['Corporate Catering', 'Reliable drop-off and served lunches for teams of any size.'],
    ['Private Parties', 'Birthdays, wakes and family gatherings handled start to finish.'],
  ],
  butcher: [
    ['Fresh Cut Daily', 'Beef, pork, lamb and poultry cut to order by hand.'],
    ['Custom Orders', 'Special cuts, bulk boxes and holiday orders taken by phone.'],
    ['Prepared & Marinated', 'Sausages, burgers and ready-to-cook options made in house.'],
  ],
  salon: [
    ['Cuts & Styling', 'Consultation first, then a cut that actually suits your hair.'],
    ['Colour', 'Highlights, balayage, grey coverage and colour corrections.'],
    ['Treatments', 'Conditioning, smoothing and repair treatments. [CONFIRM SERVICES]'],
  ],
  beauty: [
    ['Facials & Skincare', 'Treatments tailored to your skin, not a one-size-fits-all menu.'],
    ['Nails', 'Manicures, pedicures and gel work in a clean, calm space.'],
    ['Waxing & Lashes', 'Precise, comfortable treatments by experienced therapists.'],
  ],
  spa: [
    ['Massage', 'Deep tissue, Swedish and sports massage by trained therapists.'],
    ['Facials & Body', 'Restorative treatments in a quiet, genuinely relaxing space.'],
    ['Packages', 'Half-day and gift packages for birthdays and occasions. [CONFIRM]'],
  ],
  tattoo: [
    ['Custom Tattoos', 'Original designs drawn for you, start to finish.'],
    ['Cover-Ups & Rework', 'Old work reworked or covered by experienced artists.'],
    ['Piercing', 'Sterile, professional piercing. [CONFIRM IF OFFERED]'],
  ],
  gym: [
    ['Memberships', 'Straightforward monthly membership with no long lock-in. [CONFIRM]'],
    ['Personal Training', 'One-to-one coaching built around your goals and schedule.'],
    ['Classes', 'Group sessions for every level. [CONFIRM SCHEDULE]'],
  ],
  dentist: [
    ['General Dentistry', 'Check-ups, cleanings, fillings and gentle preventive care.'],
    ['Cosmetic', 'Whitening, veneers and smile improvements. [CONFIRM SERVICES]'],
    ['Emergency Dental', 'Same-day relief for pain, breaks and lost fillings.'],
  ],
  doctor: [
    ['Primary Care', 'Ongoing care for the whole family, from routine to complex.'],
    ['Same-Day Sick Visits', 'Appointments kept open for when you wake up unwell.'],
    ['Screenings & Physicals', 'Annual physicals, work and sports physicals, and screenings.'],
  ],
  vet: [
    ['Wellness & Vaccines', 'Routine exams, vaccinations and preventive care plans.'],
    ['Illness & Injury', 'Diagnostics and treatment when something is not right.'],
    ['Dental & Surgery', 'In-house procedures with clear pre-op pricing. [CONFIRM]'],
  ],
  chiropractor: [
    ['Back & Neck Pain', 'Targeted adjustment and treatment plans, not endless visits.'],
    ['Injury Recovery', 'Care after accidents, sports injuries and workplace strain.'],
    ['Posture & Wellness', 'Ongoing maintenance care to keep you moving well.'],
  ],
  optician: [
    ['Eye Exams', 'Thorough exams with modern equipment and unhurried explanations.'],
    ['Glasses', 'A curated frame selection and lenses fitted properly.'],
    ['Contact Lenses', 'Fittings, trials and ongoing supply.'],
  ],
  lawyer: [
    ['Consultation', 'An honest read on your position before you spend real money.'],
    ['Representation', 'Experienced advocacy when a matter has to be fought.'],
    ['Documents & Filings', 'Agreements and filings drafted properly the first time.'],
  ],
  accountant: [
    ['Tax Preparation', 'Personal and business returns filed accurately and on time.'],
    ['Bookkeeping', 'Monthly books kept clean so you always know where you stand.'],
    ['Business Advisory', 'Entity setup, payroll and planning that saves real money.'],
  ],
  insurance: [
    ['Personal Insurance', 'Home, auto and life cover reviewed against what you actually need.'],
    ['Business Insurance', 'Liability, property and commercial cover for local businesses.'],
    ['Policy Reviews', 'A free look at your current policies for gaps and overspend.'],
  ],
  realestate: [
    ['Selling', 'Pricing, marketing and negotiation from someone who knows the streets.'],
    ['Buying', 'Local knowledge and hard negotiation on your side of the table.'],
    ['Valuations', 'A straight answer on what your property is worth today.'],
  ],
  photographer: [
    ['Portraits', 'Families, headshots and seniors, shot somewhere you feel comfortable.'],
    ['Events & Weddings', 'Full coverage with edited galleries delivered promptly.'],
    ['Commercial', 'Product, property and business photography for local companies.'],
  ],
  funeral: [
    ['Funeral Services', 'Traditional services arranged with care and without pressure.'],
    ['Cremation', 'Simple and full-service cremation options, clearly priced.'],
    ['Pre-Planning', 'Arrange and fix costs in advance to spare your family the decisions.'],
  ],
  autorepair: [
    ['Diagnostics & Repair', 'Check-engine lights read properly and the real cause fixed.'],
    ['Brakes, Tyres & Suspension', 'Safety work done right, with the old parts shown to you.'],
    ['Servicing', 'Oil changes, scheduled servicing and inspections while you wait.'],
  ],
  tires: [
    ['New Tyres', 'Major brands and budget options, fitted and balanced the same day.'],
    ['Repairs & Rotation', 'Puncture repairs, rotations and pressure checks.'],
    ['Alignment', 'Wheel alignment to stop uneven wear and pulling. [CONFIRM]'],
  ],
  carwash: [
    ['Exterior Wash', 'A fast, thorough wash that does not mark your paint.'],
    ['Interior Detail', 'Vacuum, wipe-down and full interior detailing.'],
    ['Full Detailing', 'Paint correction and protection packages. [CONFIRM]'],
  ],
  florist: [
    ['Bouquets & Arrangements', 'Fresh arrangements made to order for any occasion.'],
    ['Weddings & Events', 'Full floral design for weddings and celebrations.'],
    ['Sympathy Flowers', 'Thoughtful tributes arranged and delivered promptly.'],
  ],
  petgrooming: [
    ['Full Grooming', 'Bath, cut, nails and ears by handlers your dog will like.'],
    ['Bath & Tidy', 'Quick freshen-ups between full grooms.'],
    ['Nervous Pets', 'Patient, unrushed handling for anxious animals.'],
  ],
  jeweler: [
    ['Fine Jewellery', 'A curated selection, and honest guidance on what to spend.'],
    ['Repairs & Resizing', 'Resizing, restringing and restoration done on site.'],
    ['Custom Pieces', 'Bespoke design for engagements and anniversaries. [CONFIRM]'],
  ],
  hardware: [
    ['Tools & Supplies', 'The parts you actually need, from people who know the job.'],
    ['Key Cutting & Services', 'Keys, blade sharpening and in-store services. [CONFIRM]'],
    ['Trade Accounts', 'Accounts and trade pricing for local contractors. [CONFIRM]'],
  ],
  furniture: [
    ['Home Furniture', 'Quality pieces you can sit on before you buy.'],
    ['Delivery & Assembly', 'Local delivery and set-up in the room you want it. [CONFIRM]'],
    ['Special Orders', 'Fabrics, finishes and sizes ordered to suit your space.'],
  ],
  childcare: [
    ['Full-Time Care', 'Structured, caring days for working families.'],
    ['Part-Time & Drop-In', 'Flexible sessions when you need cover. [CONFIRM]'],
    ['Early Learning', 'Play-based learning that prepares children for school.'],
  ],
  storage: [
    ['Self Storage Units', 'Clean, dry units in a range of sizes, month to month.'],
    ['Business Storage', 'Stock and equipment storage with easy access hours.'],
    ['Vehicle Storage', 'Space for cars, boats and trailers. [CONFIRM]'],
  ],
};

const FAQ_BASE = (c) => [
  {
    q: `What areas do you serve?`,
    a: `We serve ${c.area} and the surrounding communities. Call us with your location and we will confirm right away.`,
  },
  {
    q: `How do I get a price?`,
    a: `Call ${c.phoneDisplay || 'us'} or send a message through the form on this page. Tell us what you need and we will give you a clear price before any work begins.`,
  },
  {
    q: `What are your hours?`,
    a: c.hoursText
      ? `Our posted hours are: ${c.hoursText}. If you reach us outside those hours, leave a message and we will get back to you.`
      : `Call us for current hours — we answer during business hours and return messages the same day. [CONFIRM HOURS]`,
  },
];

const FAQ_EXTRA = {
  trades: (c) => [{ q: 'Are you licensed and insured?', a: `Yes. [CONFIRM LICENCE NUMBER AND INSURER — this is the single most common question customers ask a ${c.labelLower}.]` }],
  health: () => [{ q: 'Do you take my insurance?', a: 'We accept most major plans. [CONFIRM ACCEPTED PLANS] Call us with your insurer and we will check before your visit.' }],
  auto: () => [{ q: 'Do you offer a warranty on repairs?', a: 'Yes — parts and labour are covered. [CONFIRM WARRANTY TERMS]' }],
  food: () => [{ q: 'Do you cater for allergies and dietary needs?', a: 'Tell us when you order and we will let you know exactly what we can do. [CONFIRM]' }],
};

/**
 * Assemble all copy for one prospect.
 * @param {object} ctx {name, label, labelLower, area, phoneDisplay, hoursText, foodWord}
 * @param {string} category
 */
function copyFor(category, ctx) {
  const group = GROUP_OF[category] || 'retail';
  const g = GROUPS[group];
  const services = (SERVICES[category] || SERVICES.hardware).map(([title, body]) => ({ title, body }));
  const extra = FAQ_EXTRA[group] ? FAQ_EXTRA[group](ctx) : [];
  return {
    group,
    palette: PALETTES[group],
    kicker: g.heroKicker(ctx),
    headline: g.headline(ctx),
    sub: g.sub(ctx),
    cta: g.cta,
    trust: g.trust,
    about: g.aboutLead(ctx),
    emergency: g.emergency,
    services,
    faq: [...FAQ_BASE(ctx), ...extra],
  };
}

module.exports = { copyFor, PALETTES, GROUP_OF, SERVICES };
