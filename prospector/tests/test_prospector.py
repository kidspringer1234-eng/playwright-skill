"""End-to-end tests. No network access required.

Run:  python3 -m pytest tests/ -q
  or: python3 tests/test_prospector.py
"""

from __future__ import annotations

import json
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from prospector.config import Config  # noqa: E402
from prospector.enrich import enrich_leads, extract_owner_name, normalize_phone  # noqa: E402
from prospector.models import Lead, PipelineStage, WebStatus, classify_url  # noqa: E402
from prospector.sitegen import build_site  # noqa: E402
from prospector.sitegen.themes import pick_theme  # noqa: E402
from prospector.sources.yellowpages import YellowPagesSource  # noqa: E402
from prospector.storage import Store  # noqa: E402


def _config(tmp: Path) -> Config:
    config = Config()
    config.db_path = tmp / "test.db"
    config.out_dir = tmp / "out"
    config.out_dir.mkdir(parents=True, exist_ok=True)
    config.anthropic_key = None
    config.openai_base_url = None
    return config


def sample_lead(**overrides) -> Lead:
    data = dict(
        name="Mike's Plumbing & Drain",
        source="yellowpages",
        phone="(918) 555-0142",
        street="1420 S Harvard Ave",
        city="Tulsa",
        state="OK",
        postal_code="74112",
        categories=["Plumbers", "Water Heaters"],
        rating=4.6,
        review_count=38,
        latitude=36.1156,
        longitude=-95.92,
        web_status=WebStatus.NONE,
    )
    data.update(overrides)
    return Lead(**data)


# ---------------------------------------------------------------- models
def test_url_classification():
    assert classify_url("") is WebStatus.NONE
    assert classify_url(None) is WebStatus.NONE
    assert classify_url("https://facebook.com/mikesplumbing") is WebStatus.SOCIAL_ONLY
    assert classify_url("http://www.FACEBOOK.com/x") is WebStatus.SOCIAL_ONLY
    assert classify_url("https://www.yelp.com/biz/mikes") is WebStatus.DIRECTORY
    assert classify_url("https://mikesplumbing.business.site") is WebStatus.DIRECTORY
    # A plausible real domain cannot be judged without fetching it.
    assert classify_url("https://mikesplumbing.com") is WebStatus.UNKNOWN
    print("ok  url classification")


def test_prospect_membership():
    assert WebStatus.DEAD.is_prospect
    assert WebStatus.NONE.is_prospect
    assert WebStatus.SOCIAL_ONLY.is_prospect
    assert not WebStatus.LIVE.is_prospect
    # UNKNOWN means "we could not find out" - not a claim of absence, so it
    # must never be sold as a lead.
    assert not WebStatus.UNKNOWN.is_prospect
    print("ok  prospect membership")


def test_fingerprint_matches_on_phone():
    """Two listings with one phone number are one business."""
    a = sample_lead(name="Mike's Plumbing & Drain", source="yellowpages")
    b = sample_lead(name="Mikes Plumbing and Drain LLC", source="google_places",
                    phone="918-555-0142", street="1420 S Harvard")
    assert a.fingerprint == b.fingerprint
    # ...and a different number is a different business.
    c = sample_lead(phone="(918) 555-9999")
    assert c.fingerprint != a.fingerprint
    print("ok  fingerprint dedupe by phone")


def test_heat_ranking():
    """A dead site outranks no site; no phone is a heavy penalty."""
    dead = sample_lead(web_status=WebStatus.DEAD)
    none = sample_lead(web_status=WebStatus.NONE)
    unreachable = sample_lead(web_status=WebStatus.DEAD, phone="")
    assert dead.heat > none.heat
    assert unreachable.heat < dead.heat
    print(f"ok  heat ranking (dead={dead.heat} none={none.heat} nophone={unreachable.heat})")


def test_slug_and_phone_href():
    lead = sample_lead()
    assert re.fullmatch(r"[a-z0-9-]+", lead.slug), lead.slug
    assert lead.phone_href == "+19185550142"
    assert sample_lead(phone="").phone_href == ""
    print("ok  slug and tel href")


# ---------------------------------------------------------------- enrich
def test_owner_extraction():
    assert extract_owner_name("Mike's Plumbing") == "Mike"
    assert extract_owner_name("Maria's Hair Studio") == "Maria"
    assert extract_owner_name("Smith & Sons Roofing") == "Smith"
    assert extract_owner_name("Mike Johnson Plumbing") == "Mike Johnson"
    # Must stay silent rather than guess wrong - a wrong name on a cold call
    # is worse than no name.
    assert extract_owner_name("Tulsa Auto Repair") == ""
    assert extract_owner_name("A-1 Services") == ""
    assert extract_owner_name("") == ""
    print("ok  owner extraction is conservative")


def test_no_fabricated_emails():
    """A business with no domain must not acquire an invented address."""
    lead = sample_lead(web_status=WebStatus.NONE, listed_url="")
    enrich_leads([lead])
    assert lead.email == "", f"invented an email: {lead.email}"

    # With a real domain, a guess is allowed but must be flagged as one.
    with_site = sample_lead(web_status=WebStatus.DEAD, listed_url="https://mikesplumbing.com")
    enrich_leads([with_site])
    if with_site.email:
        assert with_site.raw.get("email_is_guess") is True
    print("ok  no fabricated emails")


def test_phone_normalisation():
    assert normalize_phone("9185550142") == "(918) 555-0142"
    assert normalize_phone("1-918-555-0142") == "(918) 555-0142"
    assert normalize_phone("918.555.0142") == "(918) 555-0142"
    print("ok  phone normalisation")


# ---------------------------------------------------------------- storage
def test_upsert_preserves_user_edits():
    """A re-scrape must not wipe your notes or unmark a sold lead."""
    with tempfile.TemporaryDirectory() as tmp:
        store = Store(Path(tmp) / "t.db")
        lead = sample_lead()
        assert store.upsert(lead) is True

        store.update_fields(
            lead.fingerprint, stage=PipelineStage.SOLD.value, notes="Paid $500 on Tuesday"
        )

        # The same business turns up again in a later search.
        again = sample_lead(rating=4.8, review_count=41)
        assert store.upsert(again) is False

        saved = store.get(lead.fingerprint)
        assert saved.stage is PipelineStage.SOLD, "stage was reset by a re-scrape"
        assert saved.notes == "Paid $500 on Tuesday", "notes were lost"
        assert saved.rating == 4.8, "fresh business facts should still update"
        print("ok  upsert preserves stage and notes")


def test_upsert_never_blanks_contact_data():
    with tempfile.TemporaryDirectory() as tmp:
        store = Store(Path(tmp) / "t.db")
        lead = sample_lead()
        store.upsert(lead)

        thin = sample_lead(street="", city="Tulsa", rating=None)
        thin.phone = lead.phone  # same business
        store.upsert(thin)

        saved = store.get(lead.fingerprint)
        assert saved.street == "1420 S Harvard Ave", "a thinner listing blanked the address"
        print("ok  upsert never downgrades a filled field to empty")


def test_prospect_filter_excludes_live_sites():
    with tempfile.TemporaryDirectory() as tmp:
        store = Store(Path(tmp) / "t.db")
        store.upsert(sample_lead(web_status=WebStatus.NONE))
        store.upsert(sample_lead(phone="(918) 555-1111", web_status=WebStatus.LIVE))
        assert len(store.list_leads(prospects_only=True)) == 1
        assert len(store.list_leads(prospects_only=False)) == 2
        print("ok  prospect filter excludes live sites")


# ---------------------------------------------------------------- sitegen
def test_theme_selection():
    assert pick_theme(["Plumbers"], "Mike's Plumbing").key == "home_services"
    assert pick_theme(["Hair Salon"], "Bella").key == "beauty"
    assert pick_theme(["Pizza"], "Tony's").key == "food"
    assert pick_theme(["Auto Repair"], "Joe's").key == "auto"
    assert pick_theme([], "Unclassifiable Thing").key == "default"
    # Falls back to the business name when categories are unhelpful.
    assert pick_theme([], "Downtown Dental Care").key == "health"
    print("ok  theme selection")


def test_site_builds_all_pages():
    with tempfile.TemporaryDirectory() as tmp:
        config = _config(Path(tmp))
        path = build_site(sample_lead(), config, use_llm=False)
        for name in ("index", "services", "about", "reviews", "contact"):
            page = path / f"{name}.html"
            assert page.is_file(), f"missing {name}.html"
            assert len(page.read_text(encoding="utf-8")) > 2000, f"{name}.html is suspiciously thin"
        for extra in ("site.css", "robots.txt", "sitemap.xml", "PITCH.md", "HANDOVER.md"):
            assert (path / extra).is_file(), f"missing {extra}"
        print("ok  all 5 pages + assets built")


def test_jsonld_is_valid_json():
    """Guards a real bug: Jinja autoescaping silently broke this markup.

    The page rendered perfectly while the structured data was unparseable,
    so nothing visible failed - exactly the kind of defect that ships.
    """
    with tempfile.TemporaryDirectory() as tmp:
        config = _config(Path(tmp))
        path = build_site(sample_lead(), config, use_llm=False)
        for name in ("index", "contact"):
            html = (path / f"{name}.html").read_text(encoding="utf-8")
            block = re.search(
                r'<script type="application/ld\+json">(.*?)</script>', html, re.S
            )
            assert block, f"no JSON-LD in {name}.html"
            raw = block.group(1)
            assert "&#34;" not in raw, "JSON-LD was HTML-escaped and is now unparseable"
            data = json.loads(raw.replace("<\\/", "</"))
            assert data["@type"] == "LocalBusiness"
            assert data["name"] == "Mike's Plumbing & Drain"
            assert data["telephone"] == "(918) 555-0142"
        print("ok  JSON-LD parses and survives escaping")


def test_jsonld_omits_unknown_facts():
    """No aggregateRating when there are no real reviews behind it."""
    with tempfile.TemporaryDirectory() as tmp:
        config = _config(Path(tmp))
        lead = sample_lead(rating=None, review_count=None)
        path = build_site(lead, config, use_llm=False)
        html = (path / "index.html").read_text(encoding="utf-8")
        raw = re.search(r'<script type="application/ld\+json">(.*?)</script>', html, re.S).group(1)
        data = json.loads(raw.replace("<\\/", "</"))
        assert "aggregateRating" not in data, "invented a rating with no reviews behind it"
        print("ok  JSON-LD omits facts we do not have")


def test_no_fabricated_testimonials():
    """The reviews page must never ship invented customer quotes."""
    with tempfile.TemporaryDirectory() as tmp:
        config = _config(Path(tmp))
        path = build_site(sample_lead(), config, use_llm=False)
        reviews = (path / "reviews.html").read_text(encoding="utf-8")

        # A fake testimonial almost always looks like: "quote" - Name X.
        fake = re.search(r'["“][A-Z][^"”]{25,}["”]\s*[-—]\s*[A-Z][a-z]+\s+[A-Z]\.', reviews)
        assert not fake, f"found what looks like a fabricated testimonial: {fake.group(0)}"
        print("ok  no fabricated testimonials on the reviews page")


def test_guessed_email_never_printed_on_client_site():
    """An inferred address must not appear on the client's own website."""
    with tempfile.TemporaryDirectory() as tmp:
        config = _config(Path(tmp))
        lead = sample_lead(web_status=WebStatus.DEAD, listed_url="https://mikesplumbing.com")
        enrich_leads([lead], config)
        if not lead.raw.get("email_is_guess"):
            print("skip guessed-email test (no guess produced)")
            return
        path = build_site(lead, config, use_llm=False)
        for page in path.glob("*.html"):
            assert lead.email not in page.read_text(encoding="utf-8"), (
                f"a guessed email was published on {page.name}"
            )
        print("ok  guessed email stays off the generated site")


def test_copy_fits_the_trade():
    """Guards a real bug: home-services language applied to every trade.

    The salon homepage read "provides dependable hair salon for homes and
    businesses ... call for a free estimate" - ungrammatical, and salons do
    not quote estimates. Wrong-trade copy is the tell that says "template"
    out loud, which is what loses a $500 sale.
    """
    with tempfile.TemporaryDirectory() as tmp:
        config = _config(Path(tmp))

        salon = build_site(
            sample_lead(name="Bella Hair Studio", phone="(918) 555-2200",
                        categories=["Hair Salon"]),
            config, use_llm=False,
        )
        home = (salon / "index.html").read_text(encoding="utf-8").lower()
        assert "free estimate" not in home, "offered a salon customer a free estimate"
        assert "for homes and businesses" not in home, "described a salon as serving homes and businesses"
        assert "appointment" in home, "a salon page should talk about appointments"

        pizza = build_site(
            sample_lead(name="Tony's Pizza", phone="(918) 555-3300",
                        categories=["Pizza", "Restaurant"]),
            config, use_llm=False,
        )
        home = (pizza / "index.html").read_text(encoding="utf-8").lower()
        assert "free estimate" not in home, "offered a pizzeria customer a free estimate"

        plumber = build_site(
            sample_lead(categories=["Plumbers"]), config, use_llm=False
        )
        home = (plumber / "index.html").read_text(encoding="utf-8").lower()
        assert "free estimate" in home, "a plumber page should offer an estimate"
        print("ok  copy fits the trade (no free estimates at the hair salon)")


def test_every_theme_has_a_voice():
    """A new theme without matching copy silently falls back to plumber voice."""
    from prospector.sitegen.copy import VOICE
    from prospector.sitegen.themes import THEMES

    missing = sorted(set(THEMES) - set(VOICE))
    assert not missing, f"themes with no voice entry: {missing}"
    for key, voice in VOICE.items():
        assert {"hero", "cta", "trust", "ask"} <= set(voice), f"{key} voice is incomplete"
        assert len(voice["trust"]) == 2, f"{key} trust item must be (value, label)"
    print(f"ok  all {len(THEMES)} themes have complete copy voices")


def test_pitch_matches_the_reason():
    """A 'your site is down' pitch must not go to a business with no site."""
    with tempfile.TemporaryDirectory() as tmp:
        config = _config(Path(tmp))

        dead = build_site(sample_lead(web_status=WebStatus.DEAD), config, use_llm=False)
        text = (dead / "PITCH.md").read_text(encoding="utf-8").lower()
        assert "isn't loading" in text or "not loading" in text

        none_path = build_site(
            sample_lead(name="Acme Plumbing", phone="(918) 555-7777",
                        web_status=WebStatus.NONE),
            config, use_llm=False,
        )
        text = (none_path / "PITCH.md").read_text(encoding="utf-8").lower()
        assert "couldn't find a website" in text
        assert "isn't loading" not in text, "sent a 'site is down' pitch to a business with no site"
        print("ok  pitch is keyed to why they are a lead")


# ---------------------------------------------------------------- scraping
YP_FIXTURE = """
<div class="search-results organic">
  <div class="result" data-listing-id="abc123">
    <div class="info">
      <h2 class="n"><a class="business-name" href="/tulsa-ok/mip/mikes-1"><span>Mike's Plumbing</span></a></h2>
      <div class="info-section info-primary">
        <div class="ratings"><div class="result-rating four half"></div><span class="count">(27)</span></div>
        <div class="categories"><a>Plumbers</a><a>Water Heaters</a></div>
        <div class="phones phone primary">(918) 555-0142</div>
        <div class="years-in-business"><div class="number">17</div>Years in Business</div>
        <div class="adr">
          <div class="street-address">1420 S Harvard Ave</div>
          <div class="locality">Tulsa, OK 74112</div>
        </div>
      </div>
      <div class="info-section info-secondary">
        <div class="links"><a class="track-visit-website" href="http://acmeplumbingtulsa.com">Website</a></div>
      </div>
    </div>
  </div>
  <div class="result" data-listing-id="def456">
    <div class="info">
      <h2 class="n"><a class="business-name" href="/tulsa-ok/mip/budget-2"><span>Budget Drain Co</span></a></h2>
      <div class="info-section info-primary">
        <div class="categories"><a>Plumbers</a></div>
        <div class="phones phone primary">(918) 555-8877</div>
        <div class="adr">
          <div class="street-address">88 N Peoria</div>
          <div class="locality">Tulsa, OK 74106</div>
        </div>
      </div>
      <div class="info-section info-secondary">
        <div class="links"><a href="/tulsa-ok/mip/budget-2">More Info</a></div>
      </div>
    </div>
  </div>
</div>
"""


def test_yellowpages_parser():
    source = YellowPagesSource(Config())
    cards = source._find_cards(YP_FIXTURE)
    assert len(cards) == 2, f"expected 2 cards, got {len(cards)}"

    first = source._parse_card(cards[0])
    assert first.name == "Mike's Plumbing"
    assert first.phone == "(918) 555-0142"
    assert first.street == "1420 S Harvard Ave"
    assert first.city == "Tulsa" and first.state == "OK" and first.postal_code == "74112"
    assert first.categories == ["Plumbers", "Water Heaters"]
    assert first.rating == 4.5, f"rating parsed as {first.rating}"
    assert first.review_count == 27
    assert first.years_in_business == 17
    assert first.listed_url == "http://acmeplumbingtulsa.com"

    # The second has only an internal YP link, which must NOT count as a website.
    second = source._parse_card(cards[1])
    assert second.listed_url == "", f"YP's own link counted as a website: {second.listed_url}"
    print("ok  yellow pages parser (incl. internal links are not websites)")


def test_block_detection():
    source = YellowPagesSource(Config())
    assert source._looks_blocked("<html><body>Please complete the CAPTCHA</body></html>")
    assert source._looks_blocked("<html>we detected unusual traffic</html>")
    assert not source._looks_blocked(YP_FIXTURE)
    print("ok  block detection")


def test_locality_split():
    split = YellowPagesSource._split_locality
    assert split("Tulsa, OK 74112") == ("Tulsa", "OK", "74112")
    assert split("Broken Arrow, OK") == ("Broken Arrow", "OK", "")
    assert split("") == ("", "", "")
    print("ok  locality split")


# ---------------------------------------------------------------- dashboard
def test_dashboard_routes():
    try:
        from fastapi.testclient import TestClient
    except ImportError:
        print("skip dashboard tests (httpx not installed)")
        return

    with tempfile.TemporaryDirectory() as tmp:
        from prospector.dashboard.app import create_app

        config = _config(Path(tmp))
        store = Store(config.db_path)
        lead = sample_lead()
        store.upsert(lead)

        client = TestClient(create_app(config))

        assert client.get("/health").status_code == 200
        assert client.get("/").status_code == 200
        assert client.get("/settings").status_code == 200

        page = client.get("/leads")
        assert page.status_code == 200
        assert "Mike&#39;s Plumbing" in page.text or "Mike's Plumbing" in page.text

        detail = client.get(f"/leads/{lead.fingerprint}")
        assert detail.status_code == 200
        assert "(918) 555-0142" in detail.text

        assert client.get("/leads/nope-does-not-exist").status_code == 404

        csv_out = client.get("/export.csv")
        assert csv_out.status_code == 200
        assert "Mike's Plumbing" in csv_out.text
        assert "Lead score" in csv_out.text

        update = client.post(
            f"/api/leads/{lead.fingerprint}/update",
            data={"stage": "contacted", "notes": "left a voicemail"},
        )
        assert update.status_code == 200
        assert store.get(lead.fingerprint).stage is PipelineStage.CONTACTED
        print("ok  dashboard routes")


def test_preview_rejects_path_traversal():
    """A crafted slug must not turn the preview route into a file reader."""
    try:
        from fastapi.testclient import TestClient
    except ImportError:
        print("skip traversal test (httpx not installed)")
        return

    with tempfile.TemporaryDirectory() as tmp:
        from prospector.dashboard.app import create_app

        config = _config(Path(tmp))
        secret = Path(tmp) / "secret.txt"
        secret.write_text("do not serve me", encoding="utf-8")

        client = TestClient(create_app(config), follow_redirects=False)
        for attack in (
            "/preview/../secret.txt",
            "/preview/x/../../secret.txt",
            "/preview/..%2f..%2fsecret.txt",
            "/preview/x/....//secret.txt",
        ):
            resp = client.get(attack)
            assert resp.status_code != 200 or "do not serve me" not in resp.text, (
                f"path traversal succeeded via {attack}"
            )
        print("ok  preview route rejects path traversal")


def test_search_requires_inputs():
    try:
        from fastapi.testclient import TestClient
    except ImportError:
        print("skip search-validation test (httpx not installed)")
        return
    with tempfile.TemporaryDirectory() as tmp:
        from prospector.dashboard.app import create_app

        client = TestClient(create_app(_config(Path(tmp))))
        resp = client.post("/api/search", data={"category": "  ", "location": "Tulsa"})
        assert resp.status_code == 400
        print("ok  search rejects empty input")


# ---------------------------------------------------------------- runner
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
            failures.append((test.__name__, f"{type(exc).__name__}: {exc}"))
            print(f"ERROR {test.__name__}: {type(exc).__name__}: {exc}")

    print(f"\n{len(tests) - len(failures)}/{len(tests)} passed")
    for name, reason in failures:
        print(f"  - {name}: {reason}")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
