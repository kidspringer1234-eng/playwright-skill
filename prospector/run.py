#!/usr/bin/env python3
"""Prospector entry point.

    python run.py                              # start the dashboard
    python run.py --port 9000                  # on a different port
    python run.py find "plumbers" "Tulsa, OK"  # search from the terminal
    python run.py build <fingerprint|all>      # build sites without the UI
    python run.py doctor                       # check what is configured
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from prospector.config import CONFIG  # noqa: E402
from prospector.pipeline import Pipeline  # noqa: E402
from prospector.sitegen import build_site  # noqa: E402
from prospector.sources import available_sources  # noqa: E402
from prospector.storage import Store  # noqa: E402


def _setup_logging(verbose: bool) -> None:
    logging.basicConfig(
        level=logging.DEBUG if verbose else logging.INFO,
        format="%(asctime)s  %(levelname)-7s %(message)s",
        datefmt="%H:%M:%S",
    )
    # These are noisy at INFO and drown out our own progress lines.
    for noisy in ("urllib3", "httpx", "httpcore"):
        logging.getLogger(noisy).setLevel(logging.WARNING)


def cmd_serve(args: argparse.Namespace) -> int:
    try:
        import uvicorn
    except ImportError:
        print("The dashboard needs uvicorn:  pip install -r requirements.txt", file=sys.stderr)
        return 1

    print(f"\n  Prospector dashboard  ->  http://{args.host}:{args.port}\n")
    print(f"  leads db   {CONFIG.db_path}")
    print(f"  sites out  {CONFIG.out_dir}")
    print(f"  copy mode  {CONFIG.llm_provider}\n")
    uvicorn.run(
        "prospector.dashboard.app:app",
        host=args.host,
        port=args.port,
        reload=args.reload,
        log_level="warning",
    )
    return 0


def cmd_find(args: argparse.Namespace) -> int:
    store = Store(CONFIG.db_path)
    pipeline = Pipeline(CONFIG, store)
    result = pipeline.search(
        args.category,
        args.location,
        sources=args.sources.split(",") if args.sources else None,
        limit=args.limit,
        verify=not args.no_verify,
        progress=lambda message: print(f"  {message}"),
    )

    print(f"\n{result.summary}\n")
    if result.errors:
        print("Source problems:")
        for error in result.errors:
            print(f"  ! {error}")
        print()

    prospects = result.prospects
    if not prospects:
        print("No prospects found. Try a nearby town or a different category.")
        return 0

    width = max((len(lead.name) for lead in prospects[:25]), default=20)
    print(f"{'SCORE':<6} {'BUSINESS':<{width}}  {'PHONE':<16} WHY")
    print("-" * (6 + width + 20 + 28))
    for lead in prospects[:25]:
        print(
            f"{lead.heat:<6} {lead.name:<{width}}  "
            f"{(lead.phone or '-'):<16} {lead.web_status.label}"
        )

    if args.build:
        print(f"\nBuilding sites for the top {args.build}...")
        for lead in prospects[: args.build]:
            path = build_site(lead, CONFIG, use_llm=not args.no_llm)
            store.update_fields(
                lead.fingerprint,
                site_path=str(path),
                site_url=f"/preview/{lead.slug}/index.html",
                stage="site_built",
            )
            print(f"  {lead.name} -> {path}")

    print(f"\nOpen the dashboard to work these leads:  python run.py")
    return 0


def cmd_build(args: argparse.Namespace) -> int:
    store = Store(CONFIG.db_path)

    if args.target == "all":
        leads = store.list_leads(limit=args.limit)
    else:
        lead = store.get(args.target)
        if lead is None:
            print(f"No lead with fingerprint '{args.target}'", file=sys.stderr)
            return 1
        leads = [lead]

    if not leads:
        print("No leads to build. Run a search first.")
        return 0

    built = failed = 0
    for lead in leads:
        try:
            path = build_site(lead, CONFIG, use_llm=not args.no_llm)
            store.update_fields(
                lead.fingerprint,
                site_path=str(path),
                site_url=f"/preview/{lead.slug}/index.html",
                stage="site_built",
            )
            print(f"  ok    {lead.name} -> {path}")
            built += 1
        except Exception as exc:  # noqa: BLE001 - report and continue
            print(f"  FAIL  {lead.name}: {exc}", file=sys.stderr)
            failed += 1

    print(f"\n{built} built, {failed} failed")
    return 1 if failed and not built else 0


def cmd_doctor(_: argparse.Namespace) -> int:
    print("\nProspector configuration\n" + "=" * 46)

    print("\nLead sources:")
    for source in available_sources(CONFIG):
        mark = "ok " if source["ready"] else "-- "
        print(f"  {mark} {source['label']:<16} {source['reason']}")

    print(f"\nWebsite copy:  {CONFIG.llm_provider}")
    if CONFIG.llm_provider == "none":
        print("     (template copy - free and offline. Set ANTHROPIC_API_KEY or")
        print("      OPENAI_BASE_URL for LLM-written copy.)")

    print("\nYour details (used in pitch scripts):")
    for label, value, env in [
        ("Business name", CONFIG.agency_name, "PROSPECTOR_AGENCY_NAME"),
        ("Phone", CONFIG.agency_phone, "PROSPECTOR_AGENCY_PHONE"),
        ("Email", CONFIG.agency_email, "PROSPECTOR_AGENCY_EMAIL"),
    ]:
        print(f"  {label:<15} {value or f'not set  ({env})'}")
    print(f"  {'Price':<15} ${CONFIG.price}")

    print("\nPaths:")
    print(f"  database   {CONFIG.db_path}")
    print(f"  sites      {CONFIG.out_dir}")

    print("\nScraping:")
    print(f"  delay      {CONFIG.scrape_delay_min}-{CONFIG.scrape_delay_max}s between requests")
    print(f"  verify     {'on' if CONFIG.verify_websites else 'OFF'}")

    store = Store(CONFIG.db_path)
    stats = store.stats()
    print(f"\nDatabase:  {stats['total']} leads, {stats['prospects']} prospects")
    if stats["by_status"]:
        for status, count in sorted(stats["by_status"].items(), key=lambda kv: -kv[1]):
            print(f"  {status:<14} {count}")
    print()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        prog="prospector", description="Find local businesses without websites."
    )
    parser.add_argument("-v", "--verbose", action="store_true")
    sub = parser.add_subparsers(dest="command")

    serve = sub.add_parser("serve", help="run the dashboard (default)")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8420)
    serve.add_argument("--reload", action="store_true")
    serve.set_defaults(func=cmd_serve)

    find = sub.add_parser("find", help="search from the terminal")
    find.add_argument("category")
    find.add_argument("location")
    find.add_argument("--sources", default="", help="comma-separated; default is all ready")
    find.add_argument("--limit", type=int, default=60)
    find.add_argument("--no-verify", action="store_true", help="skip the website check (faster, less accurate)")
    find.add_argument("--build", type=int, default=0, metavar="N", help="also build sites for the top N")
    find.add_argument("--no-llm", action="store_true", help="force template copy")
    find.set_defaults(func=cmd_find)

    build = sub.add_parser("build", help="build sites for stored leads")
    build.add_argument("target", help="a lead fingerprint, or 'all'")
    build.add_argument("--limit", type=int, default=25)
    build.add_argument("--no-llm", action="store_true")
    build.set_defaults(func=cmd_build)

    doctor = sub.add_parser("doctor", help="show what is configured")
    doctor.set_defaults(func=cmd_doctor)

    args = parser.parse_args()
    _setup_logging(args.verbose)

    if not args.command:
        args = parser.parse_args(["serve"])
        args.verbose = False
        _setup_logging(False)

    try:
        return args.func(args)
    except KeyboardInterrupt:
        print("\nStopped.")
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
