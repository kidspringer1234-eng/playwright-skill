"""OpenStreetMap source via Nominatim + Overpass.

Free, no key, no signup, and no terms problem - this is the source that always
works. The tradeoff is coverage: OSM is volunteer-mapped, so a downtown block
is well covered and a rural strip mall may not be. Phone numbers are present on
maybe a third of businesses.

Worth knowing: an OSM business with no `website` tag is *weaker* evidence than
a Google Place with no `websiteUri`, because the tag may simply never have been
added. The website verifier downstream compensates by searching for a likely
domain before declaring a business website-less.
"""

from __future__ import annotations

import time

import requests

from ..models import Lead
from .base import LeadSource, ProgressFn, SourceError

NOMINATIM = "https://nominatim.openstreetmap.org/search"
OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

# Map a plain-language category to OSM tag filters. Anything unmatched falls
# back to a name regex search, which is imprecise but better than nothing.
CATEGORY_TAGS: dict[str, list[tuple[str, str]]] = {
    "plumber": [("craft", "plumber"), ("shop", "plumber")],
    "electrician": [("craft", "electrician")],
    "hvac": [("craft", "hvac")],
    "roofer": [("craft", "roofer")],
    "carpenter": [("craft", "carpenter")],
    "painter": [("craft", "painter")],
    "landscaper": [("craft", "gardener"), ("shop", "garden_centre")],
    "restaurant": [("amenity", "restaurant")],
    "cafe": [("amenity", "cafe")],
    "bar": [("amenity", "bar"), ("amenity", "pub")],
    "bakery": [("shop", "bakery")],
    "barber": [("shop", "hairdresser")],
    "salon": [("shop", "hairdresser"), ("shop", "beauty")],
    "hair salon": [("shop", "hairdresser")],
    "nail salon": [("shop", "beauty")],
    "spa": [("leisure", "spa"), ("shop", "massage")],
    "gym": [("leisure", "fitness_centre")],
    "dentist": [("amenity", "dentist")],
    "doctor": [("amenity", "doctors")],
    "veterinarian": [("amenity", "veterinary")],
    "vet": [("amenity", "veterinary")],
    "lawyer": [("office", "lawyer")],
    "accountant": [("office", "accountant")],
    "insurance": [("office", "insurance")],
    "real estate": [("office", "estate_agent")],
    "auto repair": [("shop", "car_repair")],
    "mechanic": [("shop", "car_repair")],
    "car wash": [("amenity", "car_wash")],
    "tattoo": [("shop", "tattoo")],
    "florist": [("shop", "florist")],
    "butcher": [("shop", "butcher")],
    "pet grooming": [("shop", "pet_grooming")],
    "laundry": [("shop", "laundry"), ("shop", "dry_cleaning")],
    "cleaner": [("shop", "dry_cleaning")],
    "photographer": [("craft", "photographer")],
    "locksmith": [("craft", "locksmith")],
    "jeweler": [("shop", "jewelry")],
    "furniture": [("shop", "furniture")],
    "hardware": [("shop", "hardware"), ("shop", "doityourself")],
    "pharmacy": [("amenity", "pharmacy")],
    "daycare": [("amenity", "childcare")],
    "childcare": [("amenity", "childcare")],
}


class OpenStreetMapSource(LeadSource):
    name = "openstreetmap"
    label = "OpenStreetMap"

    def fetch(
        self, category: str, location: str, limit: int = 60, progress: ProgressFn | None = None
    ) -> list[Lead]:
        if progress:
            progress(f"OpenStreetMap: geocoding {location}")
        lat, lon = self._geocode(location)

        query = self._build_query(category, lat, lon, radius_m=15000, limit=limit)
        if progress:
            progress("OpenStreetMap: querying Overpass")

        elements = self._overpass(query)
        leads: list[Lead] = []
        for element in elements:
            lead = self._parse(element)
            if lead is not None:
                leads.append(lead)
            if len(leads) >= limit:
                break
        return leads

    # ------------------------------------------------------------------
    def _geocode(self, location: str) -> tuple[float, float]:
        try:
            resp = self.session.get(
                NOMINATIM,
                params={"q": location, "format": "json", "limit": 1},
                timeout=self.config.request_timeout,
                headers={"User-Agent": "prospector-lead-tool/1.0 (contact via config)"},
            )
        except requests.RequestException as exc:
            raise SourceError(f"Geocoding failed: {exc}") from exc

        if resp.status_code != 200:
            raise SourceError(f"Nominatim HTTP {resp.status_code}")
        results = resp.json()
        if not results:
            raise SourceError(f"Could not geocode '{location}'. Try 'City, ST'.")
        time.sleep(1.1)  # Nominatim asks for max 1 req/sec; honour it.
        return float(results[0]["lat"]), float(results[0]["lon"])

    def _build_query(
        self, category: str, lat: float, lon: float, radius_m: int, limit: int
    ) -> str:
        tags = self._tags_for(category)
        around = f"around:{radius_m},{lat},{lon}"

        if tags:
            clauses = "".join(
                f'node["{k}"="{v}"]({around});way["{k}"="{v}"]({around});'
                for k, v in tags
            )
        else:
            safe = category.replace('"', "").replace("\\", "")
            clauses = (
                f'node["name"~"{safe}",i]["shop"]({around});'
                f'way["name"~"{safe}",i]["shop"]({around});'
                f'node["name"~"{safe}",i]["office"]({around});'
                f'node["name"~"{safe}",i]["craft"]({around});'
            )
        return f"[out:json][timeout:60];({clauses});out center tags {limit * 3};"

    @staticmethod
    def _tags_for(category: str) -> list[tuple[str, str]]:
        key = category.lower().strip()
        if key in CATEGORY_TAGS:
            return CATEGORY_TAGS[key]
        for name, tags in CATEGORY_TAGS.items():
            if name in key or key in name:
                return tags
        return []

    def _overpass(self, query: str) -> list[dict]:
        last_error = "no endpoint responded"
        for endpoint in OVERPASS_ENDPOINTS:
            try:
                resp = requests.post(
                    endpoint, data={"data": query}, timeout=90,
                    headers={"User-Agent": self.config.user_agent},
                )
            except requests.RequestException as exc:
                last_error = str(exc)
                continue
            if resp.status_code == 200:
                try:
                    return resp.json().get("elements", [])
                except ValueError:
                    last_error = "Overpass returned non-JSON"
                    continue
            last_error = f"HTTP {resp.status_code}"
            # 429/504 from a busy mirror is routine - just try the next one.
        raise SourceError(f"Overpass query failed ({last_error}). Try again shortly.")

    # ------------------------------------------------------------------
    def _parse(self, element: dict) -> Lead | None:
        tags = element.get("tags", {})
        name = self._clean(tags.get("name"))
        if not name:
            return None  # An unnamed node is not a sellable lead.

        center = element.get("center") or {}
        lat = element.get("lat") or center.get("lat")
        lon = element.get("lon") or center.get("lon")

        website = (
            tags.get("website")
            or tags.get("contact:website")
            or tags.get("url")
            or ""
        )
        street_number = tags.get("addr:housenumber", "")
        street_name = tags.get("addr:street", "")

        lead = Lead(
            name=name,
            source=self.name,
            source_id=f"{element.get('type', 'node')}/{element.get('id', '')}",
            phone=self._clean(tags.get("phone") or tags.get("contact:phone") or ""),
            email=self._clean(tags.get("email") or tags.get("contact:email") or ""),
            street=" ".join(p for p in (street_number, street_name) if p),
            city=self._clean(tags.get("addr:city", "")),
            state=self._clean(tags.get("addr:state", "")),
            postal_code=self._clean(tags.get("addr:postcode", "")),
            listed_url=website,
            categories=self._categories(tags),
            hours=self._hours(tags.get("opening_hours", "")),
            latitude=float(lat) if lat is not None else None,
            longitude=float(lon) if lon is not None else None,
        )

        for key in ("contact:facebook", "contact:instagram", "facebook", "instagram"):
            if tags.get(key):
                lead.social_links.append(tags[key])
        return lead

    @staticmethod
    def _categories(tags: dict) -> list[str]:
        out = []
        for key in ("shop", "amenity", "craft", "office", "leisure", "cuisine"):
            if tags.get(key):
                out.append(str(tags[key]).replace("_", " ").title())
        return out[:5]

    @staticmethod
    def _hours(raw: str) -> dict[str, str]:
        """OSM packs hours into one opaque string; surface it verbatim.

        Parsing the full opening_hours grammar is a project of its own, and a
        wrong parse would print incorrect hours on a client's website - far
        worse than printing the raw string or nothing.
        """
        return {"Hours": raw} if raw else {}
