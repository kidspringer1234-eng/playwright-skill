"""Runtime configuration.

Everything is read from the environment so no key ever lands in the repo.
Copy `.env.example` to `.env` and fill in what you have; every key is optional
and the tool degrades to a working free path when one is missing.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def _load_dotenv(path: Path) -> None:
    """Minimal .env loader.

    Deliberately not python-dotenv: this is twenty lines and removes a
    dependency from the install path. Real environment variables always win,
    so an exported key is never silently overridden by a stale file.
    """
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv(PROJECT_ROOT / ".env")


def _flag(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() not in {"0", "false", "no", "off", ""}


def _num(name: str, default: float) -> float:
    """Read a numeric env var, falling back to the default on garbage.

    A typo must never widen a rate limit into a hammering loop, so an
    unparseable value returns the default rather than 0.
    """
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = float(raw)
    except ValueError:
        return default
    return value if value >= 0 else default


@dataclass
class Config:
    # --- data sources -------------------------------------------------
    google_places_key: str | None = field(
        default_factory=lambda: os.environ.get("GOOGLE_PLACES_API_KEY") or None
    )

    # --- optional LLM for site copy -----------------------------------
    # Works with Anthropic directly, or ANY OpenAI-compatible endpoint
    # (OmniRoute, Ollama, LM Studio, OpenRouter, ...). Without either the
    # generator falls back to deterministic template copy.
    anthropic_key: str | None = field(
        default_factory=lambda: os.environ.get("ANTHROPIC_API_KEY") or None
    )
    anthropic_model: str = field(
        default_factory=lambda: os.environ.get("PROSPECTOR_ANTHROPIC_MODEL", "claude-sonnet-5")
    )
    openai_base_url: str | None = field(
        default_factory=lambda: os.environ.get("OPENAI_BASE_URL") or None
    )
    openai_key: str | None = field(
        default_factory=lambda: os.environ.get("OPENAI_API_KEY") or None
    )
    openai_model: str = field(
        default_factory=lambda: os.environ.get("PROSPECTOR_OPENAI_MODEL", "gpt-4o-mini")
    )

    # --- scraping politeness ------------------------------------------
    # Randomised delay between directory page fetches. Keep these humane:
    # hammering a directory gets your IP blocked within the hour and the
    # tool stops working entirely.
    scrape_delay_min: float = field(default_factory=lambda: _num("PROSPECTOR_DELAY_MIN", 2.0))
    scrape_delay_max: float = field(default_factory=lambda: _num("PROSPECTOR_DELAY_MAX", 4.5))
    request_timeout: float = field(default_factory=lambda: _num("PROSPECTOR_TIMEOUT", 20.0))
    max_pages: int = field(default_factory=lambda: int(_num("PROSPECTOR_MAX_PAGES", 3)))
    user_agent: str = field(
        default_factory=lambda: os.environ.get(
            "PROSPECTOR_USER_AGENT",
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
            "(KHTML, like Gecko) Chrome/125.0 Safari/537.36",
        )
    )

    # --- website liveness probe ---------------------------------------
    verify_websites: bool = field(default_factory=lambda: _flag("PROSPECTOR_VERIFY_SITES", True))
    verify_timeout: float = field(default_factory=lambda: _num("PROSPECTOR_VERIFY_TIMEOUT", 8.0))

    # --- your business details (used in the generated sites/pitches) ---
    agency_name: str = field(
        default_factory=lambda: os.environ.get("PROSPECTOR_AGENCY_NAME", "")
    )
    agency_phone: str = field(
        default_factory=lambda: os.environ.get("PROSPECTOR_AGENCY_PHONE", "")
    )
    agency_email: str = field(
        default_factory=lambda: os.environ.get("PROSPECTOR_AGENCY_EMAIL", "")
    )
    price: int = field(default_factory=lambda: int(_num("PROSPECTOR_PRICE", 500)))

    # --- contact form delivery for the generated sites ----------------
    # Formspree gives the client a working contact form with no backend.
    # Left blank, the form degrades to a mailto: link, which still works.
    formspree_id: str = field(
        default_factory=lambda: os.environ.get("PROSPECTOR_FORMSPREE_ID", "")
    )

    # --- paths ---------------------------------------------------------
    db_path: Path = field(
        default_factory=lambda: Path(
            os.environ.get("PROSPECTOR_DB", str(PROJECT_ROOT / "data" / "leads.db"))
        )
    )
    out_dir: Path = field(
        default_factory=lambda: Path(
            os.environ.get("PROSPECTOR_OUT", str(PROJECT_ROOT / "out"))
        )
    )

    def __post_init__(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.out_dir.mkdir(parents=True, exist_ok=True)
        if self.scrape_delay_max < self.scrape_delay_min:
            self.scrape_delay_max = self.scrape_delay_min

    # --- capability probes ---------------------------------------------
    @property
    def has_llm(self) -> bool:
        return bool(self.anthropic_key or (self.openai_base_url and True))

    @property
    def llm_provider(self) -> str:
        if self.anthropic_key:
            return "anthropic"
        if self.openai_base_url:
            return "openai-compatible"
        return "none"

    def source_status(self) -> dict[str, str]:
        """Human-readable readiness of each lead source, for the dashboard."""
        return {
            "yellowpages": "ready (no key needed)",
            "openstreetmap": "ready (no key needed)",
            "google_places": "ready" if self.google_places_key else "needs GOOGLE_PLACES_API_KEY",
            "yelp": "degraded - heavy bot detection, expect partial results",
        }


CONFIG = Config()
