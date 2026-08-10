'use strict';

/**
 * Content packs. Each pack turns a bare OSM record (a name, a phone number and
 * a category tag) into enough copy, structure and colour to render a credible
 * business website without inventing facts about the business.
 *
 * `ticket` is a rough indicator of how much a customer is worth to that trade;
 * it feeds lead scoring, because a roofer closes a $500 site far more readily
 * than a used-book shop.
 */

const PACKS = {
  salon: {
    label: 'Salon & Beauty',
    ticket: 2,
    palette: { accent: '#b04a6f', tint: '#fdf3f6', ink: '#2a1a20' },
    kicker: 'Local salon',
    headline: (n) => `Leave looking like the best version of you`,
    sub: (n, city) =>
      `${n} is a neighbourhood salon in ${city}. Call ahead to book your chair.`,
    services: [
      { icon: 'scissors', title: 'Cuts & Styling', desc: 'Precision cuts and finishes for every hair type, tailored in the chair.' },
      { icon: 'sparkle', title: 'Colour & Highlights', desc: 'Full colour, balayage, highlights and root touch-ups with a free consult.' },
      { icon: 'heart', title: 'Treatments', desc: 'Deep conditioning, keratin and scalp treatments that keep hair healthy.' },
      { icon: 'star', title: 'Special Occasions', desc: 'Wedding, prom and event styling — book early for weekends.' },
      { icon: 'smile', title: 'Waxing & Brows', desc: 'Brow shaping, tinting and waxing by appointment.' },
      { icon: 'calendar', title: 'Easy Booking', desc: 'Call or text to book. Same-week openings are usually available.' },
    ],
    faq: [
      { q: 'Do you take walk-ins?', a: 'Call and ask what is open today — booking ahead is the safest way to get the time you want.' },
      { q: 'How far ahead should I book?', a: 'A few days is usually plenty. Weekends and event styling fill up faster.' },
      { q: 'What forms of payment do you take?', a: 'Cash and all major cards. Ask about gift certificates.' },
    ],
    cta: 'Book your appointment',
  },

  restaurant: {
    label: 'Restaurant & Bar',
    ticket: 2,
    palette: { accent: '#a8412a', tint: '#fdf4f1', ink: '#2b1a15' },
    kicker: 'Local kitchen',
    headline: () => `Real food, made here, served hot`,
    sub: (n, city) =>
      `${n} serves ${city} one plate at a time. Dine in, carry out, or call ahead.`,
    services: [
      { icon: 'utensils', title: 'Dine In', desc: 'A full menu served in a room that actually feels like your neighbourhood.' },
      { icon: 'bag', title: 'Carry Out', desc: 'Call your order in and it will be boxed and waiting at the counter.' },
      { icon: 'users', title: 'Large Parties', desc: 'Groups and private events welcome — call ahead so we can set the room.' },
      { icon: 'truck', title: 'Catering', desc: 'Trays and platters for offices, game days and family gatherings.' },
      { icon: 'star', title: 'Daily Specials', desc: 'Ask what the kitchen is running today — it changes with what is fresh.' },
      { icon: 'calendar', title: 'Open Most Days', desc: 'Check the hours below before you head over.' },
    ],
    faq: [
      { q: 'Do you take reservations?', a: 'Call ahead for larger parties. Smaller tables are usually first come, first served.' },
      { q: 'Can I order for pickup?', a: 'Yes — phone your order in and it will be ready at the counter.' },
      { q: 'Do you cater events?', a: 'We do. Call with your headcount and date and we will put a quote together.' },
    ],
    cta: 'Call to order',
  },

  cafe: {
    label: 'Cafe & Bakery',
    ticket: 1,
    palette: { accent: '#7a5230', tint: '#fbf6f0', ink: '#2a2018' },
    kicker: 'Coffee & bakery',
    headline: () => `Your morning, done properly`,
    sub: (n, city) =>
      `${n} bakes and brews fresh every morning in ${city}. Grab a seat or take it to go.`,
    services: [
      { icon: 'coffee', title: 'Espresso & Drip', desc: 'Pulled to order, from a straight black cup to whatever you like it as.' },
      { icon: 'sparkle', title: 'Fresh Baked Daily', desc: 'Pastries, breads and sweets out of the oven every morning.' },
      { icon: 'bag', title: 'Grab & Go', desc: 'Fast counter service when you have eight minutes and a meeting.' },
      { icon: 'calendar', title: 'Custom Orders', desc: 'Cakes and trays for birthdays, offices and events — order a few days ahead.' },
      { icon: 'users', title: 'Room to Sit', desc: 'A quiet corner for a laptop, a book, or a long conversation.' },
      { icon: 'star', title: 'Local Favourites', desc: 'Ask what regulars order. They are usually right.' },
    ],
    faq: [
      { q: 'Do you take custom cake orders?', a: 'Yes — give us a few days notice and call with the details.' },
      { q: 'Is there Wi-Fi?', a: 'Ask at the counter and we will get you the password.' },
      { q: 'What time do you open?', a: 'See the hours below — mornings are our busiest stretch.' },
    ],
    cta: 'See hours & location',
  },

  trades: {
    label: 'Home Services & Trades',
    ticket: 3,
    palette: { accent: '#0e5aa7', tint: '#f1f6fc', ink: '#111c2b' },
    kicker: 'Licensed & local',
    headline: () => `Fixed right the first time`,
    sub: (n, city) =>
      `${n} serves ${city} and the surrounding area. Straight answers, fair quotes, no surprise line items.`,
    services: [
      { icon: 'wrench', title: 'Repairs', desc: 'Diagnose the actual problem, quote it, fix it. No upselling you into a replacement.' },
      { icon: 'home', title: 'Installations', desc: 'New fixtures and systems installed to code and cleaned up after.' },
      { icon: 'bolt', title: 'Emergency Service', desc: 'Call when something breaks at the worst possible time. We answer the phone.' },
      { icon: 'shield', title: 'Inspections', desc: 'Know what shape things are in before it becomes an expensive weekend.' },
      { icon: 'clock', title: 'On-Time Arrival', desc: 'A real appointment window, and a call if we are running behind.' },
      { icon: 'tag', title: 'Upfront Pricing', desc: 'You approve the number before any work starts.' },
    ],
    faq: [
      { q: 'Do you give free estimates?', a: 'Call with the details and we will tell you what it takes to get you a number.' },
      { q: 'How fast can you get out here?', a: 'Same or next day for most calls, and sooner for emergencies.' },
      { q: 'Are you licensed and insured?', a: 'Ask when you call and we will walk you through our licensing and coverage.' },
    ],
    cta: 'Get a free quote',
  },

  landscaping: {
    label: 'Landscaping & Lawn',
    ticket: 3,
    palette: { accent: '#2f7a3f', tint: '#f2f8f3', ink: '#16241a' },
    kicker: 'Lawn & landscape',
    headline: () => `A yard you are glad to come home to`,
    sub: (n, city) =>
      `${n} keeps properties across ${city} sharp — weekly mowing through full landscape builds.`,
    services: [
      { icon: 'leaf', title: 'Mowing & Maintenance', desc: 'Weekly or bi-weekly service that keeps the whole property tidy.' },
      { icon: 'sparkle', title: 'Landscape Design', desc: 'Beds, plantings and hardscape that fit the house and the climate.' },
      { icon: 'droplet', title: 'Irrigation', desc: 'Install, repair, seasonal start-up and winterisation.' },
      { icon: 'truck', title: 'Clean-Ups', desc: 'Spring and fall clean-ups, hauling and storm debris removal.' },
      { icon: 'home', title: 'Mulch & Beds', desc: 'Edging, mulching and bed refreshes that hold their shape all season.' },
      { icon: 'calendar', title: 'Seasonal Contracts', desc: 'Lock in the season and stop thinking about it.' },
    ],
    faq: [
      { q: 'Do you do one-time visits?', a: 'Yes, though seasonal contracts get priority scheduling and better rates.' },
      { q: 'How do you quote a yard?', a: 'We look at size, slope and what shape it is in. Call and we will schedule a walk-through.' },
      { q: 'Do you handle snow?', a: 'Ask — many crews run plowing and salting through the winter.' },
    ],
    cta: 'Get a free estimate',
  },

  auto: {
    label: 'Auto Repair',
    ticket: 3,
    palette: { accent: '#24476b', tint: '#f2f5f9', ink: '#141c26' },
    kicker: 'Independent shop',
    headline: () => `An honest shop that shows you the old part`,
    sub: (n, city) =>
      `${n} is an independent repair shop in ${city}. Work explained before it starts, and priced before it starts.`,
    services: [
      { icon: 'car', title: 'Diagnostics', desc: 'Find the real cause of the light on your dash before spending a dollar on parts.' },
      { icon: 'wrench', title: 'Brakes & Suspension', desc: 'Pads, rotors, struts and alignment — the parts that keep you stopping straight.' },
      { icon: 'droplet', title: 'Oil & Fluids', desc: 'Routine service done fast, with an actual inspection while it is on the lift.' },
      { icon: 'bolt', title: 'Engine & Electrical', desc: 'Starting, charging and drivability problems tracked down properly.' },
      { icon: 'shield', title: 'Pre-Purchase Checks', desc: 'Thinking of buying used? Bring it by before you sign anything.' },
      { icon: 'tag', title: 'Written Estimates', desc: 'You see the number and approve it before we turn a wrench.' },
    ],
    faq: [
      { q: 'Do I need an appointment?', a: 'Call first — it saves you sitting in the waiting room behind three other cars.' },
      { q: 'Do you warranty your work?', a: 'Ask about the terms on parts and labour when you drop the car off.' },
      { q: 'Can you work on my make?', a: 'Most domestic and import makes. Call with the year and model.' },
    ],
    cta: 'Call the shop',
  },

  cleaning: {
    label: 'Cleaning Services',
    ticket: 2,
    palette: { accent: '#0f8080', tint: '#f0f8f8', ink: '#122323' },
    kicker: 'Cleaning service',
    headline: () => `Come home to a place that feels new`,
    sub: (n, city) =>
      `${n} cleans homes and offices across ${city}. The same crew, the same standard, every visit.`,
    services: [
      { icon: 'sparkle', title: 'Recurring Cleans', desc: 'Weekly, bi-weekly or monthly, with the same crew each visit.' },
      { icon: 'home', title: 'Deep Cleaning', desc: 'The baseboards, the vents, the inside of the oven — everything that gets skipped.' },
      { icon: 'truck', title: 'Move In / Move Out', desc: 'Turn the place over so you get the deposit back.' },
      { icon: 'briefcase', title: 'Commercial', desc: 'Offices and storefronts cleaned after hours on your schedule.' },
      { icon: 'shield', title: 'Vetted Staff', desc: 'Ask about our screening, bonding and insurance before you hand over a key.' },
      { icon: 'check', title: 'Satisfaction Checked', desc: 'Not right? Tell us within 24 hours and we come back.' },
    ],
    faq: [
      { q: 'Do I need to be home?', a: 'No. Most clients arrange a key or code once they know the crew.' },
      { q: 'Do you bring supplies?', a: 'Yes, everything comes with us unless you prefer we use your products.' },
      { q: 'How is pricing set?', a: 'By size and condition. Call for a walk-through and a flat quote.' },
    ],
    cta: 'Get a free quote',
  },

  dental: {
    label: 'Dental Practice',
    ticket: 3,
    palette: { accent: '#0d7ea8', tint: '#f0f7fa', ink: '#10222a' },
    kicker: 'Family dentistry',
    headline: () => `Dentistry without the dread`,
    sub: (n, city) =>
      `${n} treats families across ${city} — cleanings through restorative work, explained before it happens.`,
    services: [
      { icon: 'tooth', title: 'Cleanings & Exams', desc: 'Routine preventive care with digital imaging and a plain-language review.' },
      { icon: 'sparkle', title: 'Cosmetic', desc: 'Whitening, veneers and bonding for the things that bother you in photos.' },
      { icon: 'shield', title: 'Fillings & Crowns', desc: 'Restorative work matched to your existing teeth.' },
      { icon: 'smile', title: 'Kids Welcome', desc: 'Gentle first visits that do not set a child up to fear the chair.' },
      { icon: 'bolt', title: 'Emergency Care', desc: 'Broken tooth or sudden pain — call and we will work you in.' },
      { icon: 'tag', title: 'Insurance & Plans', desc: 'Ask which plans we accept — costs are laid out before treatment begins.' },
    ],
    faq: [
      { q: 'Are you accepting new patients?', a: 'Call the office — we will tell you the soonest new-patient opening.' },
      { q: 'Do you take my insurance?', a: 'Give us the plan name on the phone and we will check it for you.' },
      { q: 'What if I have not been in years?', a: 'That is most new patients. No lectures — we start where you are.' },
    ],
    cta: 'Request an appointment',
  },

  medical: {
    label: 'Health Practice',
    ticket: 3,
    palette: { accent: '#146b6b', tint: '#f0f7f6', ink: '#112322' },
    kicker: 'Patient care',
    headline: () => `Care that takes the time to listen`,
    sub: (n, city) =>
      `${n} sees patients in ${city} with appointments long enough to actually cover what brought you in.`,
    services: [
      { icon: 'heart', title: 'Consultations', desc: 'A full history and an unhurried conversation before any plan is made.' },
      { icon: 'check', title: 'Treatment Plans', desc: 'A clear path forward, with the reasoning explained in plain language.' },
      { icon: 'calendar', title: 'Follow-Up Care', desc: 'Regular check-ins so progress is measured, not assumed.' },
      { icon: 'users', title: 'Family Patients', desc: 'Care across ages, with records kept together where it helps.' },
      { icon: 'shield', title: 'Referrals', desc: 'When you need a specialist, we make the connection ourselves.' },
      { icon: 'tag', title: 'Insurance Help', desc: 'Front desk verifies coverage and explains costs up front.' },
    ],
    faq: [
      { q: 'Are you taking new patients?', a: 'Call the office and we will tell you the next available new-patient slot.' },
      { q: 'What should I bring?', a: 'Photo ID, insurance card, and a list of current medications.' },
      { q: 'Do you offer telehealth?', a: 'Ask when you call — some visit types can be handled remotely.' },
    ],
    cta: 'Request an appointment',
  },

  wellness: {
    label: 'Wellness & Therapy',
    ticket: 2,
    palette: { accent: '#6b4f9e', tint: '#f6f3fb', ink: '#1f1a2b' },
    kicker: 'Wellness studio',
    headline: () => `An hour that puts you back together`,
    sub: (n, city) =>
      `${n} works with clients in ${city} on pain, stress and recovery — one focused session at a time.`,
    services: [
      { icon: 'heart', title: 'Therapeutic Sessions', desc: 'Targeted work on the areas actually causing the problem.' },
      { icon: 'sparkle', title: 'Relaxation', desc: 'A full session built around unwinding rather than fixing.' },
      { icon: 'shield', title: 'Injury Recovery', desc: 'Progressive work alongside whatever your physician has prescribed.' },
      { icon: 'users', title: 'Packages', desc: 'Multi-session packages for people working through something ongoing.' },
      { icon: 'calendar', title: 'Flexible Hours', desc: 'Evening and weekend slots for people with day jobs.' },
      { icon: 'award', title: 'Trained Practitioners', desc: 'Ask about credentials, training and insurance when you book.' },
    ],
    faq: [
      { q: 'How long is a session?', a: 'Most run 60 minutes; 90-minute sessions are available on request.' },
      { q: 'What should I wear?', a: 'Comfortable clothing. Anything specific will be covered when you book.' },
      { q: 'Do you take gift certificates?', a: 'Yes — call to purchase one over the phone.' },
    ],
    cta: 'Book a session',
  },

  fitness: {
    label: 'Gym & Studio',
    ticket: 2,
    palette: { accent: '#c2410c', tint: '#fdf4ef', ink: '#2a170e' },
    kicker: 'Training studio',
    headline: () => `Show up. We handle the rest`,
    sub: (n, city) =>
      `${n} trains people in ${city} at every starting point — first week to competition prep.`,
    services: [
      { icon: 'dumbbell', title: 'Open Gym', desc: 'Full floor access with equipment that is maintained and not always occupied.' },
      { icon: 'users', title: 'Group Classes', desc: 'Coached sessions on a weekly schedule, scaled to whoever is in the room.' },
      { icon: 'star', title: 'Personal Training', desc: 'One-on-one programming built around your goal and your schedule.' },
      { icon: 'calendar', title: 'Flexible Memberships', desc: 'Month-to-month options without a year-long trap.' },
      { icon: 'heart', title: 'Beginners Welcome', desc: 'A real onboarding session so nobody has to guess at form.' },
      { icon: 'award', title: 'Coaching That Watches', desc: 'Coaches who correct your form before something gets injured.' },
    ],
    faq: [
      { q: 'Can I try a class first?', a: 'Call to ask about a trial session and what it costs.' },
      { q: 'Is there a contract?', a: 'Month-to-month options are available. Ask what fits.' },
      { q: 'What are the hours?', a: 'See the schedule below or call for staffed hours.' },
    ],
    cta: 'Start with a free trial',
  },

  pet: {
    label: 'Pet Services',
    ticket: 2,
    palette: { accent: '#a4573a', tint: '#fbf5f1', ink: '#271a13' },
    kicker: 'Pet care',
    headline: () => `They are family. We treat them that way.`,
    sub: (n, city) =>
      `${n} looks after pets across ${city} with the patience their owners would want.`,
    services: [
      { icon: 'paw', title: 'Routine Care', desc: 'Regular visits that keep small problems from becoming expensive ones.' },
      { icon: 'sparkle', title: 'Grooming', desc: 'Baths, cuts, nails and ears, handled calmly with nervous animals.' },
      { icon: 'shield', title: 'Preventive Health', desc: 'Vaccinations, parasite prevention and wellness checks on schedule.' },
      { icon: 'home', title: 'Boarding & Daycare', desc: 'A supervised place to leave them when you cannot take them along.' },
      { icon: 'bolt', title: 'Urgent Visits', desc: 'Call when something is wrong — we will tell you whether to come in now.' },
      { icon: 'heart', title: 'Patient Handling', desc: 'Anxious and senior animals get the extra minutes they need.' },
    ],
    faq: [
      { q: 'Do I need an appointment?', a: 'Yes for most services. Call and we will find the soonest slot.' },
      { q: 'What records do you need?', a: 'Bring vaccination records if you are coming from another provider.' },
      { q: 'Do you handle anxious pets?', a: 'Regularly. Mention it when booking so we can schedule accordingly.' },
    ],
    cta: 'Call to book',
  },

  childcare: {
    label: 'Childcare & Learning',
    ticket: 3,
    palette: { accent: '#c2790b', tint: '#fdf7ec', ink: '#2a2010' },
    kicker: 'Childcare',
    headline: () => `A place you feel good about dropping them off`,
    sub: (n, city) =>
      `${n} cares for children in ${city} in small groups, with staff who know every child by name.`,
    services: [
      { icon: 'smile', title: 'Daily Care', desc: 'Structured days with room for play, rest and actual attention.' },
      { icon: 'book', title: 'Early Learning', desc: 'Age-appropriate curriculum that gets them ready for the next step.' },
      { icon: 'users', title: 'Small Groups', desc: 'Ratios low enough that staff know every child by name and habit.' },
      { icon: 'calendar', title: 'Flexible Schedules', desc: 'Full-time, part-time and before/after school options.' },
      { icon: 'shield', title: 'Safety First', desc: 'Ask about licensing, staff screening and entry security on your tour.' },
      { icon: 'message', title: 'Daily Updates', desc: 'You hear how the day actually went, not just that it went fine.' },
    ],
    faq: [
      { q: 'Do you have openings?', a: 'Call for current availability by age group — spots move quickly.' },
      { q: 'Can I tour first?', a: 'Please do. Call and we will schedule a walk-through.' },
      { q: 'What are the hours?', a: 'See below, and ask about early drop-off or late pickup.' },
    ],
    cta: 'Schedule a tour',
  },

  professional: {
    label: 'Professional Services',
    ticket: 3,
    palette: { accent: '#1e3a5f', tint: '#f2f5f9', ink: '#111823' },
    kicker: 'Professional services',
    headline: () => `Straight advice from someone local`,
    sub: (n, city) =>
      `${n} advises individuals and small businesses in ${city}. Clear scope, clear fees, no meter running on every phone call.`,
    services: [
      { icon: 'briefcase', title: 'Consultations', desc: 'A first conversation to establish what you actually need.' },
      { icon: 'check', title: 'Ongoing Support', desc: 'A relationship, not a transaction — someone who knows your file.' },
      { icon: 'shield', title: 'Compliance', desc: 'Deadlines tracked and filings handled before they become urgent.' },
      { icon: 'users', title: 'Small Business', desc: 'Practical guidance sized for owner-operated businesses.' },
      { icon: 'tag', title: 'Transparent Fees', desc: 'You know the cost structure before engaging.' },
      { icon: 'award', title: 'Local & Available', desc: 'Someone you can sit down with in person, not a call centre.' },
    ],
    faq: [
      { q: 'Is the first consultation free?', a: 'Call and ask — most initial conversations are brief and no-cost.' },
      { q: 'How are fees structured?', a: 'Depends on the engagement. We put it in writing before starting.' },
      { q: 'Do you work with small businesses?', a: 'Regularly — a large share of our clients are owner-operated.' },
    ],
    cta: 'Schedule a consultation',
  },

  lodging: {
    label: 'Lodging',
    ticket: 3,
    palette: { accent: '#7c5e3b', tint: '#faf6f0', ink: '#241c13' },
    kicker: 'Stay local',
    headline: () => `A place to stay that is not a chain hotel`,
    sub: (n, city) =>
      `${n} hosts guests in ${city} — clean rooms, real hosts, and advice on where to eat.`,
    services: [
      { icon: 'bed', title: 'Comfortable Rooms', desc: 'Clean, quiet and set up for actual sleep.' },
      { icon: 'coffee', title: 'Breakfast', desc: 'Ask what is included — most stays start with something warm.' },
      { icon: 'pin', title: 'Well Located', desc: 'Close to what brought you to town in the first place.' },
      { icon: 'users', title: 'Groups & Events', desc: 'Multiple rooms for weddings, reunions and work trips.' },
      { icon: 'message', title: 'Direct Booking', desc: 'Call us directly and skip the booking-site fees.' },
      { icon: 'star', title: 'Local Knowledge', desc: 'Hosts who will tell you where locals actually eat.' },
    ],
    faq: [
      { q: 'How do I book?', a: 'Call or email directly — booking with us is usually cheaper than the big sites.' },
      { q: 'What is the cancellation policy?', a: 'Ask when booking; we will confirm it in writing.' },
      { q: 'Is parking available?', a: 'Call to confirm parking for your dates.' },
    ],
    cta: 'Check availability',
  },

  retail: {
    label: 'Local Retail',
    ticket: 1,
    palette: { accent: '#6d28d9', tint: '#f6f3fd', ink: '#1e1630' },
    kicker: 'Local shop',
    headline: () => `The kind of shop worth the trip`,
    sub: (n, city) =>
      `${n} is an independent shop in ${city}. Come in, ask questions, get a real answer.`,
    services: [
      { icon: 'bag', title: 'Curated Selection', desc: 'Chosen by someone who uses this stuff, not by a corporate planogram.' },
      { icon: 'users', title: 'Real Advice', desc: 'Tell us what you are trying to do and we will point you at the right thing.' },
      { icon: 'tag', title: 'Fair Pricing', desc: 'Competitive prices without a scavenger hunt for a coupon code.' },
      { icon: 'phone', title: 'Call to Check Stock', desc: 'Save the drive — call and we will look on the shelf for you.' },
      { icon: 'sparkle', title: 'Special Orders', desc: 'Not on the shelf? We can usually get it in.' },
      { icon: 'heart', title: 'Locally Owned', desc: 'Your money stays in the neighbourhood.' },
    ],
    faq: [
      { q: 'Can you order something for me?', a: 'Usually yes. Call with the details and we will check availability.' },
      { q: 'Do you offer returns?', a: 'Yes — bring your receipt and we will sort it out.' },
      { q: 'Are you open weekends?', a: 'See the hours below or give us a call.' },
    ],
    cta: 'Call the shop',
  },

  general: {
    label: 'Local Business',
    ticket: 2,
    palette: { accent: '#155e75', tint: '#f1f7f9', ink: '#12212a' },
    kicker: 'Locally owned',
    headline: () => `Local, dependable, and easy to reach`,
    sub: (n, city) =>
      `${n} serves customers in and around ${city}. Give us a call and we will take care of it.`,
    services: [
      { icon: 'check', title: 'Quality Work', desc: 'Done properly the first time, by people who live here too.' },
      { icon: 'phone', title: 'Easy to Reach', desc: 'A real person answers the phone during business hours.' },
      { icon: 'tag', title: 'Fair Pricing', desc: 'Clear pricing agreed before any work begins.' },
      { icon: 'clock', title: 'On Schedule', desc: 'We show up when we say we will.' },
      { icon: 'users', title: 'Locally Owned', desc: 'Independent and accountable to the people we serve.' },
      { icon: 'star', title: 'Repeat Customers', desc: 'Most of our work comes from people sending their neighbours.' },
    ],
    faq: [
      { q: 'What areas do you serve?', a: 'The surrounding area — call and we will confirm we cover your address.' },
      { q: 'How do I get a quote?', a: 'Call or email with the details and we will get you a number.' },
      { q: 'What are your hours?', a: 'See the hours listed below, or call to confirm.' },
    ],
    cta: 'Call us today',
  },
};

/** OSM tag value -> pack key. Checked in tag-key priority order. */
const TAG_MAP = {
  shop: {
    hairdresser: 'salon',
    beauty: 'salon',
    nail_salon: 'salon',
    tattoo: 'salon',
    massage: 'wellness',
    bakery: 'cafe',
    coffee: 'cafe',
    pastry: 'cafe',
    confectionery: 'cafe',
    deli: 'cafe',
    butcher: 'retail',
    car_repair: 'auto',
    car_parts: 'auto',
    tyres: 'auto',
    motorcycle_repair: 'auto',
    laundry: 'cleaning',
    dry_cleaning: 'cleaning',
    florist: 'retail',
    pet: 'pet',
    pet_grooming: 'pet',
    garden_centre: 'landscaping',
    travel_agency: 'professional',
    estate_agent: 'professional',
    insurance: 'professional',
    funeral_directors: 'professional',
    photo: 'retail',
  },
  craft: {
    plumber: 'trades',
    electrician: 'trades',
    hvac: 'trades',
    carpenter: 'trades',
    roofer: 'trades',
    painter: 'trades',
    builder: 'trades',
    handicraft: 'trades',
    tiler: 'trades',
    stonemason: 'trades',
    window_construction: 'trades',
    metal_construction: 'trades',
    locksmith: 'trades',
    gardener: 'landscaping',
    caterer: 'restaurant',
    photographer: 'retail',
    cleaning: 'cleaning',
  },
  amenity: {
    restaurant: 'restaurant',
    fast_food: 'restaurant',
    pub: 'restaurant',
    bar: 'restaurant',
    cafe: 'cafe',
    ice_cream: 'cafe',
    dentist: 'dental',
    doctors: 'medical',
    veterinary: 'pet',
    animal_boarding: 'pet',
    childcare: 'childcare',
    driving_school: 'childcare',
    car_wash: 'auto',
  },
  healthcare: {
    dentist: 'dental',
    doctor: 'medical',
    physiotherapist: 'medical',
    chiropractor: 'medical',
    podiatrist: 'medical',
    optometrist: 'medical',
    psychotherapist: 'wellness',
    alternative: 'wellness',
  },
  leisure: {
    fitness_centre: 'fitness',
    dance: 'fitness',
    sports_centre: 'fitness',
  },
  office: {
    lawyer: 'professional',
    accountant: 'professional',
    insurance: 'professional',
    financial: 'professional',
    estate_agent: 'professional',
    employment_agency: 'professional',
    travel_agent: 'professional',
    architect: 'professional',
    it: 'professional',
    company: 'professional',
  },
  tourism: {
    guest_house: 'lodging',
    bed_and_breakfast: 'lodging',
    apartment: 'lodging',
  },
};

const TAG_PRIORITY = [
  'healthcare',
  'craft',
  'amenity',
  'leisure',
  'office',
  'tourism',
  'shop',
];

/**
 * Chooses the content pack for an OSM element. Falls back to `retail` for any
 * unrecognised `shop=*` value and `general` for everything else.
 */
function resolvePack(tags = {}) {
  for (const key of TAG_PRIORITY) {
    const value = tags[key];
    if (!value) continue;
    const mapped = TAG_MAP[key] && TAG_MAP[key][value];
    if (mapped) return { key: mapped, ...PACKS[mapped] };
    if (key === 'shop') return { key: 'retail', ...PACKS.retail };
  }
  return { key: 'general', ...PACKS.general };
}

/** Human label for the raw OSM category, e.g. `car_repair` -> `Car Repair`. */
function categoryLabel(tags = {}) {
  for (const key of TAG_PRIORITY) {
    const value = tags[key];
    if (value && value !== 'yes') {
      return value
        .split('_')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    }
  }
  return 'Local Business';
}

module.exports = { PACKS, resolvePack, categoryLabel, TAG_MAP, TAG_PRIORITY };
