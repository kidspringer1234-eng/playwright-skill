"""Shared plumbing for every lead source.

All four sources return the same `Lead` shape, so the rest of the pipeline
never knows or cares where a lead came from. Adding a fifth source means
writing one `fetch()` method.
"""

from __future__ import annotations

import logging
import random
import time
from abc import ABC, abstractmethod
from typing import Callable

import requests

from ..config import Config
from ..models import Lead

log = logging.getLogger(__name__)

ProgressFn = Callable[[str], None]


class SourceError(RuntimeError):
    """Raised when a source cannot run at all (missing key, hard block).

    Distinct from "ran fine, found nothing" - the dashboard reports these
    differently, because an empty result and a broken source look identical
    from the outside and that is exactly how a silent failure hides.
    """


class LeadSource(ABC):
    name: str = "base"
    label: str = "Base"
    needs_key: bool = False

    def __init__(self, config: Config):
        self.config = config
        self.session = requests.Session()
        self.session.headers.update(
            {
                "User-Agent": config.user_agent,
                "Accept-Language": "en-US,en;q=0.9",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            }
        )
        self._last_request = 0.0

    # ------------------------------------------------------------------
    def available(self) -> tuple[bool, str]:
        """Can this source run right now? Returns (ok, reason)."""
        return True, "ready"

    @abstractmethod
    def fetch(
        self, category: str, location: str, limit: int = 60, progress: ProgressFn | None = None
    ) -> list[Lead]:
        """Return raw leads. Website classification happens downstream."""

    # ------------------------------------------------------------------
    def _throttle(self) -> None:
        """Randomised delay between requests.

        Randomised rather than fixed: a metronome-perfect request interval is
        itself a bot signal, and it is free to avoid.
        """
        elapsed = time.time() - self._last_request
        wait = random.uniform(self.config.scrape_delay_min, self.config.scrape_delay_max)
        if elapsed < wait:
            time.sleep(wait - elapsed)
        self._last_request = time.time()

    def _get(
        self, url: str, *, params: dict | None = None, throttle: bool = True, retries: int = 2
    ) -> requests.Response | None:
        """GET with backoff. Returns None rather than raising on failure.

        A single failed page must degrade the result set, not kill the run -
        losing page 3 of 5 is far better than losing all five.
        """
        for attempt in range(retries + 1):
            if throttle:
                self._throttle()
            try:
                resp = self.session.get(
                    url, params=params, timeout=self.config.request_timeout
                )
            except requests.RequestException as exc:
                log.warning("%s: request failed (%s) attempt %s", self.name, exc, attempt + 1)
                time.sleep(2 ** attempt)
                continue

            if resp.status_code == 200:
                return resp
            if resp.status_code in (403, 429):
                log.warning(
                    "%s: blocked with HTTP %s - backing off", self.name, resp.status_code
                )
                time.sleep(5 * (attempt + 1))
                continue
            if 500 <= resp.status_code < 600:
                time.sleep(2 ** attempt)
                continue
            log.warning("%s: HTTP %s for %s", self.name, resp.status_code, url)
            return None
        return None

    @staticmethod
    def _clean(text: str | None) -> str:
        if not text:
            return ""
        return " ".join(text.split()).strip()
