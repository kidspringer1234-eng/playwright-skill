"""Core data types.

The important idea here is `WebStatus`. "Has a website" is not a boolean in the
real world, and collapsing it into one loses the best leads:

    NONE         no web presence found at all          -> cold pitch
    SOCIAL_ONLY  Facebook/Instagram page, no real site  -> warm pitch
    DIRECTORY    only a Yelp/YP listing page            -> warm pitch
    DEAD         a site is listed but it does not load  -> hottest lead
    PARKED       domain resolves to a parking/for-sale  -> hot lead
    LIVE         a working site exists                  -> not a prospect

DEAD and PARKED are the ones most tools throw away, and they convert best:
"I noticed your website is down" is a conversation, not a cold call.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
from enum import Enum
from typing import Any


class WebStatus(str, Enum):
    NONE = "none"
    SOCIAL_ONLY = "social_only"
    DIRECTORY = "directory"
    DEAD = "dead"
    PARKED = "parked"
    LIVE = "live"
    UNKNOWN = "unknown"

    @property
    def is_prospect(self) -> bool:
        return self in {
            WebStatus.NONE,
            WebStatus.SOCIAL_ONLY,
            WebStatus.DIRECTORY,
            WebStatus.DEAD,
            WebStatus.PARKED,
        }

    @property
    def label(self) -> str:
        return {
            WebStatus.NONE: "No website",
            WebStatus.SOCIAL_ONLY: "Social only",
            WebStatus.DIRECTORY: "Directory listing only",
            WebStatus.DEAD: "Website down",
            WebStatus.PARKED: "Domain parked",
            WebStatus.LIVE: "Has website",
            WebStatus.UNKNOWN: "Unverified",
        }[self]

    @property
    def heat(self) -> int:
        """Rough lead temperature, 0-100. Drives default sort order."""
        return {
            WebStatus.DEAD: 100,
            WebStatus.PARKED: 90,
            WebStatus.NONE: 80,
            WebStatus.SOCIAL_ONLY: 65,
            WebStatus.DIRECTORY: 55,
            WebStatus.UNKNOWN: 20,
            WebStatus.LIVE: 0,
        }[self]


class PipelineStage(str, Enum):
    NEW = "new"
    SITE_BUILT = "site_built"
    CONTACTED = "contacted"
    REPLIED = "replied"
    SOLD = "sold"
    DEAD_LEAD = "dead_lead"


SOCIAL_HOSTS = (
    "facebook.com", "fb.com", "fb.me", "instagram.com", "twitter.com", "x.com",
    "linkedin.com", "tiktok.com", "youtube.com", "pinterest.com", "nextdoor.com",
)

DIRECTORY_HOSTS = (
    "yelp.com", "yellowpages.com", "yp.com", "bbb.org", "mapquest.com",
    "manta.com", "chamberofcommerce.com", "angi.com", "angieslist.com",
    "thumbtack.com", "houzz.com", "porch.com", "superpages.com", "citysearch.com",
    "foursquare.com", "tripadvisor.com", "opentable.com", "doordash.com",
    "grubhub.com", "ubereats.com", "square.site", "linktr.ee", "google.com",
    "business.site",  # Google Business "website" - a generated stub, not a real site
)


def classify_url(url: str | None) -> WebStatus:
    """Classify a listed URL without fetching it.

    A network probe refines this later; this is the cheap first pass.
    """
    if not url or not url.strip():
        return WebStatus.NONE
    lowered = url.strip().lower()
    if not lowered.startswith(("http://", "https://")):
        lowered = "http://" + lowered
    host = re.sub(r"^https?://", "", lowered).split("/")[0].split(":")[0]
    host = host[4:] if host.startswith("www.") else host

    if any(host == d or host.endswith("." + d) for d in SOCIAL_HOSTS):
        return WebStatus.SOCIAL_ONLY
    if any(host == d or host.endswith("." + d) for d in DIRECTORY_HOSTS):
        return WebStatus.DIRECTORY
    return WebStatus.UNKNOWN  # looks like a real domain; needs a liveness probe


@dataclass
class Lead:
    # identity
    name: str
    source: str = ""
    source_id: str = ""

    # contact
    phone: str = ""
    email: str = ""
    owner_name: str = ""
    street: str = ""
    city: str = ""
    state: str = ""
    postal_code: str = ""
    country: str = "US"

    # web presence
    listed_url: str = ""
    web_status: WebStatus = WebStatus.UNKNOWN
    web_note: str = ""
    social_links: list[str] = field(default_factory=list)

    # business signals
    categories: list[str] = field(default_factory=list)
    rating: float | None = None
    review_count: int | None = None
    years_in_business: int | None = None
    hours: dict[str, str] = field(default_factory=dict)
    latitude: float | None = None
    longitude: float | None = None

    # pipeline
    stage: PipelineStage = PipelineStage.NEW
    site_path: str = ""
    site_url: str = ""
    notes: str = ""

    # bookkeeping
    found_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    raw: dict[str, Any] = field(default_factory=dict)

    # ---------------------------------------------------------------
    @property
    def address(self) -> str:
        parts = [self.street, self.city]
        tail = " ".join(p for p in (self.state, self.postal_code) if p)
        if tail:
            parts.append(tail)
        return ", ".join(p for p in parts if p)

    @property
    def locality(self) -> str:
        """'Tulsa, OK' - used constantly in generated copy."""
        return ", ".join(p for p in (self.city, self.state) if p)

    @property
    def primary_category(self) -> str:
        return self.categories[0] if self.categories else "Local Business"

    @property
    def slug(self) -> str:
        """URL-safe folder name.

        Apostrophes are deleted rather than treated as separators, so
        "Tony's Pizza" becomes `tonys-pizza` and not `tony-s-pizza`. This
        string is user-facing - it is the preview URL and the basis of the
        domain name suggested to the client.
        """
        def clean(text: str) -> str:
            without_quotes = re.sub(r"['’`]", "", text.lower())
            return re.sub(r"[^a-z0-9]+", "-", without_quotes).strip("-")

        base = clean(self.name)
        city = clean(self.city)
        combined = f"{base}-{city}" if city else base
        return combined[:60].strip("-") or "business"

    @property
    def phone_digits(self) -> str:
        return re.sub(r"\D", "", self.phone)

    @property
    def phone_href(self) -> str:
        digits = self.phone_digits
        if not digits:
            return ""
        if len(digits) == 10:
            return f"+1{digits}"
        return f"+{digits}" if not self.phone.strip().startswith("+") else self.phone.strip()

    @property
    def fingerprint(self) -> str:
        """Stable identity for dedupe across sources.

        Phone is the strongest signal a small business has - two listings with
        the same number are the same business even when the names disagree
        ("Mike's Plumbing" vs "Mikes Plumbing LLC").
        """
        if self.phone_digits and len(self.phone_digits) >= 10:
            return "tel:" + self.phone_digits[-10:]
        key = f"{self.name.lower().strip()}|{self.street.lower().strip()}|{self.city.lower().strip()}"
        return "sig:" + hashlib.sha256(key.encode()).hexdigest()[:20]

    @property
    def heat(self) -> int:
        """Lead score 0-100: how likely this is to convert, and how fast."""
        score = self.web_status.heat
        # A business with reviews is real, active, and has money coming in.
        if self.review_count:
            score += min(12, self.review_count // 5)
        if self.rating and self.rating >= 4.0:
            score += 5
        # No phone means no way to pitch them.
        if not self.phone:
            score -= 25
        return max(0, min(100, score))

    # ---------------------------------------------------------------
    def to_row(self) -> dict[str, Any]:
        d = asdict(self)
        d["web_status"] = self.web_status.value
        d["stage"] = self.stage.value
        for key in ("social_links", "categories", "hours", "raw"):
            d[key] = json.dumps(d[key])
        return d

    @classmethod
    def from_row(cls, row: dict[str, Any]) -> "Lead":
        data = dict(row)
        data.pop("id", None)
        data.pop("fingerprint", None)
        data.pop("heat", None)
        for key in ("social_links", "categories", "hours", "raw"):
            value = data.get(key)
            if isinstance(value, str):
                try:
                    data[key] = json.loads(value)
                except (ValueError, TypeError):
                    data[key] = [] if key in ("social_links", "categories") else {}
        data["web_status"] = WebStatus(data.get("web_status") or "unknown")
        data["stage"] = PipelineStage(data.get("stage") or "new")
        known = {f for f in cls.__dataclass_fields__}
        return cls(**{k: v for k, v in data.items() if k in known})
