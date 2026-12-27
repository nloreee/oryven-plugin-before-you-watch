# Oryven Plugin — Before You Watch (`Prima di iniziare`)

A native declarative-UI plugin for [Oryven](https://github.com/nloreee/oryven) that adds a compact **Before You Watch** card to Movie and TV Show detail pages.

## Features

- **Movies**:
  - Mid-credits and post-credits scene detection (via TMDB keywords)
  - Actual runtime & regional age certification (`IT`, `US`, `GB`, etc.)
  - Franchise / collection awareness
- **TV Shows**:
  - Completion & cancellation status (*Completed*, *Canceled*, *Miniseries*, *Returning*)
  - Estimated total watch time based on episode count and average runtime
  - Regional content rating
- **Optional Content Warnings (Admin-Managed)**:
  - Instance administrators can optionally configure a server-side [DoesTheDogDie](https://www.doesthedogdie.com) API key in the **Admin-only** plugin settings page.
  - The API key is stored encrypted/server-side by Oryven (`type: "secret"`) and is never exposed to browsers or non-admin users.
- **Zero-setup TMDB integration**:
  - Uses Oryven's mediated `ctx.tmdb.get()` capability (`tmdb.read`) so no separate TMDB key is needed.
- **KV Caching**:
  - Caches insights in isolated plugin KV storage for 7 days.

## Install in Oryven

1. Run `bun run pack:zip` to generate `oryven-plugin-before-you-watch.zip` (or install directly from GitHub).
2. In Oryven **Admin → Plugins**, upload the ZIP archive and approve the requested permissions.
3. *(Optional)* In **Admin → Plugins → Before You Watch**, set the default certification region and optional DoesTheDogDie API key.

## Development

```bash
bun test
bun run typecheck
bun run pack:zip
```
