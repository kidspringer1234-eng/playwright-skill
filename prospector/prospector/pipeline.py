"""Search orchestration: sources -> dedupe -> verify -> store.

The one rule enforced here: a source that fails is *reported*, never silently
swallowed. An empty result and a blocked scraper look identical from the
outside, and confusing the two is how you conclude "there are no leads in this
town" when really your IP got rate-limited.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Callable

from .config import Config
from .enrich import enrich_leads
from .models import Lead, WebStatus
from .sources import DEFAULT_ORDER, build_source
from .sources.base import SourceError
from .storage import Store
from .webcheck import WebsiteChecker

log = logging.getLogger(__name__)

ProgressFn = Callable[[str], None]


@dataclass
class SearchResult:
    category: str
    location: str
    leads: list[Lead] = field(default_factory=list)
    source_reports: dict[str, str] = field(default_factory=dict)
    errors: list[str] = field(default_factory=list)
    new_count: int = 0
    updated_count: int = 0

    @property
    def prospects(self) -> list[Lead]:
        return sorted(
            (lead for lead in self.leads if lead.web_status.is_prospect),
            key=lambda x: x.heat,
            reverse=True,
        )

    @property
    def summary(self) -> str:
        total = len(self.leads)
        keep = len(self.prospects)
        return f"{total} businesses checked, {keep} without a working website"


class Pipeline:
    def __init__(self, config: Config, store: Store):
        self.config = config
        self.store = store
        self.checker = WebsiteChecker(config)

    def search(
        self,
        category: str,
        location: str,
        *,
        sources: list[str] | None = None,
        limit: int = 60,
        verify: bool = True,
        progress: ProgressFn | None = None,
    ) -> SearchResult:
        def emit(message: str) -> None:
            log.info(message)
            if progress:
                progress(message)

        chosen = sources or self._default_sources()
        result = SearchResult(category=category, location=location)
        collected: dict[str, Lead] = {}

        for name in chosen:
            try:
                source = build_source(name, self.config)
            except SourceError as exc:
                result.errors.append(str(exc))
                continue

            ok, reason = source.available()
            if not ok:
                result.source_reports[name] = f"skipped: {reason}"
                emit(f"{source.label}: skipped ({reason})")
                continue

            emit(f"Searching {source.label} for '{category}' in {location}")
            try:
                found = source.fetch(category, location, limit=limit, progress=emit)
            except SourceError as exc:
                result.source_reports[name] = f"failed: {exc}"
                result.errors.append(f"{source.label}: {exc}")
                emit(f"{source.label} failed: {exc}")
                continue
            except Exception as exc:  # noqa: BLE001 - a source bug must not kill the run
                log.exception("unexpected error in source %s", name)
                result.source_reports[name] = f"error: {exc}"
                result.errors.append(f"{source.label}: unexpected error - {exc}")
                continue

            merged = 0
            for lead in found:
                key = lead.fingerprint
                if key in collected:
                    self._merge(collected[key], lead)
                    merged += 1
                else:
                    collected[key] = lead
            result.source_reports[name] = (
                f"{len(found)} listings ({merged} merged as duplicates)"
            )
            emit(f"{source.label}: {len(found)} listings, {merged} were duplicates")

        leads = list(collected.values())
        if not leads:
            emit("No listings returned by any source.")
            result.leads = []
            return result

        if verify:
            emit(f"Checking websites for {len(leads)} businesses...")
            self.checker.verify_batch(leads, progress=emit)
        else:
            from .models import classify_url

            for lead in leads:
                lead.web_status = classify_url(lead.listed_url)
                lead.web_note = "not verified"

        emit("Enriching contact details...")
        enrich_leads(leads, self.config)

        result.leads = leads
        prospects = result.prospects
        new, updated = self.store.upsert_many(prospects)
        result.new_count, result.updated_count = new, updated

        self.store.log_search(
            category, location, ",".join(chosen), len(leads), len(prospects)
        )
        emit(f"Done: {result.summary} - {new} new, {updated} already known")
        return result

    # ------------------------------------------------------------------
    def _default_sources(self) -> list[str]:
        """Every source that can actually run right now, best first."""
        usable = []
        for name in DEFAULT_ORDER:
            source = build_source(name, self.config)
            ok, _ = source.available()
            if ok:
                usable.append(name)
        return usable

    @staticmethod
    def _merge(target: Lead, other: Lead) -> None:
        """Fold a duplicate listing into the one we keep.

        Fill gaps only - never overwrite a value we already have with a
        different one, because there is no way to tell which source is right
        and a churning address helps nobody.
        """
        for attr in (
            "phone", "email", "owner_name", "street", "city", "state",
            "postal_code", "listed_url",
        ):
            if not getattr(target, attr) and getattr(other, attr):
                setattr(target, attr, getattr(other, attr))

        if target.rating is None and other.rating is not None:
            target.rating = other.rating
        if not target.review_count and other.review_count:
            target.review_count = other.review_count
        if target.latitude is None and other.latitude is not None:
            target.latitude, target.longitude = other.latitude, other.longitude
        if not target.hours and other.hours:
            target.hours = other.hours

        for category in other.categories:
            if category not in target.categories:
                target.categories.append(category)
        for link in other.social_links:
            if link not in target.social_links:
                target.social_links.append(link)

        target.raw.setdefault("also_found_in", []).append(other.source)
