#!/usr/bin/env python3
"""Build the ArticleSalad static site.

Sources, all plain text and edited by hand:
  recipes/*.txt      one recipe per file (format: README.md)
  plan.txt           the calendar: dated and weekly entries
  seasonal.txt       produce in season, one line per season
  templates/*.html   page shells with {{name}} slots
  static/            CSS and JS, copied as-is

Output goes to docs/, which GitHub Pages serves from the main branch.
Needs Python 3.8+ and nothing outside the standard library.
"""
from __future__ import annotations

import html
import json
import re
import shutil
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "docs"
DOW = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
SEASONS = ["winter", "spring", "summer", "fall"]
SKIP = ("._", ".")  # Mac AppleDouble files from the UTM share, and dotfiles


class BuildError(Exception):
    pass


def esc(s: str) -> str:
    return html.escape(s, quote=True)


def visible(paths):
    return sorted(p for p in paths if not p.name.startswith(SKIP))


def split_list(s: str, lower: bool = True) -> list[str]:
    items = [x.strip() for x in s.split(",") if x.strip()]
    return [x.lower() for x in items] if lower else items


def fill(template: str, **slots) -> str:
    """Replace {{name}} slots. A slot with no value is an error, not a blank."""
    def sub(m):
        if m.group(1) not in slots:
            raise BuildError(f"template slot {{{{{m.group(1)}}}}} has no value")
        return str(slots[m.group(1)])
    return re.sub(r"\{\{(\w+)\}\}", sub, template)


# ---------------------------------------------------------------- inline markup

KNOWN: dict[str, dict] = {}  # slug -> recipe; filled before any body is rendered
TIMER = re.compile(r"\[\[(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\]\]")
LINK = re.compile(r"\[([^\]]+)\]\(([^)\s]+)\)")


def _timer(m):
    h, mins = int(m.group(1) or 0), int(m.group(2) or 0)
    if not h and not mins:
        return m.group(0)
    label = " ".join(x for x in (f"{h} h" if h else "", f"{mins} min" if mins else "") if x)
    return (f'<button type="button" class="timer" data-min="{h * 60 + mins}" '
            f'title="Set a cat-clock alarm">⏲ {label}</button>')


def _link(m):
    text, target = m.group(1), m.group(2)
    if target.startswith("@"):
        slug = target[1:]
        if slug not in KNOWN:
            raise BuildError(f"link to unknown recipe @{slug}")
        target = f"{slug}.html"
    return f'<a href="{target}">{text}</a>'


def inline(text: str) -> str:
    s = esc(text)
    s = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)
    s = re.sub(r"(?<![\w*])\*(?=\S)(.+?)(?<=\S)\*(?![\w*])", r"<i>\1</i>", s)
    s = re.sub(r"`([^`]+)`", r"<code>\1</code>", s)
    s = LINK.sub(_link, s)
    return TIMER.sub(_timer, s)


def table(rows: list[str]) -> str:
    cells = [[c.strip() for c in r.strip().strip("|").split("|")]
             for r in rows if not re.fullmatch(r"[\s|:\-]+", r)]
    head, *body = cells
    th = "".join(f"<th>{inline(c)}</th>" for c in head)
    trs = "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in body)
    return f"<table><thead><tr>{th}</tr></thead><tbody>{trs}</tbody></table>"


# ---------------------------------------------------------------- recipe body

class Body:
    """Line-oriented renderer for a recipe body. The format is in README.md."""

    def __init__(self):
        self.out: list[str] = []
        self.mode: str | None = None
        self.items: list[str] = []
        self.steps = 0
        self.stack: list[str] = []

    def flush(self):
        mode, items = self.mode, self.items
        if mode == "p":
            self.out.append(f"<p>{inline(' '.join(items))}</p>")
        elif mode == "quote":
            self.out.append(f'<div class="callout">{inline(" ".join(items))}</div>')
        elif mode == "ul":
            self.out.append("<ul>" + "".join(f"<li>{inline(i)}</li>" for i in items) + "</ul>")
        elif mode == "ol":
            first, lis = self.steps, []
            for text in items:
                lis.append(f'<li class="step" data-step="{self.steps}">'
                           f'<button type="button" class="box" aria-label="Step {self.steps + 1}"></button>'
                           f'<div class="txt">{inline(text)}</div></li>')
                self.steps += 1
            self.out.append(f'<ol class="steps" style="counter-reset:step {first}">' + "".join(lis) + "</ol>")
        elif mode == "table":
            self.out.append(table(items))
        self.mode, self.items = None, []

    def add(self, mode: str, text: str):
        if self.mode != mode:
            self.flush()
            self.mode = mode
        self.items.append(text)

    def directive(self, word: str):
        if word == "cols":
            self.stack.append("cols")
            self.out.append('<div class="cols"><div>')
        elif word == "col":
            if not self.stack or self.stack[-1] != "cols":
                raise BuildError("::col outside ::cols")
            self.out.append("</div><div>")
        elif word == "box":
            self.stack.append("box")
            self.out.append('<div class="box-note">')
        elif word == "end":
            if not self.stack:
                raise BuildError("::end with nothing open")
            self.out.append("</div></div>" if self.stack.pop() == "cols" else "</div>")
        elif word == "page":
            self.out.append('<div class="page-break"></div>')
        else:
            raise BuildError(f"unknown directive ::{word}")

    def render(self, text: str, where: str, first_line: int) -> str:
        for n, raw in enumerate(text.splitlines(), first_line):
            s = raw.strip()
            try:
                if not s:
                    self.flush()
                elif raw[:1] in " \t" and self.mode in ("ul", "ol", "p", "quote"):
                    self.items[-1] += " " + s  # indented line continues the item above
                elif s.startswith("<"):
                    self.flush()
                    self.out.append(s)  # raw HTML passes through untouched
                elif s.startswith("## "):
                    self.flush()
                    self.out.append(f"<h3>{inline(s[3:])}</h3>")
                elif s.startswith("# "):
                    self.flush()
                    self.out.append(f"<h2>{inline(s[2:])}</h2>")
                elif s.startswith("::"):
                    self.flush()
                    self.directive(s[2:].strip())
                elif s.startswith(">"):
                    self.add("quote", s[1:].strip())
                elif m := re.match(r"\d+[.)]\s+(.*)", s):
                    self.add("ol", m.group(1))
                elif s.startswith(("- ", "* ")):
                    self.add("ul", s[2:])
                elif s.startswith("|"):
                    self.add("table", s)
                else:
                    self.add("p", s)
            except BuildError as e:
                raise BuildError(f"{where}:{n}: {e}") from None
        self.flush()
        if self.stack:
            raise BuildError(f"{where}: ::{self.stack[-1]} is never closed with ::end")
        return "\n".join(self.out)


# ---------------------------------------------------------------- sources

def parse_recipe(path: Path) -> dict:
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    head, _, body = text.partition("\n\n")
    meta = {}
    for n, line in enumerate(head.splitlines(), 1):
        key, colon, value = line.partition(":")
        if not colon or not re.fullmatch(r"[A-Za-z_]+", key.strip()):
            raise BuildError(f"{path.name}:{n}: header lines are 'key: value'; a blank line ends the header")
        meta[key.strip().lower()] = value.strip()
    slug = path.stem
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", slug):
        raise BuildError(f"{path.name}: file names are lowercase-words-with-dashes.txt")
    if not meta.get("title"):
        raise BuildError(f"{path.name}: needs a 'title:' line")
    seasons = split_list(meta.get("season", "all")) or ["all"]
    bad = [s for s in seasons if s not in SEASONS + ["all"]]
    if bad:
        raise BuildError(f"{path.name}: season must be from {', '.join(SEASONS)} or all, not {', '.join(bad)}")
    letter = next((c.upper() for c in meta["title"] if c.isalpha()), "#")
    return {
        "slug": slug, "title": meta["title"], "subtitle": meta.get("subtitle", ""),
        "card": meta.get("card", ""), "serves": meta.get("serves", ""), "time": meta.get("time", ""),
        "season": seasons, "tags": split_list(meta.get("tags", "")), "facts": meta.get("facts", ""),
        "letter": letter, "body": body, "body_line": head.count("\n") + 3, "file": path.name,
    }


def parse_plan(path: Path) -> list[dict]:
    if not path.exists():
        return []
    entries = []
    for n, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in line.split("|")]
        if len(parts) != 3:
            raise BuildError(f"plan.txt:{n}: expected 'when | slot | what'")
        when, slot, what = parts
        entry: dict = {"slot": slot.lower() or "any"}
        if m := re.fullmatch(r"every\s+(mon|tue|wed|thu|fri|sat|sun)[a-z]*", when.lower()):
            entry["dow"] = DOW.index(m.group(1))
        else:
            try:
                entry["date"] = date.fromisoformat(when).isoformat()
            except ValueError:
                raise BuildError(f"plan.txt:{n}: 'when' is YYYY-MM-DD or 'every <weekday>'") from None
        if m := re.fullmatch(r"@([a-z0-9-]+)\s*(.*)", what):
            slug, note = m.groups()
            if slug not in KNOWN:
                raise BuildError(f"plan.txt:{n}: no recipe file recipes/{slug}.txt")
            note = note.strip().lstrip("—-").strip()
            entry["recipe"] = slug
            entry["text"] = KNOWN[slug]["title"] + (f" — {note}" if note else "")
        else:
            entry["text"] = what
        entries.append(entry)
    return entries


def parse_seasonal(path: Path) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    if not path.exists():
        return out
    for n, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        season, bar, items = line.partition("|")
        season = season.strip().lower()
        if not bar or season not in SEASONS:
            raise BuildError(f"seasonal.txt:{n}: expected '<{'|'.join(SEASONS)}> | item, item, ...'")
        out[season] = split_list(items, lower=False)
    return out


# ---------------------------------------------------------------- pages

def facts_html(spec: str) -> str:
    if not spec:
        return ""
    cells = []
    for part in spec.split("|"):
        value, _, label = part.partition("=")
        cells.append(f"<div><b>{inline(value.strip())}</b><span>{inline(label.strip())}</span></div>")
    return f'<div class="facts">{"".join(cells)}</div>'


def meta_line(r: dict) -> str:
    seasons = "all year" if "all" in r["season"] else ", ".join(r["season"])
    bits = [f"serves {r['serves']}" if r["serves"] else "", r["time"], seasons]
    return " · ".join(b for b in bits if b)


def recipe_page(r: dict, tpl: dict) -> str:
    body = Body().render(r["body"], f"recipes/{r['file']}", r["body_line"])
    main = fill(tpl["recipe"], slug=r["slug"], letter=esc(r["letter"]), title=esc(r["title"]),
                subtitle=esc(r["subtitle"]), meta=esc(meta_line(r)), facts=facts_html(r["facts"]),
                content=body)
    return fill(tpl["base"], title=f"{esc(r['title'])} · ArticleSalad", root="../",
                page="page-recipe", body=main)


HELP_CARD = """<div class="rcard help" data-letter="+">
<span class="rletter">+</span><h3>Add a card</h3>
<p>make new slug=apple-crisp title="Apple Crisp"</p>
<p>Edit recipes/apple-crisp.txt, then: make</p>
<p class="rmeta">Calendar: plan.txt · Produce: seasonal.txt</p></div>"""


def card_html(r: dict) -> str:
    tags = " ".join(f"#{esc(t)}" for t in r["tags"])
    return (f'<a class="rcard" data-letter="{esc(r["letter"])}" href="recipes/{r["slug"]}.html">'
            f'<span class="rletter">{esc(r["letter"])}</span><h3>{esc(r["title"])}</h3>'
            f'<p>{esc(r["card"])}</p><p class="rmeta">{esc(meta_line(r))}</p>'
            f'<p class="rtags">{tags}</p></a>')


def index_page(recipes: list[dict], plan: list[dict], seasonal: dict, tpl: dict) -> str:
    letters = {r["letter"] for r in recipes}
    tabs = "".join(f'<button type="button" data-letter="{c}"{"" if c in letters else " disabled"}>{c}</button>'
                   for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ")
    tabs += '<button type="button" data-letter="+" title="How to add a card">+</button>'
    data = {
        "recipes": [{k: r[k] for k in ("slug", "title", "card", "time", "serves", "season", "tags")}
                    for r in recipes],
        "plan": plan, "seasonal": seasonal,
    }
    payload = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    fallback = "<ul>" + "".join(
        f"<li>{esc(e.get('date') or 'every ' + DOW[e['dow']])} · {esc(e['slot'])} · {esc(e['text'])}</li>"
        for e in plan) + "</ul>"
    main = fill(tpl["index"], tabs=tabs, cards="".join(map(card_html, recipes)) + HELP_CARD,
                data=payload, week_fallback=fallback)
    return fill(tpl["base"], title="ArticleSalad · Diner Kitchen", root="", page="page-index", body=main)


def main():
    recipes = [parse_recipe(p) for p in visible((ROOT / "recipes").glob("*.txt"))]
    recipes.sort(key=lambda r: r["title"].lower())
    KNOWN.update((r["slug"], r) for r in recipes)
    plan = parse_plan(ROOT / "plan.txt")
    seasonal = parse_seasonal(ROOT / "seasonal.txt")
    tpl = {n: (ROOT / "templates" / f"{n}.html").read_text(encoding="utf-8")
           for n in ("base", "index", "recipe")}

    # Render everything before touching docs/, so a mistake never leaves a half-built site.
    pages = {f"recipes/{r['slug']}.html": recipe_page(r, tpl) for r in recipes}
    pages["index.html"] = index_page(recipes, plan, seasonal, tpl)

    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(ROOT / "static", OUT / "static", ignore=shutil.ignore_patterns("._*", ".DS_Store"))
    for rel, content in pages.items():
        dest = OUT / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(content, encoding="utf-8")
    (OUT / ".nojekyll").write_text("")
    if (ROOT / "CNAME").exists():
        shutil.copy2(ROOT / "CNAME", OUT / "CNAME")
    print(f"built {len(recipes)} recipe(s), {len(plan)} plan entries -> docs/")


if __name__ == "__main__":
    try:
        main()
    except BuildError as e:
        sys.exit(f"build failed: {e}")
