"""Source registry.

Adding a source means writing one `LeadSource` subclass and adding it here.
"""

from __future__ import annotations

from ..config import Config
from .base import LeadSource, SourceError
from .google_places import GooglePlacesSource
from .openstreetmap import OpenStreetMapSource
from .yellowpages import YellowPagesSource
from .yelp import YelpSource

SOURCE_CLASSES: dict[str, type[LeadSource]] = {
    YellowPagesSource.name: YellowPagesSource,
    GooglePlacesSource.name: GooglePlacesSource,
    OpenStreetMapSource.name: OpenStreetMapSource,
    YelpSource.name: YelpSource,
}

# Order matters: the first source that returns results seeds the dedupe set,
# so the highest-quality data should come first.
DEFAULT_ORDER = ["google_places", "yellowpages", "openstreetmap", "yelp"]


def build_source(name: str, config: Config) -> LeadSource:
    try:
        return SOURCE_CLASSES[name](config)
    except KeyError:
        raise SourceError(f"Unknown source '{name}'. Known: {', '.join(SOURCE_CLASSES)}") from None


def available_sources(config: Config) -> list[dict[str, object]]:
    """Readiness of every source, for the dashboard's source picker."""
    out = []
    for name in DEFAULT_ORDER:
        source = build_source(name, config)
        ok, reason = source.available()
        out.append(
            {
                "name": name,
                "label": source.label,
                "ready": ok,
                "reason": reason,
                "needs_key": source.needs_key,
            }
        )
    return out


__all__ = [
    "LeadSource",
    "SourceError",
    "SOURCE_CLASSES",
    "DEFAULT_ORDER",
    "build_source",
    "available_sources",
]
