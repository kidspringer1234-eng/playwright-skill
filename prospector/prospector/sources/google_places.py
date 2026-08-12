"""Google Places API (New) source.

The highest-quality source by a wide margin: near-complete small-business
coverage, reliable phone numbers, and an explicit `websiteUri` field whose
*absence* is exactly the signal we want.

Cost: Text Search bills roughly $32/1000 requests, and Google's free monthly
credit covers a few thousand. Each request returns up to 20 businesses, so a
typical search costs a few cents.
"""

from __future__ import annotations

import requests

from ..models import Lead
from .base import LeadSource, ProgressFn, SourceError

ENDPOINT = "https://places.googleapis.com/v1/places:searchText"

FIELD_MASK = ",".join(
    [
        "places.id",
        "places.displayName",
        "places.formattedAddress",
        "places.addressComponents",
        "places.nationalPhoneNumber",
        "places.internationalPhoneNumber",
        "places.websiteUri",
        "places.rating",
        "places.userRatingCount",
        "places.types",
        "places.location",
        "places.regularOpeningHours",
        "places.businessStatus",
        "nextPageToken",
    ]
)

_COMPONENT_MAP = {
    "route": "street",
    "street_number": "street_number",
    "locality": "city",
    "postal_town": "city",
    "administrative_area_level_1": "state",
    "postal_code": "postal_code",
    "country": "country",
}


class GooglePlacesSource(LeadSource):
    name = "google_places"
    label = "Google Places"
    needs_key = True

    def available(self) -> tuple[bool, str]:
        if not self.config.google_places_key:
            return False, "GOOGLE_PLACES_API_KEY is not set"
        return True, "ready"

    def fetch(
        self, category: str, location: str, limit: int = 60, progress: ProgressFn | None = None
    ) -> list[Lead]:
        ok, reason = self.available()
        if not ok:
            raise SourceError(reason)

        leads: list[Lead] = []
        page_token: str | None = None
        query = f"{category} in {location}"

        for page in range(3):  # Google caps text search at 3 pages / 60 results
            if len(leads) >= limit:
                break
            if progress:
                progress(f"Google Places: page {page + 1}")

            body: dict[str, object] = {"textQuery": query, "maxResultCount": 20}
            if page_token:
                body["pageToken"] = page_token

            try:
                resp = requests.post(
                    ENDPOINT,
                    json=body,
                    headers={
                        "Content-Type": "application/json",
                        "X-Goog-Api-Key": self.config.google_places_key or "",
                        "X-Goog-FieldMask": FIELD_MASK,
                    },
                    timeout=self.config.request_timeout,
                )
            except requests.RequestException as exc:
                raise SourceError(f"Google Places request failed: {exc}") from exc

            if resp.status_code == 403:
                raise SourceError(
                    "Google Places returned 403. Enable the Places API (New) in your "
                    "Cloud project and confirm the key has no referrer restriction."
                )
            if resp.status_code != 200:
                detail = ""
                try:
                    detail = resp.json().get("error", {}).get("message", "")
                except ValueError:
                    detail = resp.text[:200]
                raise SourceError(f"Google Places HTTP {resp.status_code}: {detail}")

            payload = resp.json()
            for place in payload.get("places", []):
                leads.append(self._parse(place))
                if len(leads) >= limit:
                    break

            page_token = payload.get("nextPageToken")
            if not page_token:
                break

        return leads

    # ------------------------------------------------------------------
    def _parse(self, place: dict) -> Lead:
        parts = self._address_parts(place.get("addressComponents", []))
        street = " ".join(
            p for p in (parts.get("street_number", ""), parts.get("street", "")) if p
        ).strip()

        lead = Lead(
            name=(place.get("displayName") or {}).get("text", "").strip(),
            source=self.name,
            source_id=place.get("id", ""),
            phone=place.get("nationalPhoneNumber") or place.get("internationalPhoneNumber") or "",
            street=street or self._street_from_formatted(place.get("formattedAddress", "")),
            city=parts.get("city", ""),
            state=parts.get("state", ""),
            postal_code=parts.get("postal_code", ""),
            country=parts.get("country", "US") or "US",
            listed_url=place.get("websiteUri", "") or "",
            categories=self._categories(place.get("types", [])),
            rating=place.get("rating"),
            review_count=place.get("userRatingCount"),
            hours=self._hours(place.get("regularOpeningHours", {})),
            latitude=(place.get("location") or {}).get("latitude"),
            longitude=(place.get("location") or {}).get("longitude"),
        )
        lead.raw["business_status"] = place.get("businessStatus", "")
        lead.raw["formatted_address"] = place.get("formattedAddress", "")
        return lead

    @staticmethod
    def _address_parts(components: list[dict]) -> dict[str, str]:
        out: dict[str, str] = {}
        for comp in components:
            for kind in comp.get("types", []):
                field = _COMPONENT_MAP.get(kind)
                if field and field not in out:
                    out[field] = (
                        comp.get("shortText", "")
                        if field in ("state", "country")
                        else comp.get("longText", "")
                    )
        return out

    @staticmethod
    def _street_from_formatted(formatted: str) -> str:
        return formatted.split(",")[0].strip() if formatted else ""

    @staticmethod
    def _categories(types: list[str]) -> list[str]:
        skip = {"point_of_interest", "establishment", "store", "food"}
        pretty = [t.replace("_", " ").title() for t in types if t not in skip]
        return pretty[:5]

    @staticmethod
    def _hours(hours: dict) -> dict[str, str]:
        out: dict[str, str] = {}
        for line in hours.get("weekdayDescriptions", []) or []:
            day, _, rest = line.partition(":")
            if day and rest:
                out[day.strip()] = rest.strip()
        return out
