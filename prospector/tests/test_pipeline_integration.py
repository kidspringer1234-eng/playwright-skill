"""Full-pipeline integration test with the network stubbed out.

Covers everything between "a source returned listings" and "a sellable site
exists on disk": cross-source dedupe, website verification wiring, prospect
filtering, persistence, and site generation.

The network itself is stubbed deliberately. Directory HTML and third-party
uptime are not things a test suite can assert on - a test that depends on
Yellow Pages being reachable fails for reasons that have nothing to do with
this code, and a red suite nobody trusts is worse than no suite.
"""

from __future__ import annotations

import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from prospector.config import Config  # noqa: E402
from prospector.models import Lead, WebStatus  # noqa: E402
from prospector.pipeline import Pipeline  # noqa: E402
from prospector.sources.base import LeadSource, SourceError  # noqa: E402
from prospector.storage import Store  # noqa: E402
from prospector.webcheck import WebVerdict  # noqa: E402


class StubSource(LeadSource):
    """A source that returns fixed listings without touching the network."""

    name = "stub"
    label = "Stub"

    def __init__(self, config: Config, leads: list[Lead], fail: str = ""):
        super().__init__(config)
        self._leads = leads
        self._fail = fail

    def fetch(self, category, location, limit=60, progress=None):
        if self._fail:
            raise SourceError(self._fail)
        if progress:
            progress(f"stub returning {len(self._leads)} listings")
        return list(self._leads)


def _config(tmp: Path) -> Config:
    config = Config()
    config.db_path = tmp / "p.db"
    config.out_dir = tmp / "out"
    config.out_dir.mkdir(parents=True, exist_ok=True)
    config.anthropic_key = None
    config.openai_base_url = None
    return config


def _patch(pipeline: Pipeline, sources: dict[str, LeadSource], verdicts: dict[str, WebVerdict]):
    """Redirect source construction and website probing to the stubs."""
    pipeline._default_sources = lambda: list(sources)

    import prospector.pipeline as pipeline_module

    pipeline_module.build_source = lambda name, config: sources[name]
    pipeline.checker.verify_lead = lambda lead, **kw: verdicts.get(
        lead.name, WebVerdict(WebStatus.NONE, "", "stubbed: nothing found")
    )


def test_pipeline_end_to_end():
    with tempfile.TemporaryDirectory() as tmp:
        config = _config(Path(tmp))
        store = Store(config.db_path)
        pipeline = Pipeline(config, store)

        # Two sources describing an overlapping set of businesses.
        yp_leads = [
            Lead(name="Mike's Plumbing", source="yp", phone="(918) 555-0142",
                 street="1420 S Harvard", city="Tulsa", state="OK",
                 categories=["Plumbers"]),
            Lead(name="Budget Drain Co", source="yp", phone="(918) 555-8877",
                 city="Tulsa", state="OK", categories=["Plumbers"]),
            Lead(name="BigCorp Plumbing", source="yp", phone="(918) 555-3333",
                 city="Tulsa", state="OK", categories=["Plumbers"],
                 listed_url="https://bigcorpplumbing.com"),
        ]
        # Same Mike, different formatting and extra facts - must merge, not duplicate.
        google_leads = [
            Lead(name="Mikes Plumbing LLC", source="google", phone="918-555-0142",
                 city="Tulsa", state="OK", rating=4.6, review_count=38,
                 latitude=36.11, longitude=-95.92, categories=["Plumber"]),
            Lead(name="Ace Rooter", source="google", phone="(918) 555-4444",
                 city="Tulsa", state="OK", categories=["Plumber"], rating=4.1,
                 review_count=12),
        ]

        sources = {
            "yp": StubSource(config, yp_leads),
            "google": StubSource(config, google_leads),
        }
        verdicts = {
            "Mike's Plumbing": WebVerdict(WebStatus.NONE, "", "no website found"),
            "Budget Drain Co": WebVerdict(WebStatus.DEAD, "http://budgetdrain.com",
                                          "does not load (connection)"),
            "BigCorp Plumbing": WebVerdict(WebStatus.LIVE, "https://bigcorpplumbing.com",
                                           "working website"),
            "Ace Rooter": WebVerdict(WebStatus.SOCIAL_ONLY, "https://facebook.com/acerooter",
                                     "listing points at a social page"),
        }
        _patch(pipeline, sources, verdicts)

        result = pipeline.search("plumbers", "Tulsa, OK", sources=["yp", "google"])

        # 5 raw listings -> 4 businesses after the phone-based merge.
        assert len(result.leads) == 4, f"dedupe failed: {len(result.leads)} businesses"

        mike = next(l for l in result.leads if l.phone_digits.endswith("5550142"))
        assert mike.rating == 4.6, "facts from the second source were not merged in"
        assert mike.latitude is not None, "coordinates were not merged in"

        # The business with a working site must be filtered out.
        names = {l.name for l in result.prospects}
        assert "BigCorp Plumbing" not in names, "a business with a live site was kept"
        assert len(result.prospects) == 3, f"expected 3 prospects, got {len(result.prospects)}"

        # Ranking: dead site is the hottest lead, ahead of no site at all.
        assert result.prospects[0].web_status is WebStatus.DEAD, (
            f"expected the dead-site lead first, got {result.prospects[0].web_status}"
        )

        # Only prospects are persisted.
        assert result.new_count == 3
        stored = store.list_leads()
        assert len(stored) == 3
        print(f"ok  pipeline: 5 listings -> 4 deduped -> 3 prospects, "
              f"hottest is {result.prospects[0].name}")


def test_failing_source_is_reported_not_swallowed():
    """A blocked scraper must never look like 'this town has no businesses'."""
    with tempfile.TemporaryDirectory() as tmp:
        config = _config(Path(tmp))
        store = Store(config.db_path)
        pipeline = Pipeline(config, store)

        good = [Lead(name="Real Business", source="ok", phone="(918) 555-1000", city="Tulsa")]
        sources = {
            "broken": StubSource(config, [], fail="blocked by the directory"),
            "ok": StubSource(config, good),
        }
        _patch(pipeline, sources, {})

        result = pipeline.search("plumbers", "Tulsa, OK", sources=["broken", "ok"])

        assert result.errors, "a failed source produced no error report"
        assert any("blocked" in e for e in result.errors)
        # The working source still delivered.
        assert len(result.leads) == 1, "one bad source killed the whole run"
        print(f"ok  failing source reported: {result.errors[0]}")


def test_full_run_produces_sellable_sites():
    """From search to a folder you could hand a client."""
    with tempfile.TemporaryDirectory() as tmp:
        config = _config(Path(tmp))
        store = Store(config.db_path)
        pipeline = Pipeline(config, store)

        leads = [
            Lead(name="Bella Hair Studio", source="s", phone="(918) 555-2200",
                 street="12 Main St", city="Tulsa", state="OK",
                 categories=["Hair Salon"], rating=4.9, review_count=64),
            Lead(name="Tony's Pizza", source="s", phone="(918) 555-3300",
                 street="900 Cherry St", city="Tulsa", state="OK",
                 categories=["Pizza", "Restaurant"]),
        ]
        _patch(pipeline, {"s": StubSource(config, leads)}, {})
        result = pipeline.search("various", "Tulsa, OK", sources=["s"])
        assert len(result.prospects) == 2

        from prospector.sitegen import build_site
        from prospector.sitegen.themes import pick_theme

        built = []
        for lead in result.prospects:
            path = build_site(lead, config, use_llm=False)
            built.append((lead, path))

            pages = sorted(p.name for p in path.glob("*.html"))
            assert pages == ["about.html", "contact.html", "index.html",
                             "reviews.html", "services.html"], pages

            index = (path / "index.html").read_text(encoding="utf-8")
            assert lead.name in index
            assert lead.phone in index, "the phone number is missing from the homepage"
            assert "tel:" in index, "no click-to-call link"
            assert (path / "PITCH.md").read_text(encoding="utf-8").count(lead.name) >= 2

        # Different trades must not produce the same-looking site.
        theme_a = pick_theme(built[0][0].categories, built[0][0].name).key
        theme_b = pick_theme(built[1][0].categories, built[1][0].name).key
        assert theme_a != theme_b, "a salon and a pizzeria got the same theme"

        css_a = (built[0][1] / "site.css").read_text(encoding="utf-8")
        css_b = (built[1][1] / "site.css").read_text(encoding="utf-8")
        assert css_a != css_b, "themes produced identical stylesheets"
        print(f"ok  2 sellable sites built with distinct themes ({theme_a} vs {theme_b})")


def main() -> int:
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    failures = []
    for test in tests:
        try:
            test()
        except AssertionError as exc:
            failures.append((test.__name__, str(exc) or "assertion failed"))
            print(f"FAIL  {test.__name__}: {exc}")
        except Exception as exc:  # noqa: BLE001
            import traceback
            failures.append((test.__name__, f"{type(exc).__name__}: {exc}"))
            print(f"ERROR {test.__name__}: {traceback.format_exc()}")
    print(f"\n{len(tests) - len(failures)}/{len(tests)} passed")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
