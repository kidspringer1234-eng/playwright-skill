"""Local web dashboard.

Searches take 30-120 seconds (network-bound: several directories, then a
website probe per business). A synchronous POST would sit there looking
broken and time out behind any proxy, so a search runs as a background job
and the page polls for live progress.
"""

from __future__ import annotations

import csv
import io
import logging
import threading
import traceback
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, Form, HTTPException, Query, Request
from fastapi.responses import (
    FileResponse,
    HTMLResponse,
    JSONResponse,
    RedirectResponse,
    StreamingResponse,
)
from fastapi.templating import Jinja2Templates

from ..config import CONFIG, Config
from ..models import Lead, PipelineStage, WebStatus
from ..pipeline import Pipeline
from ..sitegen import build_site
from ..sitegen.themes import pick_theme
from ..sources import available_sources
from ..storage import Store

log = logging.getLogger(__name__)

TEMPLATE_DIR = Path(__file__).parent / "templates"


# ---------------------------------------------------------------------------
# Background job tracking
# ---------------------------------------------------------------------------
@dataclass
class Job:
    id: str
    kind: str
    label: str
    status: str = "running"          # running | done | error
    messages: list[str] = field(default_factory=list)
    error: str = ""
    result: dict = field(default_factory=dict)
    started_at: datetime = field(default_factory=datetime.now)

    def log(self, message: str) -> None:
        stamp = datetime.now().strftime("%H:%M:%S")
        self.messages.append(f"{stamp}  {message}")
        # Bounded: a long search must not grow this without limit.
        if len(self.messages) > 300:
            del self.messages[:100]

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "kind": self.kind,
            "label": self.label,
            "status": self.status,
            "messages": self.messages[-40:],
            "error": self.error,
            "result": self.result,
            "elapsed": int((datetime.now() - self.started_at).total_seconds()),
        }


JOBS: dict[str, Job] = {}
_JOBS_LOCK = threading.Lock()


def _register(kind: str, label: str) -> Job:
    job = Job(id=uuid.uuid4().hex[:12], kind=kind, label=label)
    with _JOBS_LOCK:
        JOBS[job.id] = job
        if len(JOBS) > 40:  # drop the oldest finished jobs
            for old_id, old in sorted(JOBS.items(), key=lambda kv: kv[1].started_at)[:10]:
                if old.status != "running":
                    JOBS.pop(old_id, None)
    return job


# ---------------------------------------------------------------------------
def create_app(config: Config | None = None) -> FastAPI:
    cfg = config or CONFIG
    store = Store(cfg.db_path)
    pipeline = Pipeline(cfg, store)

    app = FastAPI(title="Prospector", docs_url=None, redoc_url=None)
    templates = Jinja2Templates(directory=str(TEMPLATE_DIR))
    templates.env.globals.update(
        {
            "WebStatus": WebStatus,
            "PipelineStage": PipelineStage,
            "price": cfg.price,
        }
    )

    def render(name: str, request: Request, **context) -> HTMLResponse:
        return templates.TemplateResponse(
            request=request, name=name, context={"stats": store.stats(), **context}
        )

    # -- pages ----------------------------------------------------------
    @app.get("/", response_class=HTMLResponse)
    def home(request: Request):
        return render(
            "search.html",
            request,
            sources=available_sources(cfg),
            recent=store.recent_searches(8),
            llm=cfg.llm_provider,
        )

    @app.get("/leads", response_class=HTMLResponse)
    def leads_page(
        request: Request,
        stage: str = Query(""),
        status: str = Query(""),
        city: str = Query(""),
        q: str = Query(""),
        all_leads: bool = Query(False),
    ):
        leads = store.list_leads(
            prospects_only=not all_leads,
            stage=stage or None,
            status=status or None,
            city=city or None,
            search=q or None,
        )
        return render(
            "leads.html",
            request,
            leads=leads,
            filters={
                "stage": stage, "status": status, "city": city,
                "q": q, "all_leads": all_leads,
            },
        )

    @app.get("/leads/{fingerprint}", response_class=HTMLResponse)
    def lead_detail(request: Request, fingerprint: str):
        lead = store.get(fingerprint)
        if lead is None:
            raise HTTPException(404, "Lead not found")

        pitch = ""
        handover = ""
        if lead.site_path:
            site_dir = Path(lead.site_path)
            pitch_file = site_dir / "PITCH.md"
            handover_file = site_dir / "HANDOVER.md"
            if pitch_file.is_file():
                pitch = pitch_file.read_text(encoding="utf-8")
            if handover_file.is_file():
                handover = handover_file.read_text(encoding="utf-8")

        return render(
            "lead_detail.html",
            request,
            lead=lead,
            theme=pick_theme(lead.categories, lead.name),
            pitch=pitch,
            handover=handover,
            site_ready=bool(lead.site_path and Path(lead.site_path).is_dir()),
            email_is_guess=bool(lead.raw.get("email_is_guess")),
        )

    @app.get("/settings", response_class=HTMLResponse)
    def settings_page(request: Request):
        return render(
            "settings.html",
            request,
            sources=available_sources(cfg),
            cfg=cfg,
            llm=cfg.llm_provider,
        )

    # -- search job -----------------------------------------------------
    @app.post("/api/search")
    def start_search(
        category: str = Form(...),
        location: str = Form(...),
        sources: list[str] = Form(default=[]),
        limit: int = Form(default=60),
        verify: bool = Form(default=True),
    ):
        if not category.strip() or not location.strip():
            raise HTTPException(400, "Category and location are both required")

        job = _register("search", f"{category} in {location}")

        def run() -> None:
            try:
                result = pipeline.search(
                    category.strip(),
                    location.strip(),
                    sources=sources or None,
                    limit=limit,
                    verify=verify,
                    progress=job.log,
                )
                job.result = {
                    "found": len(result.leads),
                    "prospects": len(result.prospects),
                    "new": result.new_count,
                    "updated": result.updated_count,
                    "errors": result.errors,
                    "source_reports": result.source_reports,
                }
                job.status = "done"
            except Exception as exc:  # noqa: BLE001
                log.exception("search job failed")
                job.error = f"{type(exc).__name__}: {exc}"
                job.result = {"traceback": traceback.format_exc()[-1500:]}
                job.status = "error"

        threading.Thread(target=run, daemon=True).start()
        return {"job_id": job.id}

    @app.get("/api/jobs/{job_id}")
    def job_status(job_id: str):
        job = JOBS.get(job_id)
        if job is None:
            raise HTTPException(404, "Job not found or expired")
        return job.to_dict()

    # -- site building --------------------------------------------------
    @app.post("/api/leads/{fingerprint}/build")
    def build_one(fingerprint: str, use_llm: bool = Query(True)):
        lead = store.get(fingerprint)
        if lead is None:
            raise HTTPException(404, "Lead not found")

        job = _register("build", f"Site for {lead.name}")

        def run() -> None:
            try:
                job.log(f"Generating site for {lead.name}")
                path = build_site(lead, cfg, use_llm=use_llm and cfg.has_llm)
                store.update_fields(
                    fingerprint,
                    site_path=str(path),
                    site_url=f"/preview/{lead.slug}/index.html",
                    stage=(
                        PipelineStage.SITE_BUILT.value
                        if lead.stage is PipelineStage.NEW
                        else lead.stage.value
                    ),
                )
                job.log(f"Wrote 5 pages to {path}")
                job.result = {
                    "path": str(path),
                    "preview": f"/preview/{lead.slug}/index.html",
                    "slug": lead.slug,
                }
                job.status = "done"
            except Exception as exc:  # noqa: BLE001
                log.exception("site build failed")
                job.error = f"{type(exc).__name__}: {exc}"
                job.result = {"traceback": traceback.format_exc()[-1500:]}
                job.status = "error"

        threading.Thread(target=run, daemon=True).start()
        return {"job_id": job.id}

    @app.post("/api/build-batch")
    def build_batch(
        stage: str = Form(default=""),
        status: str = Form(default=""),
        city: str = Form(default=""),
        limit: int = Form(default=10),
        use_llm: bool = Form(default=True),
    ):
        leads = store.list_leads(
            stage=stage or None, status=status or None, city=city or None, limit=limit
        )
        if not leads:
            raise HTTPException(400, "No leads match those filters")

        job = _register("batch", f"Building {len(leads)} sites")

        def run() -> None:
            built, failed = 0, 0
            for index, lead in enumerate(leads, 1):
                try:
                    job.log(f"[{index}/{len(leads)}] {lead.name}")
                    path = build_site(lead, cfg, use_llm=use_llm and cfg.has_llm)
                    store.update_fields(
                        lead.fingerprint,
                        site_path=str(path),
                        site_url=f"/preview/{lead.slug}/index.html",
                        stage=(
                            PipelineStage.SITE_BUILT.value
                            if lead.stage is PipelineStage.NEW
                            else lead.stage.value
                        ),
                    )
                    built += 1
                except Exception as exc:  # noqa: BLE001 - one bad lead must not stop the batch
                    failed += 1
                    job.log(f"    failed: {exc}")
            job.result = {"built": built, "failed": failed}
            job.status = "done"
            job.log(f"Finished: {built} built, {failed} failed")

        threading.Thread(target=run, daemon=True).start()
        return {"job_id": job.id}

    # -- lead mutations -------------------------------------------------
    @app.post("/api/leads/{fingerprint}/update")
    def update_lead(
        fingerprint: str,
        stage: str = Form(default=""),
        notes: str = Form(default=""),
        email: str = Form(default=""),
        owner_name: str = Form(default=""),
    ):
        if store.get(fingerprint) is None:
            raise HTTPException(404, "Lead not found")
        fields: dict[str, object] = {}
        if stage:
            fields["stage"] = stage
        # Empty string is a legitimate "clear this note", so these are sent
        # explicitly by the form rather than treated as absent.
        fields["notes"] = notes
        if email:
            fields["email"] = email
        if owner_name:
            fields["owner_name"] = owner_name
        store.update_fields(fingerprint, **fields)
        return {"ok": True}

    @app.post("/api/leads/{fingerprint}/delete")
    def delete_lead(fingerprint: str):
        store.delete(fingerprint)
        return {"ok": True}

    # -- preview served straight off disk -------------------------------
    @app.get("/preview/{slug}/{filename:path}")
    def preview(slug: str, filename: str):
        """Serve a generated site.

        Both path segments are resolved and confirmed to sit inside the output
        directory before anything is read - without that check, a crafted slug
        of '../..' would turn this into an arbitrary file reader on the host.
        """
        root = cfg.out_dir.resolve()
        try:
            target = (root / slug / filename).resolve()
        except (OSError, ValueError):
            raise HTTPException(400, "Bad path") from None
        if not target.is_relative_to(root) or not target.is_file():
            raise HTTPException(404, "Not found")
        return FileResponse(target)

    # -- export ---------------------------------------------------------
    @app.get("/export.csv")
    def export_csv(all_leads: bool = Query(False), stage: str = Query("")):
        leads = store.list_leads(
            prospects_only=not all_leads, stage=stage or None, limit=5000
        )
        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow(
            [
                "Business", "Owner", "Phone", "Email", "Email is guess",
                "Address", "City", "State", "Zip", "Category",
                "Web status", "Why", "Rating", "Reviews", "Lead score",
                "Stage", "Site built", "Source", "Notes",
            ]
        )
        for lead in leads:
            writer.writerow(
                [
                    lead.name, lead.owner_name, lead.phone, lead.email,
                    "yes" if lead.raw.get("email_is_guess") else "",
                    lead.street, lead.city, lead.state, lead.postal_code,
                    lead.primary_category, lead.web_status.label, lead.web_note,
                    lead.rating or "", lead.review_count or "", lead.heat,
                    lead.stage.value, "yes" if lead.site_path else "",
                    lead.source, lead.notes,
                ]
            )
        buffer.seek(0)
        stamp = datetime.now().strftime("%Y-%m-%d")
        return StreamingResponse(
            iter([buffer.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="leads-{stamp}.csv"'},
        )

    @app.get("/health")
    def health():
        return JSONResponse(
            {
                "ok": True,
                "leads": store.stats()["total"],
                "llm": cfg.llm_provider,
                "out_dir": str(cfg.out_dir),
            }
        )

    return app


app = create_app()
