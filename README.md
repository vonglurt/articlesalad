# ArticleSalad

A recipe box and kitchen dashboard built from plain text files, styled as a
1970s diner kitchen. The dashboard shows:

- the week's plan
- a weekend prep checklist
- produce in season
- cat-clock alarms
- a recipe rolodex

Each recipe page has checkable steps, timer buttons and a layout that prints
on US Letter.

```
recipes/*.txt         one recipe per file          ← you edit these
plan.txt              the calendar                 ← and this
seasonal.txt          produce in season            ← and this
templates/*.html      page shells with {{slots}}
static/diner.css      the look
static/app.js         clocks, alarms, check-off, rolodex, dashboard
build.py              text → HTML (Python 3.8+, standard library only)
docs/                 the built site, committed and served by GitHub Pages
```

## Use

```sh
make                                          # build docs/
make serve                                    # preview at http://localhost:8000/
make new slug=apple-crisp title="Apple Crisp" # start a recipe from the skeleton
```

Opening `docs/index.html` directly from disk also works.

## Deploy

`docs/` is the whole site. To publish it:

1. Run `make`.
2. Commit, including `docs/`, and push.
3. The first time only: on GitHub, open **Settings → Pages**. Choose **Deploy
   from a branch**, then **main** and **/docs**.

There is no CI and no dependency to install. For a custom domain, put a
`CNAME` file in the repo root; the build copies it into `docs/`.

## Recipe format

A recipe file is a header, a blank line, then the body.

```
title: Apple Crisp
subtitle: One line under the title
card: One or two lines for the rolodex card.
serves: 6
time: 1 h
season: fall, winter            # winter, spring, summer, fall, or all
tags: dessert, make-ahead       # "make-ahead" or "prep" lists it under Weekend Prep
facts: 375 °F = Oven | 45 min = Bake    # optional strip of big numbers

# Ingredients
## Topping
- 1 cup oats
- 6 Tbsp butter, cold

# Method
1. **Heat the oven.** 375 °F.
2. Bake until bubbling. [[45m]]
   An indented line continues the step above.

> A callout box for warnings and tips.

| Table | Header |
| cell  | cell   |
```

| Write | You get |
| --- | --- |
| `# Heading`, `## Subheading` | section headings |
| `- item` | bullet list |
| `1. step` | a **checkable step**. Click it to cycle: open → half done → done. Numbering continues across sections. |
| `[[20m]]`, `[[1h30m]]` | a timer button that sets a cat-clock alarm |
| `**bold**`, `*italic*`, `` `code` `` | inline styles |
| `[text](@other-recipe)` | link to another recipe; `[text](https://…)` for the web |
| `\| a \| b \|` rows | a table. The first row is the header. |
| `> text` | callout |
| `::cols` … `::col` … `::end` | two columns |
| `::box` … `::end` | boxed note |
| `::page` | page break when printing |
| a line starting with `<` | raw HTML, passed through |

The build stops with a file and line number when something is wrong, such as an
unknown `@recipe`, a bad date or an unclosed `::cols`. It never leaves a
half-built site.

## Calendar: plan.txt

```
2026-12-03 | dinner | @dutch-oven-turkey
2026-12-04 | lunch  | Turkey sandwiches on rye
every sun  | prep   | Wash and spin greens for the week
```

- **when:** a date, or `every mon` … `every sun`
- **slot:** any word. `prep` and `shop` items on Saturday and Sunday appear
  under Weekend Prep.
- **what:** text, or `@slug` to link a recipe

The dashboard works out "this week" and the season in the browser, so the
built site stays current without a rebuild.

## Where state lives

Checked steps, checked prep items and alarms are saved in the browser's
`localStorage`. They are per device and are never sent anywhere.

Alarms ring with a synthesized meow, an on-screen banner and, if you allow
it, a desktop notification. Browsers may delay timers in background tabs by
up to a minute, so keep the tab open while cooking.
