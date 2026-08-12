"""Website copy generation.

Two modes:

* **Template** (default, free, offline, deterministic) - draws on a per-trade
  service catalogue so the output is specific rather than lorem ipsum. Good
  enough to sell.
* **LLM** (optional) - better prose, costs a fraction of a cent per site.
  Works with Anthropic directly or any OpenAI-compatible endpoint, so you can
  point it at a local gateway and pay nothing.

A rule this module will not break: **no invented testimonials.**

It is tempting to fill a reviews page with "Great service! - Sarah M." and it
would look better. It is also a fabricated endorsement published under a real
business's name, on a real address, with a real phone number. It exposes the
owner to a false-advertising complaint, and it is the single thing most likely
to be spotted by the person you are trying to sell to. So the reviews page
shows the business's real aggregate rating where we have one, and otherwise an
explicitly-labelled empty state for them to fill in.
"""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass, field, asdict

from ..config import Config
from ..models import Lead

log = logging.getLogger(__name__)


@dataclass
class SiteCopy:
    tagline: str = ""
    hero_headline: str = ""
    hero_sub: str = ""
    cta_primary: str = "Call Now"
    cta_secondary: str = "Request a Quote"
    trust_value: str = "Free"
    trust_label: str = "estimates"
    about_paragraphs: list[str] = field(default_factory=list)
    services: list[dict] = field(default_factory=list)
    differentiators: list[dict] = field(default_factory=list)
    service_area_blurb: str = ""
    meta_description: str = ""
    closing_pitch: str = ""
    generated_by: str = "template"

    def to_dict(self) -> dict:
        return asdict(self)


# --------------------------------------------------------------------------
# Per-trade service catalogues. Keyed by theme so a new trade inherits a
# sensible set rather than falling back to generic filler.
# --------------------------------------------------------------------------
SERVICE_CATALOG: dict[str, list[tuple[str, str]]] = {
    "home_services": [
        ("Emergency Repairs", "Fast response when something breaks and it cannot wait until Monday."),
        ("Installation", "New equipment installed correctly the first time, with the work explained before we start."),
        ("Routine Maintenance", "Scheduled service that catches small problems before they turn into expensive ones."),
        ("Inspections & Estimates", "A clear written assessment and an honest price, with no pressure to book."),
        ("Repairs & Replacement", "Practical repair when repair makes sense, replacement when it genuinely does not."),
        ("Residential & Commercial", "The same standard of work for a family home or a business property."),
    ],
    "beauty": [
        ("Cuts & Styling", "A consultation first, so the result suits how you actually wear your hair day to day."),
        ("Colour Services", "Full colour, highlights, balayage and correction, matched to your tone."),
        ("Treatments", "Conditioning and restorative treatments for hair that needs more than a trim."),
        ("Special Occasions", "Wedding, event and formal styling, with a trial run available beforehand."),
        ("Nail Services", "Manicures, pedicures and gel work in a clean, unhurried setting."),
        ("Skincare", "Facials and skincare tailored to your skin rather than a fixed menu."),
    ],
    "food": [
        ("Dine In", "A comfortable room, unhurried service and food made to order."),
        ("Takeout", "Call ahead and it will be ready and properly packed when you arrive."),
        ("Catering", "Office lunches, family gatherings and events, quoted per head."),
        ("Daily Specials", "A rotating board built around what came in fresh that morning."),
        ("Private Events", "The room available for parties and gatherings, with a set menu."),
        ("Group Orders", "Large orders handled with notice, delivered hot and on time."),
    ],
    "auto": [
        ("Diagnostics", "We find the actual fault before quoting, so you are not paying to replace guesses."),
        ("Brakes & Suspension", "Pads, rotors, shocks and steering work, inspected and quoted up front."),
        ("Engine Repair", "From routine service to major work, with the old parts available on request."),
        ("Oil & Fluid Service", "Scheduled maintenance that keeps the warranty intact and the engine alive."),
        ("Tires & Alignment", "Fitting, balancing and alignment, with honest advice on what still has life in it."),
        ("Pre-Purchase Inspection", "Know exactly what you are buying before the money changes hands."),
    ],
    "professional": [
        ("Consultation", "An initial conversation to understand the situation before anything is billed."),
        ("Case & File Management", "Your matter handled by someone who knows it, not passed around an office."),
        ("Document Preparation", "Paperwork prepared properly, filed on time, and explained in plain language."),
        ("Ongoing Advisory", "A working relationship rather than a single transaction."),
        ("Compliance & Filing", "Deadlines tracked and met, so nothing lapses quietly in the background."),
        ("Representation", "Direct representation when a matter needs someone speaking for you."),
    ],
    "health": [
        ("New Patient Visits", "A full first appointment with time to actually talk through your history."),
        ("Preventive Care", "Regular check-ups that catch issues early, when they are still simple to treat."),
        ("Treatment Plans", "A plan you understand, with costs discussed before treatment begins."),
        ("Urgent Appointments", "Same-day slots held back for patients who need to be seen now."),
        ("Follow-Up Care", "Continuity after treatment, not a discharge and a leaflet."),
        ("Insurance & Payment Plans", "Most major plans accepted, with payment options for what is not covered."),
    ],
    "fitness": [
        ("Personal Training", "One-to-one programming built around your starting point, not a template."),
        ("Group Classes", "Coached sessions across the week, scaled for every level in the room."),
        ("Open Gym", "Full floor access with equipment that is maintained and not queued for."),
        ("Nutrition Guidance", "Practical guidance that fits how you actually eat."),
        ("Beginner Programs", "A proper on-ramp if you have not trained before or are coming back from a break."),
        ("Memberships", "Straightforward pricing with no long lock-in contracts."),
    ],
    "retail": [
        ("In-Store Shopping", "A curated selection and someone on hand who knows the stock."),
        ("Special Orders", "If we do not carry it, we will try to get it in for you."),
        ("Gift Selection", "Help picking something suitable, wrapped and ready to give."),
        ("Local Delivery", "Delivery within the local area for larger items."),
        ("Expert Advice", "Honest guidance on what will work, including when the cheaper option is the right one."),
        ("Repairs & Servicing", "Servicing for what we sell, so it lasts beyond the first season."),
    ],
    "pets": [
        ("Grooming", "Full grooming at a pace that keeps nervous animals calm."),
        ("Wellness Visits", "Routine check-ups, vaccinations and preventive care."),
        ("Boarding & Daycare", "Supervised care while you are away, with daily updates."),
        ("Nail & Coat Care", "Quick maintenance visits between full appointments."),
        ("Behaviour Support", "Practical help with the problems that make daily life harder."),
        ("New Pet Guidance", "Setting up properly for a new arrival, from food to first visit."),
    ],
    "default": [
        ("Consultation", "We start by understanding what you actually need before quoting anything."),
        ("Professional Service", "Experienced, insured and accountable for the work we do."),
        ("Free Estimates", "A clear, written price up front with no obligation to proceed."),
        ("Ongoing Support", "We are still reachable after the job is finished."),
        ("Quality Guarantee", "If something is not right, we come back and put it right."),
        ("Local & Reliable", "Based here, working here, and easy to get hold of."),
    ],
}

DIFFERENTIATORS: dict[str, list[tuple[str, str]]] = {
    "home_services": [
        ("Licensed & Insured", "Fully licensed and insured, so the work is covered and so are you."),
        ("Upfront Pricing", "You approve the price before any work starts. No surprises on the invoice."),
        ("Local & Responsive", "Based in the area, so we actually turn up when we say we will."),
    ],
    "beauty": [
        ("Consultation First", "Every appointment starts with a conversation about what you want."),
        ("Experienced Team", "Trained professionals who keep up with technique, not just trends."),
        ("Relaxed Setting", "An unhurried space where an appointment does not feel like a conveyor belt."),
    ],
    "food": [
        ("Fresh Daily", "Prepared fresh each day rather than reheated from a freezer."),
        ("Family Owned", "Independently run, with the owner usually on site."),
        ("Made to Order", "Cooked when you order it, the way you asked for it."),
    ],
    "auto": [
        ("Honest Diagnostics", "We tell you what is actually wrong, including when the answer is 'nothing yet'."),
        ("Quality Parts", "Parts chosen to last, with the options and prices explained."),
        ("Work Guaranteed", "Our repairs are guaranteed. If it goes wrong, bring it back."),
    ],
    "professional": [
        ("Direct Access", "You deal with the person handling your matter, not a switchboard."),
        ("Clear Fees", "Fee structure explained in writing before any engagement."),
        ("Discreet & Confidential", "Your business stays your business."),
    ],
    "health": [
        ("Unhurried Appointments", "Appointments scheduled with enough time to actually be heard."),
        ("Modern Equipment", "Current equipment and techniques, kept up to date."),
        ("Insurance Friendly", "Most major plans accepted, with costs confirmed before treatment."),
    ],
    "fitness": [
        ("Real Coaching", "Coached sessions with correction, not just a room with equipment in it."),
        ("Every Level Welcome", "Programming scales, so beginners are not left behind."),
        ("No Lock-In", "Straightforward memberships you can leave without a fight."),
    ],
    "retail": [
        ("Hand Picked", "We choose what we stock, and we stand behind it."),
        ("Real Expertise", "Staff who know the products and will talk you out of the wrong one."),
        ("Support Local", "An independent business, part of this community."),
    ],
    "pets": [
        ("Patient & Gentle", "We work at your animal's pace, especially the anxious ones."),
        ("Experienced Handlers", "Trained, experienced staff who genuinely like animals."),
        ("Clean & Safe", "A clean, secure environment with constant supervision."),
    ],
    "default": [
        ("Experienced", "Years of practical experience doing exactly this work."),
        ("Straightforward Pricing", "Clear prices agreed before we begin."),
        ("Locally Trusted", "A local business that depends on its reputation here."),
    ],
}

# Per-trade voice. Without this the hero says "provides dependable hair salon
# for homes and businesses ... call for a free estimate" to a salon, which is
# both ungrammatical and wrong - salons book appointments, they do not quote
# estimates. Getting this wrong is the tell that says "template" out loud.
#
#   hero      : sentence describing the business. {name} {trade} {locality}
#   cta       : the secondary button label
#   trust     : the fourth item in the hero trust bar (value, label)
#   ask       : how the closing CTA asks for the business
VOICE: dict[str, dict[str, object]] = {
    "home_services": {
        "hero": "{name} provides dependable {trade} for homes and businesses across {locality}. Call for a free estimate.",
        "cta": "Request a Free Estimate",
        "trust": ("Free", "estimates"),
        "ask": "Call for a free estimate",
    },
    "beauty": {
        "hero": "{name} is a {trade} in {locality}. Book an appointment, or call and we will talk through what you are after.",
        "cta": "Book an Appointment",
        "trust": ("Walk-ins", "welcome"),
        "ask": "Book an appointment",
    },
    "food": {
        "hero": "{name} serves {locality}. Dine in, order ahead for collection, or call us about catering.",
        "cta": "See What We Serve",
        "trust": ("Dine in", "& takeout"),
        "ask": "Come in or order ahead",
    },
    "auto": {
        "hero": "{name} provides honest diagnosis and quality {trade} for drivers across {locality}. Call for a quote.",
        "cta": "Get a Quote",
        "trust": ("Free", "estimates"),
        "ask": "Call for a quote",
    },
    "professional": {
        "hero": "{name} provides {trade} to clients throughout {locality}. Call to arrange an initial conversation.",
        "cta": "Request a Consultation",
        "trust": ("Discreet", "& confidential"),
        "ask": "Arrange a consultation",
    },
    "health": {
        "hero": "{name} provides {trade} for patients across {locality}. New patients are welcome.",
        "cta": "Request an Appointment",
        "trust": ("New patients", "welcome"),
        "ask": "Request an appointment",
    },
    "fitness": {
        "hero": "{name} offers coached training for every level in {locality}. Come in and have a look around.",
        "cta": "Start Training",
        "trust": ("All", "levels"),
        "ask": "Come in for a look",
    },
    "retail": {
        "hero": "{name} is an independent {trade} in {locality}. Come in and have a look, or call to ask about stock.",
        "cta": "Visit the Shop",
        "trust": ("Independent", "& local"),
        "ask": "Come and see us",
    },
    "pets": {
        "hero": "{name} provides {trade} for pets across {locality}. Call to book a visit.",
        "cta": "Book a Visit",
        "trust": ("Gentle", "handling"),
        "ask": "Book a visit",
    },
    "default": {
        "hero": "{name} serves {locality} and the surrounding area. Call to talk about what you need.",
        "cta": "Get in Touch",
        "trust": ("Free", "estimates"),
        "ask": "Get in touch",
    },
}

TAGLINES: dict[str, list[str]] = {
    "home_services": ["Reliable service, done right", "Fast, honest, local", "Fixed properly the first time"],
    "beauty": ["Look like yourself, at your best", "Considered, unhurried, yours", "Where you leave feeling better"],
    "food": ["Made fresh, served warm", "Real food, made to order", "Your table is ready"],
    "auto": ["Honest work on your vehicle", "Diagnosed properly, repaired once", "Back on the road faster"],
    "professional": ["Practical advice you can act on", "Straightforward professional counsel", "Experience on your side"],
    "health": ["Care that takes the time", "Your health, properly attended to", "Unhurried, attentive care"],
    "fitness": ["Start where you are", "Train with real coaching", "Stronger, every week"],
    "retail": ["Chosen with care", "Independent, and proud of it", "Come and have a look"],
    "pets": ["Care your pet actually enjoys", "Gentle, patient, professional", "Because they are family"],
    "default": ["Quality work, fair prices", "Local business you can rely on", "Here when you need us"],
}


# --------------------------------------------------------------------------
def _titlecase_trade(category: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z& ]", " ", category or "").strip()
    return cleaned.title() if cleaned else "Local Service"


def generate_template_copy(lead: Lead, theme_key: str) -> SiteCopy:
    """Deterministic, offline copy. Specific enough to sell."""
    trade = _titlecase_trade(lead.primary_category)
    city = lead.city or "your area"
    locality = lead.locality or city
    name = lead.name

    catalog = SERVICE_CATALOG.get(theme_key, SERVICE_CATALOG["default"])
    diffs = DIFFERENTIATORS.get(theme_key, DIFFERENTIATORS["default"])
    taglines = TAGLINES.get(theme_key, TAGLINES["default"])
    # Deterministic pick so regenerating a site does not churn the copy.
    tagline = taglines[len(name) % len(taglines)]

    experience = ""
    if lead.years_in_business:
        experience = (
            f"{name} has served {city} for {lead.years_in_business} years. "
        )
    elif lead.review_count and lead.review_count > 10:
        experience = f"{name} is an established name in {city}. "

    about = [
        f"{experience}We are a local {trade.lower()} business serving {locality} "
        f"and the surrounding area. The work is done by people who live here, and "
        f"our reputation in this community is the only advertising that has ever "
        f"really mattered to us.",

        f"Every job starts the same way: we look at what you actually need, explain "
        f"what it will involve, and give you a clear price before anything begins. "
        f"If there is a cheaper option that will do the job properly, we will tell "
        f"you about it.",

        f"If you are in {city} and you need {trade.lower()}, we would be glad to "
        f"hear from you. Call us and you will speak to someone who can actually "
        f"answer your question.",
    ]

    services = [
        {"name": svc, "description": desc, "index": i}
        for i, (svc, desc) in enumerate(catalog)
    ]
    differentiators = [{"title": t, "body": b} for t, b in diffs]

    voice = VOICE.get(theme_key, VOICE["default"])
    hero_headline = f"{trade} in {city}" if lead.city else f"{trade} You Can Rely On"
    hero_sub = str(voice["hero"]).format(
        name=name, trade=trade.lower(), locality=locality
    )
    trust_value, trust_label = voice["trust"]  # type: ignore[misc]

    meta = (
        f"{name} - {trade} in {locality}. "
        f"{'Call ' + lead.phone + '. ' if lead.phone else ''}"
        f"Local, independent, and easy to reach."
    )[:158]

    return SiteCopy(
        tagline=tagline,
        hero_headline=hero_headline,
        hero_sub=hero_sub,
        cta_primary="Call Now" if lead.phone else "Get in Touch",
        cta_secondary=str(voice["cta"]),
        trust_value=str(trust_value),
        trust_label=str(trust_label),
        about_paragraphs=about,
        services=services,
        differentiators=differentiators,
        service_area_blurb=(
            f"Proudly serving {locality} and the surrounding communities."
            if lead.city else "Proudly serving the local area."
        ),
        meta_description=meta,
        closing_pitch=(
            f"{voice['ask']} - call {name}"
            + (f" on {lead.phone}." if lead.phone else " today.")
        ),
        generated_by="template",
    )


# --------------------------------------------------------------------------
LLM_PROMPT = """You are writing website copy for a real small business that \
currently has no website. The copy must be accurate, grounded only in the facts \
below, and free of invented claims.

BUSINESS FACTS
Name: {name}
Trade/category: {category}
Location: {locality}
Phone: {phone}
Rating: {rating}
Years in business: {years}

HARD RULES
- Invent NO testimonials, customer quotes, awards, certifications, staff names, \
counts, or founding dates. If a fact is not listed above, do not state it.
- Do not claim licensing, insurance, or credentials as fact. Phrases that a \
business can verify itself later are fine only in the "differentiators" section \
and must be generic enough to be safe.
- Write in plain, concrete English. No marketing throat-clearing \
("Welcome to...", "We pride ourselves on...", "In today's fast-paced world").
- British-or-American spelling: use American.

Return ONLY a JSON object, no markdown fence, with exactly these keys:
{{
  "tagline": "4-7 words",
  "hero_headline": "5-9 words, includes the trade and city",
  "hero_sub": "1-2 sentences, max 30 words",
  "about_paragraphs": ["3 paragraphs, 45-70 words each"],
  "services": [{{"name": "2-4 words", "description": "1 sentence, 15-25 words"}} x6],
  "differentiators": [{{"title": "2-3 words", "body": "1 sentence"}} x3],
  "meta_description": "max 155 characters",
  "closing_pitch": "1 sentence call to action"
}}"""


def generate_llm_copy(lead: Lead, theme_key: str, config: Config) -> SiteCopy | None:
    """Better copy via an LLM. Returns None on any failure so the caller falls back."""
    prompt = LLM_PROMPT.format(
        name=lead.name,
        category=lead.primary_category,
        locality=lead.locality or "the local area",
        phone=lead.phone or "not provided",
        rating=(
            f"{lead.rating} stars from {lead.review_count} reviews"
            if lead.rating else "no rating data"
        ),
        years=lead.years_in_business or "unknown",
    )

    try:
        raw = _call_llm(prompt, config)
        if not raw:
            return None
        data = _extract_json(raw)
        if not data:
            return None

        base = generate_template_copy(lead, theme_key)
        services = [
            {"name": s.get("name", ""), "description": s.get("description", ""), "index": i}
            for i, s in enumerate(data.get("services", []))
            if s.get("name")
        ]
        return SiteCopy(
            tagline=data.get("tagline") or base.tagline,
            hero_headline=data.get("hero_headline") or base.hero_headline,
            hero_sub=data.get("hero_sub") or base.hero_sub,
            cta_primary=base.cta_primary,
            cta_secondary=base.cta_secondary,
            trust_value=base.trust_value,
            trust_label=base.trust_label,
            about_paragraphs=data.get("about_paragraphs") or base.about_paragraphs,
            services=services or base.services,
            differentiators=data.get("differentiators") or base.differentiators,
            service_area_blurb=base.service_area_blurb,
            meta_description=(data.get("meta_description") or base.meta_description)[:158],
            closing_pitch=data.get("closing_pitch") or base.closing_pitch,
            generated_by=f"llm:{config.llm_provider}",
        )
    except Exception as exc:  # noqa: BLE001 - copy must never break a build
        log.warning("LLM copy generation failed, using template: %s", exc)
        return None


def _call_llm(prompt: str, config: Config) -> str:
    import requests

    if config.anthropic_key:
        resp = requests.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": config.anthropic_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": config.anthropic_model,
                "max_tokens": 2000,
                "messages": [{"role": "user", "content": prompt}],
            },
            timeout=60,
        )
        resp.raise_for_status()
        return "".join(
            block.get("text", "") for block in resp.json().get("content", [])
        )

    if config.openai_base_url:
        headers = {"Content-Type": "application/json"}
        if config.openai_key:
            headers["Authorization"] = f"Bearer {config.openai_key}"
        resp = requests.post(
            config.openai_base_url.rstrip("/") + "/chat/completions",
            headers=headers,
            json={
                "model": config.openai_model,
                "max_tokens": 2000,
                "messages": [{"role": "user", "content": prompt}],
            },
            timeout=60,
        )
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]

    return ""


def _extract_json(raw: str) -> dict | None:
    """Pull a JSON object out of a model response that may be fenced."""
    text = raw.strip()
    fence = re.search(r"```(?:json)?\s*(.+?)```", text, re.S)
    if fence:
        text = fence.group(1).strip()
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        return json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        return None


def build_copy(lead: Lead, theme_key: str, config: Config, use_llm: bool = True) -> SiteCopy:
    if use_llm and config.has_llm:
        result = generate_llm_copy(lead, theme_key, config)
        if result is not None:
            return result
    return generate_template_copy(lead, theme_key)
