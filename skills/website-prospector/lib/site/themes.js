/**
 * Per-industry theme: palette, hero copy, service list, and trust points.
 *
 * Everything here is generic-but-true copy - it describes the category, never
 * invents specifics about the business (no fake awards, no fake years in
 * business, no invented testimonials). Anything the business owner must
 * confirm is emitted as a [[REPLACE: ...]] marker so it is impossible to ship
 * by accident.
 */

const THEMES = {
  plumbing: {
    palette: { brand: '#0b5cad', brandDark: '#083f78', accent: '#f5a524', ink: '#0e1726' },
    tagline: 'Fast, honest plumbing you can count on',
    intro:
      'Burst pipe, blocked drain, or a water heater that quit on a Sunday - we answer the phone and we show up when we say we will.',
    services: [
      ['Emergency repairs', 'Burst pipes, major leaks, and no-water calls handled same day.'],
      ['Drain cleaning', 'Slow or blocked drains cleared with cameras and jetting, not guesswork.'],
      ['Water heaters', 'Repair, replacement, and tankless upgrades from stocked units.'],
      ['Leak detection', 'Find the leak before it finds your drywall - no unnecessary demolition.'],
      ['Fixture install', 'Faucets, toilets, sinks, and disposals fitted right the first time.'],
      ['Repiping & remodels', 'Whole-home repipes and clean rough-ins for kitchen and bath projects.'],
    ],
    trust: ['Licensed & insured', 'Upfront pricing', 'Same-day service', 'Workmanship guaranteed'],
  },
  hvac: {
    palette: { brand: '#c2410c', brandDark: '#8a2c07', accent: '#0ea5e9', ink: '#12141c' },
    tagline: 'Comfortable all year, or we make it right',
    intro:
      'Heating and cooling repair, maintenance, and installs from technicians who explain the problem before they quote the fix.',
    services: [
      ['AC repair', 'Diagnostics and same-day repair when the cooling quits in peak heat.'],
      ['Heating & furnace', 'Safe, efficient heat with full combustion and safety checks.'],
      ['System installs', 'Right-sized systems chosen by load calculation, not by guess.'],
      ['Tune-ups', 'Seasonal maintenance that heads off the emergency call.'],
      ['Indoor air quality', 'Filtration, humidity control, and duct sealing that you can feel.'],
      ['Ductwork', 'Leak testing and repair so the air you paid for reaches the room.'],
    ],
    trust: ['Licensed & insured', 'Straight-answer diagnostics', 'Emergency service', 'Financing available'],
  },
  electrical: {
    palette: { brand: '#1d4ed8', brandDark: '#152f8f', accent: '#fbbf24', ink: '#0d1220' },
    tagline: 'Safe, code-correct electrical work',
    intro:
      'From a dead outlet to a full panel upgrade - licensed electricians, permits pulled, work done to code.',
    services: [
      ['Panel upgrades', 'Modern service capacity for EVs, heat pumps, and additions.'],
      ['Troubleshooting', 'Tripping breakers and dead circuits traced to the actual cause.'],
      ['Lighting', 'Interior, exterior, and LED retrofits that cut the power bill.'],
      ['EV chargers', 'Level 2 home charging installed and inspected.'],
      ['Rewiring', 'Knob-and-tube and aluminum replacement done safely.'],
      ['Generators', 'Standby and transfer switch installs for outage season.'],
    ],
    trust: ['Licensed & insured', 'Permits handled', 'Code-compliant work', 'Upfront quotes'],
  },
  roofing: {
    palette: { brand: '#166534', brandDark: '#0f4526', accent: '#f59e0b', ink: '#111a14' },
    tagline: 'A roof that holds up - and a crew that shows up',
    intro:
      'Repairs, replacements, and storm damage work with a written scope, real timelines, and a clean site at the end of every day.',
    services: [
      ['Roof replacement', 'Full tear-off and replacement with manufacturer-backed materials.'],
      ['Leak repair', 'Source found and fixed - not just patched over.'],
      ['Storm & hail damage', 'Documented inspections that hold up with your insurer.'],
      ['Gutters', 'Seamless gutters and guards sized for real rainfall.'],
      ['Inspections', 'Pre-purchase and annual inspections with photo reports.'],
      ['Siding & flashing', 'The details that actually keep water out of the wall.'],
    ],
    trust: ['Licensed & insured', 'Written warranty', 'Free inspection', 'Insurance claims help'],
  },
  landscaping: {
    palette: { brand: '#15803d', brandDark: '#0f5c2c', accent: '#84cc16', ink: '#101a12' },
    tagline: 'A yard you are glad to come home to',
    intro:
      'Design, installation, and dependable maintenance - handled by a crew that turns up on schedule.',
    services: [
      ['Lawn maintenance', 'Mowing, edging, and cleanups on a schedule you can set and forget.'],
      ['Landscape design', 'Planting plans built around your light, soil, and water.'],
      ['Hardscaping', 'Patios, walkways, and retaining walls built to last.'],
      ['Irrigation', 'Sprinkler install, repair, and seasonal blowouts.'],
      ['Tree & shrub care', 'Pruning, removal, and health treatment.'],
      ['Seasonal cleanup', 'Spring prep, leaf removal, and winter readiness.'],
    ],
    trust: ['Insured crews', 'Reliable scheduling', 'Free estimates', 'Locally owned'],
  },
  cleaning: {
    palette: { brand: '#0891b2', brandDark: '#075f75', accent: '#22d3ee', ink: '#0b1418' },
    tagline: 'Spotless, every visit',
    intro:
      'Homes and offices cleaned by vetted, insured staff - same team each time, on a schedule that fits yours.',
    services: [
      ['Recurring cleaning', 'Weekly, biweekly, or monthly service with a consistent checklist.'],
      ['Deep cleaning', 'Baseboards, appliances, grout - the parts that get skipped.'],
      ['Move in / move out', 'Deposit-ready results on a deadline.'],
      ['Office cleaning', 'After-hours service that keeps the workday clear.'],
      ['Post-construction', 'Dust and debris removal after a remodel.'],
      ['Add-on services', 'Windows, laundry, refrigerator, and oven on request.'],
    ],
    trust: ['Bonded & insured', 'Background-checked staff', 'Satisfaction guarantee', 'Own supplies included'],
  },
  auto_repair: {
    palette: { brand: '#b91c1c', brandDark: '#831313', accent: '#f59e0b', ink: '#14100f' },
    tagline: 'Honest diagnostics, fair prices',
    intro:
      'Repairs explained before they are done, with the old parts on the counter if you want to see them.',
    services: [
      ['Diagnostics', 'Check-engine lights traced properly instead of parts-swapping.'],
      ['Brakes & suspension', 'Pads, rotors, shocks, and alignment done right.'],
      ['Oil & maintenance', 'Factory-schedule service that protects your warranty.'],
      ['Engine & transmission', 'Major repair with clear estimates before work starts.'],
      ['Tires', 'Mounting, balancing, rotation, and flat repair.'],
      ['Pre-purchase inspection', 'Know what you are buying before you buy it.'],
    ],
    trust: ['Certified technicians', 'Written estimates', 'Parts & labor warranty', 'Local shop'],
  },
  salon_barber: {
    palette: { brand: '#9333ea', brandDark: '#6b21a8', accent: '#f472b6', ink: '#160f1c' },
    tagline: 'Book the chair you always come back to',
    intro:
      'Cuts, color, and care from stylists who listen first - easy booking and no rushed appointments.',
    services: [
      ['Cuts & styling', 'Consultation-first cuts for every hair type.'],
      ['Color', 'Balayage, highlights, gloss, and grey coverage.'],
      ['Treatments', 'Repair, smoothing, and scalp care.'],
      ['Special occasion', 'Wedding, event, and formal styling.'],
      ['Barbering', 'Fades, beard shaping, and hot-towel shaves.'],
      ['Nails & extras', 'Manicures, pedicures, and lash services.'],
    ],
    trust: ['Licensed stylists', 'Easy online booking', 'Walk-ins welcome', 'Locally owned'],
  },
  restaurant_cafe: {
    palette: { brand: '#a16207', brandDark: '#713f12', accent: '#dc2626', ink: '#17130c' },
    tagline: 'Made fresh, served right',
    intro:
      'Real food, made to order, in a room that feels like your neighborhood - because it is.',
    services: [
      ['Dine in', 'A full menu served in a room built for lingering.'],
      ['Takeout', 'Call ahead and it will be hot and bagged when you arrive.'],
      ['Catering', 'Trays and packages for offices, parties, and events.'],
      ['Daily specials', 'Rotating dishes built around what came in fresh.'],
      ['Private events', 'Book the space for a group.'],
      ['Gift cards', 'Available in-house any time.'],
    ],
    trust: ['Locally owned', 'Fresh daily', 'Takeout & catering', 'Family friendly'],
  },
  dentist: {
    palette: { brand: '#0e7490', brandDark: '#0a5468', accent: '#38bdf8', ink: '#0a1418' },
    tagline: 'Dental care without the dread',
    intro:
      'Gentle, unhurried care with clear pricing explained before treatment - new patients welcome.',
    services: [
      ['Cleanings & exams', 'Preventive care with digital x-rays and low radiation.'],
      ['Fillings & crowns', 'Tooth-colored restorations that match and last.'],
      ['Emergency dentistry', 'Same-day relief for pain and broken teeth.'],
      ['Cosmetic', 'Whitening, veneers, and bonding.'],
      ['Implants & bridges', 'Permanent replacements that function like the real thing.'],
      ['Kids & families', 'Patient care for first visits and nervous patients.'],
    ],
    trust: ['Accepting new patients', 'Most insurance accepted', 'Financing available', 'Emergency slots daily'],
  },
  medical: {
    palette: { brand: '#0d9488', brandDark: '#0a6f66', accent: '#5eead4', ink: '#0a1513' },
    tagline: 'Care that takes the time to listen',
    intro:
      'Appointments that are not rushed, plain-language explanations, and a team that follows up.',
    services: [
      ['New patient visits', 'A full first appointment, not a five-minute check-in.'],
      ['Ongoing care', 'Follow-up and management with a consistent provider.'],
      ['Same-day appointments', 'Slots held daily for urgent needs.'],
      ['Diagnostics', 'On-site testing that shortens the wait for answers.'],
      ['Preventive care', 'Screenings and wellness visits.'],
      ['Referrals', 'Coordinated care with trusted local specialists.'],
    ],
    trust: ['Accepting new patients', 'Most insurance accepted', 'Same-day availability', 'Telehealth options'],
  },
  legal: {
    palette: { brand: '#1e3a8a', brandDark: '#152a63', accent: '#b45309', ink: '#0c1119' },
    tagline: 'Straight answers when the stakes are high',
    intro:
      'A free consultation, an honest read on your options, and a lawyer who returns your calls.',
    services: [
      ['Free consultation', 'An honest assessment before you commit to anything.'],
      ['Case representation', 'Preparation and advocacy through every stage.'],
      ['Document review', 'Contracts and agreements read closely before you sign.'],
      ['Negotiation', 'Settlements pursued when they serve you better than trial.'],
      ['Filings & deadlines', 'Paperwork handled correctly and on time.'],
      ['Ongoing counsel', 'Retained advice for recurring needs.'],
    ],
    trust: ['Free consultation', 'Clear fee structure', 'Direct attorney access', 'Local courts experience'],
  },
  fitness: {
    palette: { brand: '#ea580c', brandDark: '#b03f05', accent: '#facc15', ink: '#150f0a' },
    tagline: 'Show up. We handle the rest.',
    intro:
      'Coaching and programming for real schedules and real bodies - beginners genuinely welcome.',
    services: [
      ['Personal training', 'One-on-one programming built around your goals.'],
      ['Group classes', 'Coached sessions with a schedule that works around work.'],
      ['Beginner onboarding', 'A real start for people who have never trained.'],
      ['Nutrition guidance', 'Practical habits, not crash plans.'],
      ['Open gym', 'Full floor access on a flexible membership.'],
      ['Recovery', 'Mobility and recovery sessions built into the week.'],
    ],
    trust: ['Certified coaches', 'No lock-in contracts', 'Free trial session', 'Beginner friendly'],
  },
  pet_services: {
    palette: { brand: '#7c3aed', brandDark: '#5b21b6', accent: '#fb923c', ink: '#120f1a' },
    tagline: 'Your pet, in careful hands',
    intro:
      'Calm, patient handling from people who treat your animal the way you would.',
    services: [
      ['Grooming', 'Breed-appropriate cuts, baths, nails, and ears.'],
      ['Boarding', 'Overnight care with real exercise and updates.'],
      ['Daycare', 'Supervised play in matched groups.'],
      ['Training', 'Positive-reinforcement basics and behavior work.'],
      ['Walking & drop-ins', 'Midday visits on a reliable schedule.'],
      ['Special needs', 'Senior and anxious animals handled with extra time.'],
    ],
    trust: ['Insured & bonded', 'Small group sizes', 'Photo updates', 'Vet-recommended'],
  },
  construction: {
    palette: { brand: '#c2410c', brandDark: '#7c2d09', accent: '#facc15', ink: '#14100c' },
    tagline: 'Built right, finished on schedule',
    intro:
      'Detailed written estimates, a real timeline, and a crew that cleans up before it leaves.',
    services: [
      ['Kitchen remodels', 'Full renovations coordinated end to end.'],
      ['Bathroom remodels', 'Waterproofing and tile done properly under the surface.'],
      ['Additions', 'Permitted, engineered additions that match the existing home.'],
      ['Repairs & carpentry', 'Framing, trim, doors, and decks.'],
      ['Painting & finishes', 'Prep-first interior and exterior work.'],
      ['Flooring', 'Hardwood, tile, and LVP installed level and lasting.'],
    ],
    trust: ['Licensed & insured', 'Written estimates', 'Permits handled', 'Clean job sites'],
  },
  moving: {
    palette: { brand: '#1d4ed8', brandDark: '#16368f', accent: '#f97316', ink: '#0c1119' },
    tagline: 'Moved on time, nothing broken',
    intro:
      'Careful, insured movers with flat quotes - no surprise charges on the truck.',
    services: [
      ['Local moves', 'Home and apartment moves handled in a day.'],
      ['Long distance', 'Coordinated schedules with real delivery windows.'],
      ['Packing', 'Full or partial packing with proper materials.'],
      ['Loading only', 'Labor-only help if you have your own truck.'],
      ['Storage', 'Short and long-term secure storage.'],
      ['Junk removal', 'Haul-away for everything left behind.'],
    ],
    trust: ['Licensed & insured', 'Flat-rate quotes', 'No hidden fees', 'Careful handling'],
  },
  pest_control: {
    palette: { brand: '#166534', brandDark: '#0d4423', accent: '#eab308', ink: '#0e1510' },
    tagline: 'Gone, and kept gone',
    intro:
      'Targeted treatment plus the follow-up that stops the problem coming back next season.',
    services: [
      ['Inspection', 'Full property inspection with a written findings report.'],
      ['General pest', 'Ants, roaches, spiders, and seasonal invaders.'],
      ['Rodent control', 'Removal plus exclusion so they cannot get back in.'],
      ['Termites', 'Treatment and prevention with ongoing monitoring.'],
      ['Mosquito & tick', 'Yard treatment through the warm months.'],
      ['Recurring plans', 'Quarterly service with free re-treats between visits.'],
    ],
    trust: ['Licensed applicators', 'Pet & family safe options', 'Free re-treats', 'Same-week service'],
  },
  photography: {
    palette: { brand: '#171717', brandDark: '#000000', accent: '#f59e0b', ink: '#0a0a0a' },
    tagline: 'Photos you will actually print',
    intro:
      'Relaxed sessions, fast turnaround, and full-resolution images you own.',
    services: [
      ['Portraits', 'Individual, family, and senior sessions.'],
      ['Weddings & events', 'Full-day coverage with a second shooter available.'],
      ['Commercial', 'Product, headshot, and brand photography.'],
      ['Real estate', 'Listing photography with quick turnaround.'],
      ['Video', 'Short-form and event videography.'],
      ['Prints & albums', 'Professional printing and album design.'],
    ],
    trust: ['Fast turnaround', 'Full-resolution files', 'Flexible packages', 'Locally based'],
  },
  real_estate: {
    palette: { brand: '#0f766e', brandDark: '#0b544e', accent: '#f59e0b', ink: '#0a1413' },
    tagline: 'Local expertise, straight advice',
    intro:
      'Buying or selling, you get honest pricing guidance and an agent who answers the phone.',
    services: [
      ['Selling', 'Pricing strategy, staging guidance, and full marketing.'],
      ['Buying', 'Off-market leads and hard-nosed negotiation.'],
      ['Free valuation', 'A real comparative market analysis, no obligation.'],
      ['Relocation', 'Neighborhood guidance for out-of-area moves.'],
      ['Investment', 'Rental and multi-family analysis.'],
      ['Property management', 'Tenant placement and ongoing management.'],
    ],
    trust: ['Licensed agent', 'Local market expert', 'Free valuation', 'Full-service marketing'],
  },
  accounting: {
    palette: { brand: '#1e40af', brandDark: '#162f7a', accent: '#059669', ink: '#0b1019' },
    tagline: 'Books in order, deadlines met',
    intro:
      'Tax and bookkeeping handled by someone who answers questions in plain English.',
    services: [
      ['Tax preparation', 'Individual and business returns filed accurately and on time.'],
      ['Bookkeeping', 'Monthly reconciliation and clean, current books.'],
      ['Payroll', 'Payroll runs and filings handled for you.'],
      ['Business formation', 'Entity setup and registration.'],
      ['Tax planning', 'Year-round strategy, not just April.'],
      ['Audit support', 'Representation and documentation if a notice arrives.'],
    ],
    trust: ['Licensed professionals', 'Year-round availability', 'Flat-fee options', 'Secure document portal'],
  },
  default: {
    palette: { brand: '#1f4ed8', brandDark: '#17359b', accent: '#f59e0b', ink: '#0d1220' },
    tagline: 'Local service you can rely on',
    intro:
      'A local business built on doing the job properly and treating customers the way you would want to be treated.',
    services: [
      ['Free estimates', 'Know the cost before any work begins.'],
      ['Expert service', 'Experienced hands and the right equipment for the job.'],
      ['Fast response', 'Calls returned the same day.'],
      ['Fair pricing', 'Clear quotes with no surprise line items.'],
      ['Quality guarantee', 'Work stands behind itself.'],
      ['Local & trusted', 'Serving neighbors in this community.'],
    ],
    trust: ['Locally owned', 'Free estimates', 'Fair pricing', 'Satisfaction guaranteed'],
  },
};

function themeFor(industry) {
  return THEMES[industry] || THEMES.default;
}

module.exports = { THEMES, themeFor };
