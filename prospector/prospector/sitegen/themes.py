"""Per-industry visual themes.

A plumber's website and a day spa's website should not look the same. A
generic template that ignores the trade reads as generic, and "this is a
template" is the objection that kills a $500 sale.

Each theme sets a palette, a type pairing, a hero treatment and a CSS gradient
used as the hero backdrop. No external images are required - every generated
site is fully self-contained, which also means it never breaks because a stock
photo URL rotted.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class Theme:
    key: str
    label: str
    ink: str            # primary text
    ink_soft: str       # secondary text
    surface: str        # page background
    surface_alt: str    # alternating section background
    brand: str          # primary brand colour
    brand_dark: str     # hover / depth
    accent: str         # CTA / highlight
    on_brand: str = "#ffffff"
    heading_font: str = "'Georgia', 'Times New Roman', serif"
    body_font: str = (
        "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, "
        "'Helvetica Neue', Arial, sans-serif"
    )
    hero_gradient: str = ""
    radius: str = "10px"
    hero_pattern: str = "grid"   # grid | dots | waves | none
    tone: str = "professional"   # drives copy voice
    icons: list[str] = field(default_factory=lambda: ["★", "✓", "●"])

    def as_css_vars(self) -> str:
        return "\n".join(
            f"      --{name}: {value};"
            for name, value in [
                ("ink", self.ink),
                ("ink-soft", self.ink_soft),
                ("surface", self.surface),
                ("surface-alt", self.surface_alt),
                ("brand", self.brand),
                ("brand-dark", self.brand_dark),
                ("accent", self.accent),
                ("on-brand", self.on_brand),
                ("radius", self.radius),
                ("font-heading", self.heading_font),
                ("font-body", self.body_font),
            ]
        )


SANS = (
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, "
    "'Helvetica Neue', Arial, sans-serif"
)

THEMES: dict[str, Theme] = {
    "home_services": Theme(
        key="home_services",
        label="Home Services",
        ink="#0f1e2e", ink_soft="#4a5a6b",
        surface="#ffffff", surface_alt="#f2f6fa",
        brand="#0b4f9e", brand_dark="#083a75", accent="#f47b20",
        heading_font=f"'Arial Black', 'Helvetica Neue', {SANS}",
        hero_gradient="linear-gradient(135deg, #0b4f9e 0%, #0a3a75 55%, #072d5c 100%)",
        hero_pattern="grid", tone="urgent_trust",
        icons=["🔧", "⚡", "🏠"],
    ),
    "beauty": Theme(
        key="beauty",
        label="Beauty & Wellness",
        ink="#2b2028", ink_soft="#6d5f68",
        surface="#fffdfb", surface_alt="#f8f1ee",
        brand="#a8756c", brand_dark="#87584f", accent="#c9a227",
        heading_font="'Didot', 'Bodoni MT', Georgia, serif",
        hero_gradient="linear-gradient(135deg, #c9a89f 0%, #a8756c 60%, #7d534b 100%)",
        hero_pattern="none", tone="warm_luxury", radius="2px",
        icons=["✦", "❋", "✧"],
    ),
    "food": Theme(
        key="food",
        label="Food & Drink",
        ink="#241611", ink_soft="#6b544a",
        surface="#fffaf4", surface_alt="#f7ebdd",
        brand="#b3341f", brand_dark="#8a2517", accent="#e8a33d",
        heading_font="'Georgia', 'Palatino Linotype', serif",
        hero_gradient="linear-gradient(135deg, #b3341f 0%, #8a2517 55%, #5c1a10 100%)",
        hero_pattern="none", tone="warm_inviting", radius="6px",
        icons=["🍽", "☕", "🥖"],
    ),
    "auto": Theme(
        key="auto",
        label="Automotive",
        ink="#12161a", ink_soft="#5a646e",
        surface="#ffffff", surface_alt="#eef1f4",
        brand="#1b2a38", brand_dark="#0d1720", accent="#e63946",
        heading_font=f"'Arial Black', Impact, {SANS}",
        hero_gradient="linear-gradient(135deg, #23323f 0%, #16222c 55%, #0b1319 100%)",
        hero_pattern="grid", tone="rugged_direct", radius="4px",
        icons=["🔧", "🚗", "⚙"],
    ),
    "professional": Theme(
        key="professional",
        label="Professional Services",
        ink="#111a26", ink_soft="#54606f",
        surface="#ffffff", surface_alt="#f4f6f9",
        brand="#12385e", brand_dark="#0b2540", accent="#b08d3f",
        heading_font="'Georgia', 'Times New Roman', serif",
        hero_gradient="linear-gradient(135deg, #12385e 0%, #0d2a45 40%, #081c30 100%)",
        hero_pattern="none", tone="authoritative", radius="3px",
        icons=["⚖", "📋", "🤝"],
    ),
    "health": Theme(
        key="health",
        label="Health & Medical",
        ink="#122a2e", ink_soft="#4d6a6e",
        surface="#ffffff", surface_alt="#eef7f7",
        brand="#0f7c85", brand_dark="#0a5b62", accent="#5cb85c",
        heading_font=f"'Segoe UI', 'Helvetica Neue', {SANS}",
        hero_gradient="linear-gradient(135deg, #0f7c85 0%, #0a5b62 60%, #073f45 100%)",
        hero_pattern="dots", tone="reassuring", radius="12px",
        icons=["＋", "♡", "✚"],
    ),
    "fitness": Theme(
        key="fitness",
        label="Fitness",
        ink="#0d0f12", ink_soft="#767c85",
        surface="#ffffff", surface_alt="#f0f2f5",
        brand="#16181d", brand_dark="#000000", accent="#c8f31d",
        heading_font=f"'Arial Black', Impact, {SANS}",
        hero_gradient="linear-gradient(135deg, #1c1f26 0%, #0d0f12 100%)",
        hero_pattern="grid", tone="energetic", radius="2px",
        icons=["💪", "🔥", "⚡"],
    ),
    "retail": Theme(
        key="retail",
        label="Retail & Shops",
        ink="#1a1a1f", ink_soft="#5f606b",
        surface="#ffffff", surface_alt="#f5f4f7",
        brand="#41348c", brand_dark="#2d2465", accent="#e8557f",
        heading_font=f"'Segoe UI Semibold', 'Helvetica Neue', {SANS}",
        hero_gradient="linear-gradient(135deg, #41348c 0%, #2d2465 60%, #1d1745 100%)",
        hero_pattern="dots", tone="friendly", radius="14px",
        icons=["🛍", "✦", "◆"],
    ),
    "pets": Theme(
        key="pets",
        label="Pet Services",
        ink="#20211a", ink_soft="#63665a",
        surface="#fffef8", surface_alt="#f2f4e6",
        brand="#5f7a3d", brand_dark="#455a2c", accent="#e39a2b",
        heading_font="'Georgia', serif",
        hero_gradient="linear-gradient(135deg, #6f8c4a 0%, #4d6630 60%, #35471f 100%)",
        hero_pattern="dots", tone="friendly", radius="16px",
        icons=["🐾", "🦴", "♥"],
    ),
    "default": Theme(
        key="default",
        label="General Business",
        ink="#15181d", ink_soft="#565e69",
        surface="#ffffff", surface_alt="#f4f5f7",
        brand="#20456b", brand_dark="#15304a", accent="#e07b39",
        heading_font=f"'Segoe UI Semibold', Georgia, {SANS}",
        hero_gradient="linear-gradient(135deg, #20456b 0%, #15304a 60%, #0e2136 100%)",
        hero_pattern="grid", tone="professional",
        icons=["✓", "★", "●"],
    ),
}

# Keyword -> theme. Checked against the category list and the business name.
_KEYWORD_MAP: list[tuple[tuple[str, ...], str]] = [
    (
        ("plumb", "electric", "hvac", "heating", "cooling", "air condition", "roof",
         "contractor", "construction", "remodel", "handyman", "landscap", "lawn",
         "pest", "clean", "carpet", "window", "garage door", "fence", "concrete",
         "paint", "floor", "septic", "pool", "gutter", "chimney", "locksmith",
         "moving", "junk", "tree", "solar", "insulation", "drywall", "siding"),
        "home_services",
    ),
    (
        ("salon", "barber", "hair", "nail", "spa", "beauty", "lash", "brow",
         "massage", "esthet", "makeup", "tan", "wax", "skincare", "tattoo"),
        "beauty",
    ),
    (
        ("restaurant", "cafe", "coffee", "bakery", "pizza", "diner", "bar", "pub",
         "grill", "bbq", "barbecue", "catering", "deli", "taco", "sushi", "food",
         "brewery", "juice", "ice cream", "donut", "sandwich", "kitchen"),
        "food",
    ),
    (
        ("auto", "car ", "mechanic", "tire", "collision", "body shop", "transmission",
         "muffler", "detail", "towing", "windshield", "motorcycle", "truck"),
        "auto",
    ),
    (
        ("law", "attorney", "legal", "account", "cpa", "tax", "insurance", "realty",
         "real estate", "consult", "financial", "bookkeep", "notary", "agency",
         "architect", "engineer", "title", "mortgage"),
        "professional",
    ),
    (
        ("dental", "dentist", "doctor", "medical", "clinic", "chiro", "physical therapy",
         "optom", "eye care", "pharmacy", "health", "wellness", "podiatr", "derma",
         "orthodon", "counsel", "therapy", "urgent care", "home care"),
        "health",
    ),
    (
        ("gym", "fitness", "crossfit", "yoga", "pilates", "martial", "boxing",
         "training", "dance studio", "athletic"),
        "fitness",
    ),
    (
        ("vet", "veterinar", "pet", "groom", "kennel", "boarding", "animal"),
        "pets",
    ),
    (
        ("shop", "store", "boutique", "florist", "jewel", "furniture", "gift",
         "hardware", "market", "grocer", "book", "thrift", "antique", "supply"),
        "retail",
    ),
]


def pick_theme(categories: list[str], business_name: str = "") -> Theme:
    """Choose a theme from the business's categories, falling back to its name."""
    haystack = " ".join(categories + [business_name]).lower()
    for keywords, theme_key in _KEYWORD_MAP:
        if any(keyword in haystack for keyword in keywords):
            return THEMES[theme_key]
    return THEMES["default"]
