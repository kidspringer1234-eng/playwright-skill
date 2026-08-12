"""Website verification - the accuracy core of the whole tool.

Two jobs, and the second is the one that separates a useful lead list from a
list that wastes your afternoon:

1. **Probe a listed URL.** A directory saying "website: example.com" does not
   mean a working website exists. It may 404, may be a parked domain with a
   registrar's for-sale page, or may redirect to a Facebook page. Each of those
   is a *better* lead than a business with no listing at all, and each looks
   identical until you actually fetch the URL.

2. **Look for a site a business has but never listed.** A directory that omits
   the website field is not proof of absence - especially on OpenStreetMap,
   where the tag is often just never filled in. Pitching someone who already
   has a website is the fastest way to look foolish, so before declaring NONE
   we guess likely domains and probe them.

   The guessing needs a guard: `mikesplumbing.com` might belong to a different
   Mike entirely. So a hit only counts when the page *proves* it belongs to
   this business, by containing its phone number or a distinctive part of its
   name. Without that check this would manufacture false "has a website"
   verdicts and silently delete your best leads.
"""

from __future__ import annotations

import concurrent.futures
import logging
import re
from dataclasses import dataclass
from urllib.parse import urlparse

import requests

from .config import Config
from .models import Lead, WebStatus, classify_url, SOCIAL_HOSTS, DIRECTORY_HOSTS

log = logging.getLogger(__name__)

# Phrases that mean "this domain is registered but there is no business here".
PARKED_MARKERS = (
    "domain is for sale", "buy this domain", "domain for sale",
    "this domain may be for sale", "parked domain", "parkingcrew",
    "sedoparking", "godaddy.com/forsale", "hugedomains",
    "future home of something quite cool", "default web site page",
    "welcome to nginx", "apache2 ubuntu default page", "it works!",
    "under construction", "coming soon", "site not published",
    "this site can't be reached", "account suspended", "bandwidth limit exceeded",
)

# Suffixes tried when guessing a domain for a business that listed none.
GUESS_TLDS = (".com", ".net")

_STOPWORDS = {
    "the", "and", "of", "for", "llc", "inc", "co", "company", "corp", "ltd",
    "services", "service", "group", "solutions", "&",
}


@dataclass
class WebVerdict:
    status: WebStatus
    url: str = ""
    note: str = ""


class WebsiteChecker:
    def __init__(self, config: Config):
        self.config = config
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": config.user_agent})
        self.session.max_redirects = 5

    # ------------------------------------------------------------------
    def verify_lead(self, lead: Lead, *, guess_domains: bool = True) -> WebVerdict:
        """Full verification for one lead."""
        if lead.listed_url:
            verdict = self.probe(lead.listed_url, lead)
            if verdict.status is not WebStatus.NONE:
                return verdict

        # Nothing listed (or the listing was junk) - check they truly have none.
        if guess_domains:
            found = self.guess_website(lead)
            if found:
                return WebVerdict(
                    WebStatus.LIVE, found,
                    "found an unlisted site by domain guess (name/phone matched on page)",
                )
        return WebVerdict(WebStatus.NONE, "", "no website found in listing or by domain guess")

    # ------------------------------------------------------------------
    def probe(self, url: str, lead: Lead | None = None) -> WebVerdict:
        """Fetch a URL and decide what it actually is."""
        cheap = classify_url(url)
        if cheap in (WebStatus.SOCIAL_ONLY, WebStatus.DIRECTORY, WebStatus.NONE):
            return WebVerdict(cheap, url, f"listing points at a {cheap.label.lower()}")

        target = url if url.startswith(("http://", "https://")) else f"https://{url}"
        try:
            resp = self.session.get(
                target,
                timeout=self.config.verify_timeout,
                allow_redirects=True,
                headers={"Accept": "text/html,*/*;q=0.8"},
            )
        except requests.exceptions.SSLError:
            # An expired certificate is a live-but-broken site: a strong pitch
            # ("your site shows a security warning"), so retry without verify.
            try:
                resp = self.session.get(
                    target, timeout=self.config.verify_timeout,
                    allow_redirects=True, verify=False,
                )
                return WebVerdict(
                    WebStatus.DEAD, target,
                    "site loads but its SSL certificate is invalid - browsers show a warning",
                )
            except requests.RequestException:
                return WebVerdict(WebStatus.DEAD, target, "SSL failure and no fallback response")
        except requests.exceptions.TooManyRedirects:
            return WebVerdict(WebStatus.DEAD, target, "redirect loop")
        except requests.RequestException as exc:
            reason = type(exc).__name__.replace("Error", "").lower() or "unreachable"
            return WebVerdict(WebStatus.DEAD, target, f"does not load ({reason})")

        final = resp.url
        final_host = urlparse(final).netloc.lower().removeprefix("www.")

        # A redirect off to Facebook means the domain is effectively a signpost.
        if any(final_host == h or final_host.endswith("." + h) for h in SOCIAL_HOSTS):
            return WebVerdict(WebStatus.SOCIAL_ONLY, final, "domain redirects to a social page")
        if any(final_host == h or final_host.endswith("." + h) for h in DIRECTORY_HOSTS):
            return WebVerdict(WebStatus.DIRECTORY, final, "domain redirects to a directory listing")

        if resp.status_code >= 400:
            return WebVerdict(WebStatus.DEAD, final, f"returns HTTP {resp.status_code}")

        body = resp.text[:60000].lower()
        for marker in PARKED_MARKERS:
            if marker in body:
                return WebVerdict(WebStatus.PARKED, final, f"parked or placeholder page ('{marker}')")

        # A page with almost no text is a placeholder even without a known marker.
        text_only = re.sub(r"<[^>]+>", " ", body)
        if len(re.sub(r"\s+", " ", text_only).strip()) < 200:
            return WebVerdict(WebStatus.PARKED, final, "page is effectively empty")

        return WebVerdict(WebStatus.LIVE, final, "working website")

    # ------------------------------------------------------------------
    def guess_website(self, lead: Lead) -> str:
        """Try likely domains; return one only if the page proves ownership."""
        candidates = self._domain_candidates(lead)
        if not candidates:
            return ""

        for domain in candidates[:6]:
            try:
                resp = self.session.get(
                    f"https://{domain}",
                    timeout=min(self.config.verify_timeout, 6.0),
                    allow_redirects=True,
                )
            except requests.RequestException:
                continue
            if resp.status_code >= 400:
                continue

            body = resp.text[:60000].lower()
            if any(marker in body for marker in PARKED_MARKERS):
                continue
            if self._page_belongs_to(body, lead):
                return resp.url
        return ""

    def _page_belongs_to(self, body: str, lead: Lead) -> bool:
        """Ownership proof: the phone number, or name + city, on the page."""
        digits = lead.phone_digits[-10:] if lead.phone_digits else ""
        if digits:
            # Match the number in any common formatting.
            loose = re.sub(r"\D", "", re.sub(r"<[^>]+>", "", body))
            if digits in loose:
                return True

        tokens = self._name_tokens(lead.name)
        if tokens and all(t in body for t in tokens[:2]):
            if lead.city and lead.city.lower() in body:
                return True
        return False

    @staticmethod
    def _name_tokens(name: str) -> list[str]:
        words = re.findall(r"[a-z0-9]+", name.lower())
        return [w for w in words if w not in _STOPWORDS and len(w) > 2]

    def _domain_candidates(self, lead: Lead) -> list[str]:
        tokens = self._name_tokens(lead.name)
        if not tokens:
            return []
        joined = "".join(tokens)
        first_two = "".join(tokens[:2])
        city = re.sub(r"[^a-z0-9]", "", lead.city.lower()) if lead.city else ""

        stems = [joined]
        if first_two != joined:
            stems.append(first_two)
        if city and len(joined) < 22:
            stems.append(joined + city)

        out: list[str] = []
        for stem in stems:
            if not (3 < len(stem) < 30):
                continue
            for tld in GUESS_TLDS:
                candidate = stem + tld
                if candidate not in out:
                    out.append(candidate)
        return out

    # ------------------------------------------------------------------
    def verify_batch(
        self, leads: list[Lead], *, workers: int = 8, progress=None
    ) -> list[Lead]:
        """Verify many leads in parallel and write the verdict onto each.

        Network-bound, so threads are the right tool. Bounded at 8 to stay
        polite; every probe hits a different small business's server.
        """
        if not self.config.verify_websites:
            for lead in leads:
                if lead.web_status is WebStatus.UNKNOWN:
                    lead.web_status = classify_url(lead.listed_url)
                    lead.web_note = "verification disabled (PROSPECTOR_VERIFY_SITES=0)"
            return leads

        done = 0
        total = len(leads)
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            futures = {pool.submit(self.verify_lead, lead): lead for lead in leads}
            for future in concurrent.futures.as_completed(futures):
                lead = futures[future]
                try:
                    verdict = future.result()
                except Exception as exc:  # one bad probe must not sink the batch
                    log.warning("verify failed for %s: %s", lead.name, exc)
                    verdict = WebVerdict(WebStatus.UNKNOWN, lead.listed_url, f"probe error: {exc}")

                lead.web_status = verdict.status
                lead.web_note = verdict.note
                if verdict.url:
                    lead.listed_url = verdict.url
                if verdict.status is WebStatus.SOCIAL_ONLY and verdict.url:
                    if verdict.url not in lead.social_links:
                        lead.social_links.append(verdict.url)

                done += 1
                if progress and done % 5 == 0:
                    progress(f"Verified {done}/{total} websites")
        return leads
