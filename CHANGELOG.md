# Changelog

## 1.1.0

- **Hybrid model:** Admin-managed instance API keys + shared global 7-day KV cache for TMDB and DoesTheDogDie raw topics (zero duplicate upstream requests across users), combined with **per-user preferences** stored in user-scoped KV (`GET`/`POST /preferences`).
- Added a user-accessible settings card (`Before You Watch — My Preferences`) allowing each user to toggle warnings on/off, filter by warning category (Animals, Violence & Gore, Medical & Phobias, Flashing Lights & Sensory, Mental Health & Abuse, or All), override certification region, and choose max warnings shown.

## 1.0.1

- Fix literal `{{data.warningsEmptyText}}` text in the declarative UI list fallback by rendering it through an interpolated `text` node.
- Use `info` variant for the summary alert box for a calmer visual presentation.

## 1.0.0

- Initial release: declarative `media.detail.section` card for Movies & TV Shows, server-side TMDB insights, KV caching, bilingual EN/IT output, and admin-only settings page for regional certifications and optional DoesTheDogDie content warnings.
