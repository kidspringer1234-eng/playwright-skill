/**
 * Lead scoring, 0-100.
 *
 * The score answers one question: how likely is this business to say yes to a
 * $500 site? It rewards (a) a real gap to fix, (b) a way to reach them, and
 * (c) evidence they have money and customers.
 */

const { isHighValue } = require('./categories');

const GAP_POINTS = {
  none: 40,
  broken: 38,
  parked: 36,
  social_only: 32,
  directory: 30,
  live_weak: 16,
  live: 0,
};

function scoreLead(lead) {
  const reasons = [];
  let score = 0;

  // 1. Size of the gap.
  const gap = GAP_POINTS[lead.websiteStatus] ?? 0;
  score += gap;
  if (gap > 0) reasons.push(`${lead.websiteDetail} (+${gap})`);

  // 2. Can you actually reach them?
  if (lead.phoneE164) {
    score += 15;
    reasons.push('Phone number available (+15)');
  }
  if (lead.email) {
    score += 8;
    reasons.push('Email address available (+8)');
  }
  if (lead.social && Object.keys(lead.social).length) {
    score += 4;
    reasons.push('Social profile to reference (+4)');
  }

  // 3. Evidence of a real, active business.
  const reviews = Number(lead.reviews) || 0;
  if (reviews >= 50) {
    score += 18;
    reasons.push(`${reviews} reviews - established demand (+18)`);
  } else if (reviews >= 15) {
    score += 12;
    reasons.push(`${reviews} reviews - active customer base (+12)`);
  } else if (reviews > 0) {
    score += 5;
    reasons.push(`${reviews} reviews (+5)`);
  }

  const rating = Number(lead.rating) || 0;
  if (rating >= 4.5) {
    score += 8;
    reasons.push(`${rating}★ rating - great reviews to showcase (+8)`);
  } else if (rating >= 4.0) {
    score += 5;
    reasons.push(`${rating}★ rating (+5)`);
  }

  // 4. Industry job value - a roofer's single job pays for the site many times over.
  if (isHighValue(lead.industry)) {
    score += 10;
    reasons.push('High-ticket industry - fast payback on $500 (+10)');
  }

  // 5. Complete address means a real storefront and a local-SEO angle.
  if (lead.street && lead.city) {
    score += 7;
    reasons.push('Full street address - local SEO angle (+7)');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  return {
    score,
    tier: score >= 70 ? 'A' : score >= 50 ? 'B' : 'C',
    reasons,
  };
}

/** Sort helper: best leads first, ties broken by review count. */
function byScoreDesc(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  return (Number(b.reviews) || 0) - (Number(a.reviews) || 0);
}

module.exports = { scoreLead, byScoreDesc, GAP_POINTS };
