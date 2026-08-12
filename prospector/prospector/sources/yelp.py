"""Yelp source - API first, scraper as a fallback.

Read this before debugging a bad Yelp run:

Yelp is the most aggressively bot-protected of the four sources. A scraper
against it works for a few dozen requests and then returns nothing but
challenge pages, so a scrape-only implementation would look fine in testing
and quietly return zero on the day you actually need it.

So this source prefers the **Fusion API** (free tier, 500 calls/day, a real
key at https://www.yelp.com/developers). One wrinkle worth understanding:

    Fusion does NOT return the business's own website URL.

That sounds fatal for a "find businesses with no website" tool and is not,
because the downstream verifier determines website status independently by
probing for a likely domain. Fusion gives us name / phone / address / rating -
the verifier supplies the missing signal. The result is *better* than the
scraper, since Yelp's own listing sometimes omits a website the business has.

Without a key this falls back to scraping, which is best-effort by nature.
"""

from __future__ import annotations

import os
import re

import requests
from bs4 import BeautifulSoup

from ..models import Lead
from .base import LeadSource, ProgressFn, SourceError

FUSION_ENDPOINT = "https://api.yelp.com/v3/businesses/search"
SCRAPE_BASE = "https://www.yelp.com/search"


class YelpSource(LeadSource):
    name = "yelp"
    label = "Yelp"

    @property
    def api_key(self) -> str:
        return os.environ.get("YELP_API_KEY", "").strip()

    def available(self) -> tuple[bool, str]:
        if self.api_key:
            return True, "ready (Fusion API)"
        return True, "degraded - no YELP_API_KEY, scraper is heavily rate-limited"

    def fetch(
        self, category: str, location: str, limit: int = 60, progress: ProgressFn | None = None
    ) -> list[Lead]:
        if self.api_key:
            return self._fetch_api(category, location, limit, progress)
        return self._fetch_scrape(category, location, limit, progress)

    # ------------------------------------------------------------------
    def _fetch_api(
        self, category: str, location: str, limit: int, progress: ProgressFn | None
    ) -> list[Lead]:
        leads: list[Lead] = []
        offset = 0
        page_size = 50

        while len(leads) < limit and offset < 240:  # Fusion caps offset at 240
            if progress:
                progress(f"Yelp API: results {offset + 1}-{offset + page_size}")
            try:
                resp = requests.get(
                    FUSION_ENDPOINT,
                    params={
                        "term": category,
                        "location": location,
                        "limit": min(page_size, limit - len(leads)),
                        "offset": offset,
                    },
                    headers={"Authorization": f"Bearer {self.api_key}"},
                    timeout=self.config.request_timeout,
                )
            except requests.RequestException as exc:
                raise SourceError(f"Yelp API request failed: {exc}") from exc

            if resp.status_code == 401:
                raise SourceError("Yelp API rejected the key (401). Check YELP_API_KEY.")
            if resp.status_code == 429:
                raise SourceError("Yelp API daily quota exhausted (429). Resets at midnight UTC.")
            if resp.status_code != 200:
                raise SourceError(f"Yelp API HTTP {resp.status_code}: {resp.text[:200]}")

            businesses = resp.json().get("businesses", [])
            if not businesses:
                break
            for biz in businesses:
                leads.append(self._parse_api(biz))
            offset += len(businesses)

        return leads[:limit]

    def _parse_api(self, biz: dict) -> Lead:
        loc = biz.get("location", {})
        coords = biz.get("coordinates") or {}
        lead = Lead(
            name=biz.get("name", "").strip(),
            source=self.name,
            source_id=biz.get("id", ""),
            phone=biz.get("display_phone") or biz.get("phone") or "",
            street=" ".join(loc.get("display_address", [])[:1]) or loc.get("address1", "") or "",
            city=loc.get("city", ""),
            state=loc.get("state", ""),
            postal_code=loc.get("zip_code", ""),
            country=loc.get("country", "US") or "US",
            # Deliberately empty: Fusion has no website field, and writing the
            # Yelp page URL here would misclassify every lead as DIRECTORY and
            # hide the fact that we simply do not know yet.
            listed_url="",
            categories=[c.get("title", "") for c in biz.get("categories", []) if c.get("title")],
            rating=biz.get("rating"),
            review_count=biz.get("review_count"),
            latitude=coords.get("latitude"),
            longitude=coords.get("longitude"),
        )
        lead.raw["yelp_url"] = biz.get("url", "")
        lead.raw["website_unknown_from_source"] = True
        return lead

    # ------------------------------------------------------------------
    def _fetch_scrape(
        self, category: str, location: str, limit: int, progress: ProgressFn | None
    ) -> list[Lead]:
        leads: list[Lead] = []
        blocked = 0
        pages = max(1, min(self.config.max_pages, (limit // 10) + 1))

        for page in range(pages):
            if len(leads) >= limit:
                break
            if progress:
                progress(f"Yelp (scrape): page {page + 1} of {pages}")

            resp = self._get(
                SCRAPE_BASE,
                params={"find_desc": category, "find_loc": location, "start": page * 10},
            )
            if resp is None or self._blocked(resp.text):
                blocked += 1
                continue

            found = self._parse_scrape(resp.text)
            if not found:
                break
            leads.extend(found)

        if not leads:
            raise SourceError(
                "Yelp returned no usable results - it almost certainly served a bot "
                "challenge. Set YELP_API_KEY for the free Fusion API (500 calls/day) "
                "at https://www.yelp.com/developers, or use Yellow Pages instead."
            )
        return leads[:limit]

    @staticmethod
    def _blocked(html: str) -> bool:
        head = html[:5000].lower()
        return any(
            m in head
            for m in ("captcha", "unusual activity", "verify you are", "pardon our interruption")
        )

    def _parse_scrape(self, html: str) -> list[Lead]:
        soup = BeautifulSoup(html, "html.parser")
        leads: list[Lead] = []

        # Yelp renders results from an embedded JSON blob whose class names are
        # obfuscated and rotate. Anchors to /biz/ are the one stable handle.
        for anchor in soup.select("a[href^='/biz/']"):
            name = self._clean(anchor.get_text())
            if not name or len(name) < 2:
                continue
            card = anchor.find_parent(["div", "li"])
            phone = ""
            if card:
                match = re.search(r"\(\d{3}\)\s*\d{3}-\d{4}", card.get_text(" ", strip=True))
                phone = match.group(0) if match else ""
            lead = Lead(name=name, source=self.name, phone=phone)
            lead.raw["yelp_url"] = "https://www.yelp.com" + anchor.get("href", "").split("?")[0]
            lead.raw["website_unknown_from_source"] = True
            leads.append(lead)

        # De-dupe: each business appears as several anchors on the page.
        unique: dict[str, Lead] = {}
        for lead in leads:
            unique.setdefault(lead.raw.get("yelp_url", lead.name), lead)
        return list(unique.values())
