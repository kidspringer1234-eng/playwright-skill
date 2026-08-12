"""Prospector - find local businesses without websites, build them one, sell it.

    from prospector import Config, Store, Pipeline, build_site

    config = Config()
    store = Store(config.db_path)
    result = Pipeline(config, store).search("plumbers", "Tulsa, OK")
    for lead in result.prospects[:5]:
        build_site(lead, config)
"""

from .config import CONFIG, Config
from .models import Lead, PipelineStage, WebStatus
from .pipeline import Pipeline, SearchResult
from .sitegen import build_site
from .storage import Store

__version__ = "1.0.0"

__all__ = [
    "Config",
    "CONFIG",
    "Lead",
    "WebStatus",
    "PipelineStage",
    "Pipeline",
    "SearchResult",
    "Store",
    "build_site",
    "__version__",
]
