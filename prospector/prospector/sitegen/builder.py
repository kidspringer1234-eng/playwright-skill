"""Renders a complete, self-contained 5-page website for one lead.

Output per business:

    out/<slug>/
      index.html  services.html  about.html  reviews.html  contact.html
      site.css    robots.txt     sitemap.xml
      HANDOVER.md      <- what you give the client after they pay
      PITCH.md         <- what you say to get them there

Everything is relative-path and dependency-free, so the folder works when
opened from disk, dropped on Netlify, or zipped and emailed.
"""

from __future__ import annotations

import html
import json
import logging
import re
import shutil
from datetime import datetime
from pathlib import Path
from urllib.parse import quote

from jinja2 import Environment, FileSystemLoader, select_autoescape

from ..config import Config
from ..models import Lead
from .copy import SiteCopy, build_copy
from .pitch import build_handover, build_pitch
from .themes import Theme, pick_theme

log = logging.getLogger(__name__)

TEMPLATE_DIR = Path(__file__).parent / "templates"
PAGES = ["index", "services", "about", "reviews", "contact"]


class SiteBuilder:
    def __init__(self, config: Config):
        self.config = config
        self.env = Environment(
            loader=FileSystemLoader(str(TEMPLATE_DIR)),
            autoescape=select_autoescape(["html", "xml"]),
            trim_blocks=True,
            lstrip_blocks=True,
        )

    # ------------------------------------------------------------------
    def build(self, lead: Lead, *, use_llm: bool = True, out_dir: Path | None = None) -> Path:
        theme = pick_theme(lead.categories, lead.name)
        copy = build_copy(lead, theme.key, self.config, use_llm=use_llm)

        target = Path(out_dir or self.config.out_dir) / lead.slug
        if target.exists():
            shutil.rmtree(target)
        target.mkdir(parents=True, exist_ok=True)

        context = self._context(lead, copy, theme)

        for page in PAGES:
            rendered = self.env.get_template(f"{page}.html").render(
                page=page,
                page_canonical=f"{page}.html",
                **context,
            )
            (target / f"{page}.html").write_text(rendered, encoding="utf-8")

        css = self.env.get_template("site.css").render(
            theme=theme, theme_vars=theme.as_css_vars(), business=lead
        )
        (target / "site.css").write_text(css, encoding="utf-8")

        (target / "robots.txt").write_text(
            "User-agent: *\nAllow: /\nSitemap: sitemap.xml\n", encoding="utf-8"
        )
        (target / "sitemap.xml").write_text(self._sitemap(), encoding="utf-8")

        (target / "PITCH.md").write_text(
            build_pitch(lead, self.config, theme), encoding="utf-8"
        )
        (target / "HANDOVER.md").write_text(
            build_handover(lead, self.config, copy, theme), encoding="utf-8"
        )

        log.info("built site for %s at %s", lead.name, target)
        return target

    # ------------------------------------------------------------------
    def _context(self, lead: Lead, copy: SiteCopy, theme: Theme) -> dict:
        email_is_guess = bool(lead.raw.get("email_is_guess"))
        # Only a *verified* address may receive form submissions. A guessed one
        # bounces, so the enquiry vanishes and neither the customer nor the
        # owner ever knows - see `form_action` below.
        verified_email = lead.email if (lead.email and not email_is_guess) else ""

        if self.config.formspree_id:
            form_action = f"https://formspree.io/f/{self.config.formspree_id}"
        elif verified_email:
            form_action = f"mailto:{verified_email}"
        else:
            form_action = ""

        return {
            "business": lead,
            "copy": copy,
            "theme": theme,
            "year": datetime.now().year,
            "initials": self._initials(lead.name),
            "favicon_svg": self._favicon(lead, theme),
            "local_business_jsonld": self._jsonld(lead, copy),
            "map_query": self._map_query(lead),
            "stars": self._stars(lead.rating),
            "review_source": self._review_source(lead),
            "form_action": form_action,
            "form_is_mailto": form_action.startswith("mailto:"),
            # A guessed address must never be printed on the client's own site
            # as if it were theirs - it is not, and mail to it goes nowhere.
            "show_email": bool(verified_email),
        }

    @staticmethod
    def _initials(name: str) -> str:
        words = [w for w in re.findall(r"[A-Za-z]+", name) if len(w) > 1]
        if not words:
            return (name[:2] or "??").upper()
        if len(words) == 1:
            return words[0][:2].upper()
        return (words[0][0] + words[1][0]).upper()

    @staticmethod
    def _favicon(lead: Lead, theme: Theme) -> str:
        initials = SiteBuilder._initials(lead.name)
        svg = (
            f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>"
            f"<rect width='64' height='64' rx='12' fill='{theme.brand}'/>"
            f"<text x='32' y='42' font-family='Georgia,serif' font-size='30' "
            f"font-weight='bold' fill='white' text-anchor='middle'>{initials}</text></svg>"
        )
        return quote(svg)

    @staticmethod
    def _map_query(lead: Lead) -> str:
        if lead.latitude is not None and lead.longitude is not None:
            return quote(f"{lead.latitude},{lead.longitude}")
        if lead.address:
            return quote(f"{lead.name}, {lead.address}")
        return ""

    @staticmethod
    def _stars(rating: float | None) -> str:
        if not rating:
            return ""
        full = int(rating)
        half = 1 if rating - full >= 0.5 else 0
        return "★" * full + ("½" if half else "") + "☆" * (5 - full - half)

    @staticmethod
    def _review_source(lead: Lead) -> str:
        return {
            "google_places": "Google",
            "yelp": "Yelp",
            "yellowpages": "Yellow Pages",
        }.get(lead.source, "")

    @staticmethod
    def _jsonld(lead: Lead, copy: SiteCopy) -> str:
        """schema.org LocalBusiness - this is what gets them into map results.

        Only fields we actually know are emitted. An aggregateRating with no
        real reviews behind it is exactly the kind of fabricated markup that
        gets a site penalised, so it appears only when a source supplied one.
        """
        data: dict[str, object] = {
            "@context": "https://schema.org",
            "@type": "LocalBusiness",
            "name": lead.name,
            "description": copy.meta_description,
        }
        if lead.phone:
            data["telephone"] = lead.phone
        if lead.street or lead.city:
            address: dict[str, str] = {"@type": "PostalAddress"}
            if lead.street:
                address["streetAddress"] = lead.street
            if lead.city:
                address["addressLocality"] = lead.city
            if lead.state:
                address["addressRegion"] = lead.state
            if lead.postal_code:
                address["postalCode"] = lead.postal_code
            address["addressCountry"] = lead.country or "US"
            data["address"] = address
        if lead.latitude is not None and lead.longitude is not None:
            data["geo"] = {
                "@type": "GeoCoordinates",
                "latitude": lead.latitude,
                "longitude": lead.longitude,
            }
        if lead.rating and lead.review_count:
            data["aggregateRating"] = {
                "@type": "AggregateRating",
                "ratingValue": lead.rating,
                "reviewCount": lead.review_count,
            }
        if lead.categories:
            data["knowsAbout"] = lead.categories
        if lead.city:
            data["areaServed"] = lead.locality

        # Rendered inside a <script> block, so the braces must not be escaped
        # by Jinja's HTML autoescaping - but a "</script>" inside a business
        # name would break out of the block, so neutralise that sequence.
        return json.dumps(data, indent=2).replace("</", "<\\/")

    @staticmethod
    def _sitemap() -> str:
        urls = "\n".join(
            f"  <url><loc>{page}.html</loc><changefreq>monthly</changefreq></url>"
            for page in PAGES
        )
        return (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            f"{urls}\n</urlset>\n"
        )


def build_site(lead: Lead, config: Config, *, use_llm: bool = True) -> Path:
    return SiteBuilder(config).build(lead, use_llm=use_llm)
