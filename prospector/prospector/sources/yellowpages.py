"""Yellow Pages directory source.

Notes for whoever maintains this:

* YP changes its markup periodically. Every field below is read through a
  *list* of candidate selectors rather than one, and a miss on a single field
  degrades that field only - it never drops the whole listing. When YP does
  reshuffle, add a selector to the relevant list rather than rewriting.
* The absence of the "Visit Website" link is the whole signal we came for, so
  `_website()` checks several link shapes before concluding there is none.
  A false "no website" wastes your time pitching someone who already has one.
* Politeness is not optional here. The delay in `Config` exists because a
  directory that decides you are a bot stops serving you entirely, and then
  the tool is worth nothing. Do not lower it to zero.
"""

from __future__ import annotations

import json
import re
from urllib.parse import urljoin, urlparse, parse_qs, unquote

from bs4 import BeautifulSoup

from ..models import Lead
from .base import LeadSource, ProgressFn, SourceError

BASE = "https://www.yellowpages.com"

_CARD_SELECTORS = [
    "div.search-results div.result",
    "div.organic div.result",
    "div.result",
    "article.result",
    "div.srp-listing",
]
_NAME_SELECTORS = ["a.business-name", "h2.n a", "h2 a.business-name", ".business-name"]
_PHONE_SELECTORS = [
    "div.phones.phone.primary",
    "div.phones",
    ".phone.primary",
    "a[href^='tel:']",
]
_STREET_SELECTORS = ["div.street-address", ".street-address", "span.street-address"]
_LOCALITY_SELECTORS = ["div.locality", ".locality", "span.locality"]
_WEBSITE_SELECTORS = [
    "a.track-visit-website",
    "a.weblink-button",
    "div.links a[href^='http']:not([href*='yellowpages.com'])",
    "a[data-analytics*='website']",
]

_RATING_WORDS = {
    "one": 1.0, "two": 2.0, "three": 3.0, "four": 4.0, "five": 5.0,
    "half": 0.5,
}


class YellowPagesSource(LeadSource):
    name = "yellowpages"
    label = "Yellow Pages"

    def fetch(
        self, category: str, location: str, limit: int = 60, progress: ProgressFn | None = None
    ) -> list[Lead]:
        leads: list[Lead] = []
        seen: set[str] = set()
        pages = max(1, min(self.config.max_pages, (limit // 30) + 1))
        blocked_pages = 0

        for page in range(1, pages + 1):
            if len(leads) >= limit:
                break
            if progress:
                progress(f"Yellow Pages: page {page} of {pages}")

            resp = self._get(
                f"{BASE}/search",
                params={
                    "search_terms": category,
                    "geo_location_terms": location,
                    "page": page,
                },
            )
            if resp is None:
                blocked_pages += 1
                continue

            html = resp.text
            if self._looks_blocked(html):
                blocked_pages += 1
                if progress:
                    progress("Yellow Pages: served a challenge page, backing off")
                continue

            cards = self._find_cards(html)
            if not cards:
                # No cards and no block signal means either an empty result set
                # or a markup change. Stop paging; there is nothing further.
                break

            for card in cards:
                lead = self._parse_card(card)
                if lead is None or lead.fingerprint in seen:
                    continue
                seen.add(lead.fingerprint)
                leads.append(lead)
                if len(leads) >= limit:
                    break

        if not leads and blocked_pages:
            raise SourceError(
                "Yellow Pages blocked every request. Wait ~15 minutes, raise "
                "PROSPECTOR_DELAY_MIN/MAX, or run the search from a different network."
            )
        return leads

    # ------------------------------------------------------------------
    @staticmethod
    def _looks_blocked(html: str) -> bool:
        markers = (
            "captcha", "unusual traffic", "are you a human",
            "access denied", "px-captcha", "request unsuccessful",
        )
        head = html[:4000].lower()
        return any(m in head for m in markers)

    @staticmethod
    def _find_cards(html: str) -> list:
        soup = BeautifulSoup(html, "html.parser")
        for selector in _CARD_SELECTORS:
            cards = soup.select(selector)
            if cards:
                return cards
        return []

    # ------------------------------------------------------------------
    def _parse_card(self, card) -> Lead | None:
        name = self._first_text(card, _NAME_SELECTORS)
        if not name:
            return None

        street = self._first_text(card, _STREET_SELECTORS)
        city, state, postal = self._split_locality(self._first_text(card, _LOCALITY_SELECTORS))

        lead = Lead(
            name=name,
            source=self.name,
            source_id=card.get("data-listing-id", "") or "",
            phone=self._phone(card),
            street=street,
            city=city,
            state=state,
            postal_code=postal,
            listed_url=self._website(card),
            categories=self._categories(card),
            rating=self._rating(card),
            review_count=self._review_count(card),
            years_in_business=self._years(card),
        )

        detail = card.select_one("a.business-name")
        if detail and detail.get("href"):
            lead.raw["yp_detail_url"] = urljoin(BASE, detail["href"])
        return lead

    # ------------------------------------------------------------------
    def _first_text(self, card, selectors: list[str]) -> str:
        for selector in selectors:
            node = card.select_one(selector)
            if node:
                text = self._clean(node.get_text(" ", strip=True))
                if text:
                    return text
        return ""

    def _phone(self, card) -> str:
        for selector in _PHONE_SELECTORS:
            node = card.select_one(selector)
            if not node:
                continue
            if node.name == "a" and node.get("href", "").startswith("tel:"):
                raw = node["href"][4:]
            else:
                raw = node.get_text(" ", strip=True)
            digits = re.sub(r"\D", "", raw)
            if len(digits) >= 10:
                return self._format_phone(digits)
        return ""

    @staticmethod
    def _format_phone(digits: str) -> str:
        d = digits[-10:] if len(digits) > 10 else digits
        if len(d) == 10:
            return f"({d[:3]}) {d[3:6]}-{d[6:]}"
        return digits

    def _website(self, card) -> str:
        """Find a real website link, ignoring YP's own internal links."""
        for selector in _WEBSITE_SELECTORS:
            for node in card.select(selector):
                href = (node.get("href") or "").strip()
                if not href:
                    continue
                href = self._unwrap_redirect(href)
                if not href.startswith("http"):
                    continue
                host = urlparse(href).netloc.lower()
                if "yellowpages.com" in host or "yp.com" in host:
                    continue
                return href
        return ""

    @staticmethod
    def _unwrap_redirect(href: str) -> str:
        """YP sometimes wraps outbound links in a redirector."""
        if "redirect" not in href and "/rd?" not in href:
            return href
        query = parse_qs(urlparse(href).query)
        for key in ("redirect", "url", "u", "target"):
            if key in query and query[key]:
                return unquote(query[key][0])
        return href

    def _categories(self, card) -> list[str]:
        node = card.select_one("div.categories") or card.select_one(".categories")
        if not node:
            return []
        cats = [self._clean(a.get_text()) for a in node.select("a")]
        if not cats:
            cats = [c.strip() for c in node.get_text(",", strip=True).split(",")]
        return [c for c in cats if c][:5]

    @staticmethod
    def _rating(card) -> float | None:
        node = card.select_one("div.result-rating") or card.select_one(".result-rating")
        if not node:
            return None
        # YP encodes the star count as class names: "result-rating four half"
        classes = " ".join(node.get("class", []))
        total = 0.0
        for word, value in _RATING_WORDS.items():
            if re.search(rf"\b{word}\b", classes):
                total += value
        if total:
            return min(5.0, total)
        match = re.search(r"([0-9.]+)", node.get_text(" ", strip=True))
        return float(match.group(1)) if match else None

    @staticmethod
    def _review_count(card) -> int | None:
        node = card.select_one("span.count") or card.select_one(".count")
        if not node:
            return None
        match = re.search(r"(\d+)", node.get_text())
        return int(match.group(1)) if match else None

    @staticmethod
    def _years(card) -> int | None:
        node = card.select_one("div.years-in-business") or card.select_one(".years-in-business")
        if not node:
            return None
        match = re.search(r"(\d+)", node.get_text(" ", strip=True))
        return int(match.group(1)) if match else None

    @staticmethod
    def _split_locality(text: str) -> tuple[str, str, str]:
        """'Tulsa, OK 74103' -> ('Tulsa', 'OK', '74103')."""
        if not text:
            return "", "", ""
        text = text.rstrip(".").strip()
        match = re.match(r"^(.*?),\s*([A-Za-z]{2})\.?\s*(\d{5}(?:-\d{4})?)?$", text)
        if match:
            return match.group(1).strip(), match.group(2).upper(), (match.group(3) or "")
        parts = [p.strip() for p in text.split(",")]
        return (parts[0] if parts else ""), (parts[1][:2].upper() if len(parts) > 1 else ""), ""
