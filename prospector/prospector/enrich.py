"""Contact enrichment.

A deliberate limit, stated plainly because it affects how you use the output:

**We do not invent email addresses.** For a small local business the owner's
email is usually not published anywhere, and the standard trick of guessing
`info@theirdomain.com` is worthless here - these businesses have no domain,
which is the entire reason they are on your list. A fabricated address bounces,
hurts your sending reputation, and can put you on the wrong side of anti-spam
rules. So `email` stays empty unless a source actually published one, and any
inferred address is tagged `email_is_guess` so the dashboard can label it.

Phone is the real channel for this market, and phone data here is good.

Owner names are extracted only where the business name genuinely contains one
("Mike's Plumbing" -> Mike). That is a real signal, not a guess, and opening
with "Hi, is this Mike?" measurably outperforms "Hi, is the owner in?".
"""

from __future__ import annotations

import re

from .config import Config
from .models import Lead

# "Mike's Plumbing", "Bob & Sons Roofing", "Maria's Hair Studio"
_POSSESSIVE = re.compile(r"^([A-Z][a-z]{1,14})['’]s\b")
# "Smith & Sons", "Johnson Brothers"
_FAMILY = re.compile(r"^([A-Z][a-z]{2,14})\s+(?:&|and)\s+(?:Sons?|Daughters?|Brothers?|Co)\b", re.I)
# "Mike Johnson Plumbing" - two capitalised words then a trade word
_FULL_NAME = re.compile(r"^([A-Z][a-z]{1,14})\s+([A-Z][a-z]{2,16})\s+(?=[A-Z])")

_TRADE_WORDS = {
    "plumbing", "roofing", "electric", "electrical", "hvac", "heating", "cooling",
    "landscaping", "lawn", "cleaning", "auto", "automotive", "repair", "salon",
    "barber", "bakery", "catering", "construction", "contracting", "painting",
    "flooring", "remodeling", "towing", "detailing", "grooming", "photography",
    "law", "dental", "insurance", "realty", "services", "service", "co", "company",
}

# Business-name suffixes that are not a person's surname.
_NOT_A_SURNAME = {
    "Plumbing", "Roofing", "Electric", "Heating", "Cooling", "Auto", "Salon",
    "Bakery", "Cleaning", "Landscaping", "Painting", "Services", "Repair",
    "Construction", "Towing", "Catering", "Photography", "Dental", "Realty",
}


def extract_owner_name(business_name: str) -> str:
    """Pull a probable owner first name out of a business name.

    Conservative on purpose: a wrong name on a cold call is worse than no name,
    so anything ambiguous returns empty.
    """
    name = business_name.strip()
    if not name:
        return ""

    match = _POSSESSIVE.match(name)
    if match:
        return match.group(1)

    match = _FAMILY.match(name)
    if match:
        return match.group(1).title()

    match = _FULL_NAME.match(name)
    if match:
        first, second = match.group(1), match.group(2)
        if second not in _NOT_A_SURNAME and second.lower() not in _TRADE_WORDS:
            return f"{first} {second}"
    return ""


def normalize_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) == 11 and digits.startswith("1"):
        digits = digits[1:]
    if len(digits) == 10:
        return f"({digits[:3]}) {digits[3:6]}-{digits[6:]}"
    return phone.strip()


def infer_email(lead: Lead) -> tuple[str, bool]:
    """Return (email, is_guess).

    Only produces a guess when the business actually has a domain - which for
    a NONE-status lead it does not. Almost always returns ("", False), and that
    honest empty is the point.
    """
    if lead.email:
        return lead.email, False
    if lead.listed_url and lead.web_status.value in ("live", "dead", "parked"):
        host = re.sub(r"^https?://(www\.)?", "", lead.listed_url).split("/")[0]
        if host and "." in host and not any(
            s in host for s in ("facebook", "instagram", "yelp", "yellowpages")
        ):
            return f"info@{host}", True
    return "", False


def enrich_leads(leads: list[Lead], config: Config | None = None) -> list[Lead]:
    for lead in leads:
        if not lead.owner_name:
            lead.owner_name = extract_owner_name(lead.name)
        if lead.phone:
            lead.phone = normalize_phone(lead.phone)

        email, is_guess = infer_email(lead)
        if email and not lead.email:
            lead.email = email
            lead.raw["email_is_guess"] = is_guess

        # Record what channels you can actually reach this person on, so the
        # dashboard can sort by contactability instead of you finding out
        # one at a time on the phone.
        channels = []
        if lead.phone:
            channels.append("phone")
        if lead.email and not lead.raw.get("email_is_guess"):
            channels.append("email")
        if lead.social_links:
            channels.append("social")
        if lead.street and lead.city:
            channels.append("walk-in")
        lead.raw["contact_channels"] = channels
    return leads
