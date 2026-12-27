# Changelog

## 1.1.4

- Use a versioned handler path (`server/insights-v114.js`) so live plugin updates under Bun immediately load the new handler module without requiring a server restart.

## 1.1.3

- Set `Cache-Control: no-store` on `GET /insights` so browser HTTP caching never serves stale responses after an admin saves `ddtdApiKey` or a user changes personal preferences (upstream TMDB & DoesTheDogDie responses remain cached server-side in global KV for 7 days).

## 1.1.2

- Fallback from IMDb lookup to original title (`original_title` / `original_name`) and localized title when DoesTheDogDie has no IMDb match.
- Add `User-Agent` header and surface explicit diagnostic messages on 401/403/429/network errors instead of failing silently.
- Bump global DoesTheDogDie cache key (`byw:ddtd:v2:*`) to clear any stale empty cache entries.
- Add an admin-only **Test DoesTheDogDie Key** button (`POST /test-ddtd`) in the plugin settings page.

## 1.1.1

- Fix reading the admin-configured DoesTheDogDie secret API key via Oryven's `ctx.getSecret("ddtdApiKey")` API (since Oryven strips `type: "secret"` fields from `ctx.config` by design).
- Use Oryven's permission-gated `ctx.fetch()` for outbound DoesTheDogDie requests and avoid caching transient HTTP failures.

## 1.1.0

- **Hybrid model:** Admin-managed instance API keys + shared global 7-day KV cache for TMDB and DoesTheDogDie raw topics (zero duplicate upstream requests across users), combined with **per-user preferences** stored in user-scoped KV (`GET`/`POST /preferences`).
- Added a user-accessible settings card (`Before You Watch — My Preferences`) allowing each user to toggle warnings on/off, filter by warning category (Animals, Violence & Gore, Medical & Phobias, Flashing Lights & Sensory, Mental Health & Abuse, or All), override certification region, and choose max warnings shown.

## 1.0.1

- Fix literal `{{data.warningsEmptyText}}` text in the declarative UI list fallback by rendering it through an interpolated `text` node.
- Use `info` variant for the summary alert box for a calmer visual presentation.

## 1.0.0

- Initial release: declarative `media.detail.section` card for Movies & TV Shows, server-side TMDB insights, KV caching, bilingual EN/IT output, and admin-only settings page for regional certifications and optional DoesTheDogDie content warnings.
