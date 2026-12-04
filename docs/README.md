# Lemmings Docs

The Lemmings documentation site, built with [Astro](https://astro.build/), [Primer](https://primer.style/) and [Pagefind](https://pagefind.app/). For CLI installation, see the [fork checkout instructions](src/content/docs/get-started/installation.md).

## Prerequisites

- Node.js 22.12 or later
- Run `npm ci` from the `docs/` directory

## Commands

All commands are run from the `docs/` directory, or from the repo root using the `docs:` prefix.

| From `docs/` | From repo root | Description |
|---|---|---|
| `npm run dev` | `npm run docs:dev` | Start dev server with hot reload |
| `npm run build` | `npm run docs:build` | Production build (Astro + Pagefind) |
| `npm run preview` | `npm run docs:preview` | Preview the production build |

## Development

```bash
npm run dev
```

Starts a local dev server at `http://localhost:4321/lemmings/` with hot module reloading. Changes to markdown content, layouts, and components are reflected immediately.

> **Note:** Search does not work in dev mode. Pagefind indexes are only generated during `build`, so the search modal will not return results. Use `build` + `preview` to test search.

## Build

```bash
npm run build
```

Runs two steps:

1. **`astro build`** — Compiles all pages to static HTML in `dist/`
2. **`npx pagefind --site dist`** — Indexes the HTML output to generate the search index at `dist/pagefind/`

The output in `dist/` targets the fork's default GitHub Pages project path, `/lemmings/`. Building locally does not deploy the site.

## Preview

```bash
npm run preview
```

Serves the `dist/` directory locally so you can verify the production build, including working search.

## Search

Search is powered by [Pagefind](https://pagefind.app/), a static search library that indexes the built HTML.

- **Dev mode:** Search UI appears but returns no results (no index exists).
- **Build + Preview:** Search works fully. The build step generates the Pagefind index, and preview serves it.
- **Only pages with `data-pagefind-body`** are indexed. This attribute is set on the `<article>` element in `DocsLayout.astro` and the blog post template.

## Project Structure

```
docs/
├── astro.config.mjs        # Astro configuration (site, base path, plugins)
├── package.json             # Docs-specific dependencies
├── src/
│   ├── components/          # Astro components (Header, Sidebar, Search, etc.)
│   ├── content/
│   │   ├── blog/            # Blog posts (markdown)
│   │   └── docs/            # Documentation articles (markdown)
│   │       ├── concepts/
│   │       ├── cookbook/
│   │       ├── features/
│   │       ├── get-started/
│   │       ├── guide/
│   │       ├── reference/
│   │       └── scenarios/
│   ├── layouts/             # Page layouts (BaseLayout, DocsLayout)
│   ├── navigation.ts        # Sidebar navigation structure
│   ├── pages/               # Astro page routes
│   ├── plugins/             # Remark plugins (link rewriting)
│   └── styles/              # Primer imports + token-based site CSS
├── public/                  # Static assets (images)
└── dist/                    # Build output (gitignored)
```

## Adding a Doc Page

1. Create a markdown file under `src/content/docs/{section}/your-page.md`
2. Add a sidebar entry in `src/navigation.ts` under the appropriate `NAV_SECTIONS` section
3. Run the docs build test to verify: `npx vitest run test/docs-build.test.ts` (from repo root)

## Adding a Blog Post

Create a markdown file under `src/content/blog/` with frontmatter:

```markdown
---
title: "Your Post Title"
date: 2026-03-08
---

Post content here.
```

Blog posts are automatically discovered and listed on the blog index page.

## Styling and accessibility

- UI is built from [Primer](https://primer.style/) classes and design tokens; site-specific rules live in `src/styles/site.css` and use tokens only (no raw colors).
- Color mode uses Primer's `data-color-mode` (`auto` by default; the toggle stores `light`/`dark` in `localStorage`).
- The homepage palette in `src/styles/lemmings-home.css` follows the same mode using `color-scheme` and `light-dark()`; only the original pixel landscape keeps its night-scene colors. Keep text and content surfaces theme-aware when updating it.
- `npm run test:e2e` includes axe-core WCAG A/AA checks in light and dark mode (`tests/a11y.spec.mjs`). Start `npm run preview -- --port 4321` first. The API reference specs need generated TypeDoc pages.
- With that production preview running, `npm run test:e2e -- tests/lemmings-home.spec.mjs` verifies rendered homepage palettes, system preferences, toggle persistence, documentation navigation, accessibility, and responsive layout.

## Visual review screenshots

`npm run build && npm run screenshots` captures every layout page (landing, blog index and states, blog post, docs pages, 404, search dialog, mobile drawer) on mobile (390px), tablet (820px) and desktop (1440px) in light and dark mode into `docs/visual-review/` (gitignored) and writes `visual-review/index.html` as a gallery. Options: `--base`, `--out`, `--full-height`, `--only home,blog-post`. It starts `astro preview` itself if nothing is listening, and exits non-zero if any capture logged a console error.
