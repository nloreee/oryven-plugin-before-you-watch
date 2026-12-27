const MEMORY_CACHE = new Map();
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days (shared globally across the instance)
const USER_PREFS_KEY = "prefs:v1";

const CATEGORY_PATTERNS = {
  animals: /\b(dog|cat|horse|animal|pet|bird|spider|snake|shark|wolf|bear|insect|bug)\b/i,
  violence: /\b(blood|gore|torture|gun|shoot|stab|decapitat|behead|murder|kill|violenc|brutal|eye|teeth|broken bone|amputat)\b/i,
  medical_phobias: /\b(vomit|needle|hospital|cancer|seizure|claustrophob|drown|suffocat|chok|pregnan|miscarriage|childbirth|dentist|surgery|clown|height)\b/i,
  flashing_sensory: /\b(flash|strobe|epilep|shaky cam|jumpscare|jump scare|loud|scream)\b/i,
  mental_health: /\b(suicid|self[- ]harm|depress|anxiet|panic|abuse|assault|rape|kidnap|addict|drug|alcohol|eating disorder|bullying|gaslight)\b/i,
};

function isItalian(locale) {
  return String(locale || "en")
    .trim()
    .toLowerCase()
    .startsWith("it");
}

function formatMinutes(totalMinutes, it) {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) {
    return it ? "Non disponibile" : "Not available";
  }
  const rounded = Math.round(totalMinutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours <= 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

function extractMovieCertification(releaseDates, preferredRegion) {
  const results = Array.isArray(releaseDates?.results) ? releaseDates.results : [];
  const regionsToTry = [preferredRegion, "US", "GB"];
  for (const code of regionsToTry) {
    const entry = results.find((r) => String(r?.iso_3166_1 || "").toUpperCase() === code);
    if (!entry || !Array.isArray(entry.release_dates)) continue;
    const cert = entry.release_dates.find(
      (d) => typeof d?.certification === "string" && d.certification.trim().length > 0,
    );
    if (cert) {
      return `${cert.certification.trim()} (${code})`;
    }
  }
  return null;
}

function extractTvRating(contentRatings, preferredRegion) {
  const results = Array.isArray(contentRatings?.results) ? contentRatings.results : [];
  const regionsToTry = [preferredRegion, "US", "GB"];
  for (const code of regionsToTry) {
    const entry = results.find(
      (r) =>
        String(r?.iso_3166_1 || "").toUpperCase() === code &&
        typeof r?.rating === "string" &&
        r.rating.trim().length > 0,
    );
    if (entry) {
      return `${entry.rating.trim()} (${code})`;
    }
  }
  return null;
}

function detectCreditsStingers(keywordsObj) {
  const raw = Array.isArray(keywordsObj?.keywords)
    ? keywordsObj.keywords
    : Array.isArray(keywordsObj?.results)
      ? keywordsObj.results
      : [];
  const names = new Set(
    raw.map((k) => String(k?.name || "").trim().toLowerCase()).filter(Boolean),
  );
  return {
    duringCredits: names.has("duringcreditsstinger"),
    afterCredits: names.has("aftercreditsstinger"),
  };
}

function buildMovieBrief(tmdb, region, it) {
  const stingers = detectCreditsStingers(tmdb.keywords);
  let creditsLabel;
  if (stingers.duringCredits && stingers.afterCredits) {
    creditsLabel = it
      ? "Sì — scena mid-credits e post-credits"
      : "Yes — both mid-credits and post-credits scenes";
  } else if (stingers.duringCredits) {
    creditsLabel = it ? "Sì — scena mid-credits" : "Yes — mid-credits scene";
  } else if (stingers.afterCredits) {
    creditsLabel = it ? "Sì — scena post-credits" : "Yes — post-credits scene";
  } else {
    creditsLabel = it
      ? "Nessuna scena segnalata dopo i titoli"
      : "No credits scenes reported";
  }

  const cert = extractMovieCertification(tmdb.release_dates, region);
  const runtime = Number(tmdb.runtime ?? 0);
  const collectionName =
    tmdb.belongs_to_collection && typeof tmdb.belongs_to_collection.name === "string"
      ? tmdb.belongs_to_collection.name
      : null;

  const hasCredits = stingers.duringCredits || stingers.afterCredits;
  const headlineTitle = hasCredits
    ? it
      ? "Resta fino alla fine dei titoli"
      : "Stay through the credits"
    : collectionName
      ? it
        ? "Parte di una saga"
        : "Part of a franchise"
      : it
        ? "Film autoconclusivo"
        : "Standalone movie";

  const headlineMessage = hasCredits
    ? creditsLabel
    : collectionName
      ? it
        ? `Questo film fa parte di: ${collectionName}.`
        : `This movie belongs to: ${collectionName}.`
      : it
        ? "Nessuna scena post-credits segnalata e nessun sequel diretto collegato su TMDB."
        : "No credits stingers reported and no linked franchise collection on TMDB.";

  return {
    cardTitle: it ? "Prima di iniziare" : "Before You Watch",
    cardSubtitle: it
      ? "Dettagli pratici raccolti da TMDB prima di premere play."
      : "Practical checks gathered from TMDB before pressing play.",
    headlineTitle,
    headlineMessage,
    fact1Label: it ? "Scene nei titoli di coda" : "Credits scenes",
    fact1Value: creditsLabel,
    fact2Label: it ? "Durata effettiva" : "Runtime",
    fact2Value: formatMinutes(runtime, it),
    fact3Label: it ? "Classificazione età" : "Age rating",
    fact3Value: cert ?? (it ? "Non disponibile" : "Not rated"),
    fact4Label: it ? "Saga / Collezione" : "Franchise / Collection",
    fact4Value: collectionName ?? (it ? "Titolo singolo" : "Standalone"),
    imdbId: typeof tmdb.external_ids?.imdb_id === "string" ? tmdb.external_ids.imdb_id : null,
  };
}

function buildTvBrief(tmdb, region, it) {
  const statusRaw = String(tmdb.status ?? "").trim();
  const typeRaw = String(tmdb.type ?? "").trim();
  const isCanceled = statusRaw.toLowerCase() === "canceled";
  const isEnded = statusRaw.toLowerCase() === "ended";
  const isMiniseries = typeRaw.toLowerCase() === "miniseries";

  let statusLabel;
  if (isMiniseries && isEnded) {
    statusLabel = it ? "Miniserie conclusa" : "Completed miniseries";
  } else if (isCanceled) {
    statusLabel = it ? "Cancellata" : "Canceled";
  } else if (isEnded) {
    statusLabel = it ? "Conclusa" : "Ended";
  } else if (statusRaw.toLowerCase() === "returning series") {
    statusLabel = it ? "In corso (rinnovata)" : "Returning series";
  } else if (statusRaw) {
    statusLabel = statusRaw;
  } else {
    statusLabel = it ? "Sconosciuto" : "Unknown";
  }

  const seasons = Number(tmdb.number_of_seasons ?? 0);
  const episodes = Number(tmdb.number_of_episodes ?? 0);
  const runtimes = Array.isArray(tmdb.episode_run_time)
    ? tmdb.episode_run_time.filter((n) => Number.isFinite(n) && n > 0)
    : [];
  const lastEpRuntime = Number(tmdb.last_episode_to_air?.runtime ?? 0);
  const avgEpMinutes =
    runtimes.length > 0
      ? Math.round(runtimes.reduce((a, b) => a + b, 0) / runtimes.length)
      : lastEpRuntime > 0
        ? lastEpRuntime
        : 45;
  const totalMinutes = episodes > 0 ? episodes * avgEpMinutes : 0;

  const cert = extractTvRating(tmdb.content_ratings, region);

  let headlineTitle;
  let headlineMessage;
  if (isCanceled) {
    headlineTitle = it ? "Serie cancellata" : "Canceled series";
    headlineMessage = it
      ? `Questa serie risulta cancellata su TMDB (${seasons} stagioni, ${episodes} episodi): il finale potrebbe restare aperto.`
      : `This series is marked Canceled on TMDB (${seasons} seasons, ${episodes} episodes): the story may end on a cliffhanger.`;
  } else if (isMiniseries) {
    headlineTitle = it ? "Miniserie autoconclusiva" : "Self-contained miniseries";
    headlineMessage = it
      ? `Storia pensata per concludersi in ${episodes || "?"} episodi (~${formatMinutes(totalMinutes, it)} totali).`
      : `Designed as a self-contained story across ${episodes || "?"} episodes (~${formatMinutes(totalMinutes, it)} total).`;
  } else if (isEnded) {
    headlineTitle = it ? "Serie conclusa" : "Completed series";
    headlineMessage = it
      ? `Tutti i ${episodes} episodi (${seasons} stagioni) sono già usciti: ~${formatMinutes(totalMinutes, it)} per completarla.`
      : `All ${episodes} episodes (${seasons} seasons) have aired: ~${formatMinutes(totalMinutes, it)} total watch time.`;
  } else {
    headlineTitle = it ? "Serie ancora in corso" : "Ongoing series";
    headlineMessage = it
      ? `Attualmente ${seasons} stagioni (${episodes} episodi pubblicati, ~${formatMinutes(totalMinutes, it)} finora).`
      : `Currently ${seasons} seasons (${episodes} episodes aired, ~${formatMinutes(totalMinutes, it)} so far).`;
  }

  return {
    cardTitle: it ? "Prima di iniziare" : "Before You Watch",
    cardSubtitle: it
      ? "Stato della serie e impegno di visione stimato da TMDB."
      : "Series completion status and estimated time commitment from TMDB.",
    headlineTitle,
    headlineMessage,
    fact1Label: it ? "Stato della serie" : "Series status",
    fact1Value: statusLabel,
    fact2Label: it ? "Impegno stimato" : "Estimated watch time",
    fact2Value:
      totalMinutes > 0
        ? `~${formatMinutes(totalMinutes, it)} (${episodes} ep · ~${avgEpMinutes}m)`
        : it
          ? "Non disponibile"
          : "Not available",
    fact3Label: it ? "Stagioni / Episodi" : "Seasons / Episodes",
    fact3Value: `${seasons} / ${episodes}`,
    fact4Label: it ? "Classificazione età" : "Content rating",
    fact4Value: cert ?? (it ? "Non disponibile" : "Not rated"),
    imdbId: typeof tmdb.external_ids?.imdb_id === "string" ? tmdb.external_ids.imdb_id : null,
  };
}

async function resolveDdtdApiKey(ctx) {
  if (typeof ctx.getSecret === "function") {
    try {
      const secret = await ctx.getSecret("ddtdApiKey");
      if (typeof secret === "string" && secret.trim().length > 0) {
        return secret.trim();
      }
    } catch {
      // ignore secret read error
    }
  }
  const fallback = String(ctx.config?.ddtdApiKey ?? "").trim();
  return fallback;
}

async function searchDdtdItem(httpFetch, headers, imdbId, candidateTitles) {
  // 1. Prefer exact IMDb lookup first
  if (imdbId) {
    const res = await httpFetch(
      `https://www.doesthedogdie.com/dddsearch?imdb=${encodeURIComponent(imdbId)}`,
      { method: "GET", headers },
    );
    if (!res.ok) {
      return { ok: false, status: res.status, item: null };
    }
    const json = await res.json();
    const first = Array.isArray(json?.items) ? json.items[0] : null;
    if (first?.id) {
      return { ok: true, status: 200, item: first };
    }
  }

  // 2. Fallback to title search (preferring original English title, then localized title)
  const uniqueTitles = Array.from(
    new Set(candidateTitles.map((t) => String(t || "").trim()).filter((t) => t.length > 0)),
  );
  for (const q of uniqueTitles) {
    const res = await httpFetch(
      `https://www.doesthedogdie.com/dddsearch?q=${encodeURIComponent(q)}`,
      { method: "GET", headers },
    );
    if (!res.ok) {
      return { ok: false, status: res.status, item: null };
    }
    const json = await res.json();
    const items = Array.isArray(json?.items) ? json.items : [];
    if (items.length > 0) {
      const exactImdb = imdbId
        ? items.find((item) => String(item?.imdbId || "").toLowerCase() === imdbId.toLowerCase())
        : null;
      return { ok: true, status: 200, item: exactImdb ?? items[0] };
    }
  }

  return { ok: true, status: 200, item: null };
}

async function fetchRawDdtdTopics(httpFetch, apiKey, imdbId, candidateTitles) {
  const cleanKey = String(apiKey || "").trim();
  if (!cleanKey) {
    return { ok: false, errorReason: "missing_key", topics: [] };
  }

  const headers = {
    Accept: "application/json",
    "X-API-KEY": cleanKey,
    "User-Agent": "Oryven-BeforeYouWatch/1.1",
  };

  try {
    const search = await searchDdtdItem(httpFetch, headers, imdbId, candidateTitles);
    if (!search.ok) {
      return {
        ok: false,
        errorReason:
          search.status === 401 || search.status === 403
            ? "invalid_key"
            : search.status === 429
              ? "rate_limited"
              : `http_${search.status}`,
        topics: [],
      };
    }
    const ddtdId = search.item?.id;
    if (!ddtdId) return { ok: true, errorReason: null, topics: [] };

    const detailRes = await httpFetch(
      `https://www.doesthedogdie.com/media/${encodeURIComponent(String(ddtdId))}`,
      { method: "GET", headers },
    );
    if (!detailRes.ok) {
      return {
        ok: false,
        errorReason:
          detailRes.status === 401 || detailRes.status === 403
            ? "invalid_key"
            : detailRes.status === 429
              ? "rate_limited"
              : `http_${detailRes.status}`,
        topics: [],
      };
    }
    const detailJson = await detailRes.json();
    const topicStats = Array.isArray(detailJson?.topicItemStats)
      ? detailJson.topicItemStats
      : [];

    // Store compact normalized topic stats in global cache so every user filters locally
    const topics = topicStats
      .map((entry) => ({
        yesSum: Number(entry?.yesSum ?? 0),
        noSum: Number(entry?.noSum ?? 0),
        topicName: String(
          entry?.topic?.doesName || entry?.topic?.name || entry?.topic?.smmwDescription || "",
        ).trim(),
      }))
      .filter((entry) => entry.topicName.length > 0 && entry.yesSum > 0);
    return { ok: true, errorReason: null, topics };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    return {
      ok: false,
      errorReason: msg.toLowerCase().includes("permission") ? "missing_permission" : "network_error",
      topics: [],
    };
  }
}

function filterWarningsForUser(rawTopics, { category, minYesVotes, maxWarnings, it }) {
  const pattern = category && category !== "all" ? CATEGORY_PATTERNS[category] : null;
  return rawTopics
    .filter((entry) => {
      if (entry.yesSum < minYesVotes || entry.yesSum <= entry.noSum) return false;
      if (pattern && !pattern.test(entry.topicName)) return false;
      return true;
    })
    .sort((a, b) => b.yesSum - b.noSum - (a.yesSum - a.noSum))
    .slice(0, maxWarnings)
    .map((entry) => ({
      title: entry.topicName,
      subtitle: it
        ? `Segnalato dalla community (${entry.yesSum} sì / ${entry.noSum} no)`
        : `Community reported (${entry.yesSum} yes / ${entry.noSum} no)`,
      badge: `${entry.yesSum} ${it ? "sì" : "yes"}`,
    }));
}

async function readGlobalCache(ctx, key) {
  const now = Date.now();
  const mem = MEMORY_CACHE.get(key);
  if (mem && mem.expiresAt > now) {
    return mem.value;
  }
  if (ctx.storage?.get) {
    try {
      const stored = await ctx.storage.get(key, "global");
      if (stored && typeof stored === "object" && stored.expiresAt > now && stored.value) {
        MEMORY_CACHE.set(key, stored);
        return stored.value;
      }
    } catch {
      // Ignore storage read failure
    }
  }
  return null;
}

async function writeGlobalCache(ctx, key, value) {
  const record = { value, expiresAt: Date.now() + CACHE_TTL_MS };
  if (MEMORY_CACHE.size > 500) {
    MEMORY_CACHE.clear();
  }
  MEMORY_CACHE.set(key, record);
  if (ctx.storage?.set) {
    try {
      await ctx.storage.set(key, record, "global");
    } catch {
      // Ignore storage write failure
    }
  }
}

async function readUserPrefs(ctx) {
  if (!ctx.storage?.get) return {};
  try {
    const stored = await ctx.storage.get(USER_PREFS_KEY, "user");
    return stored && typeof stored === "object" ? stored : {};
  } catch {
    return {};
  }
}

/**
 * Oryven Plugin API route handler: GET /api/v1/p/oryven-plugin-before-you-watch/insights
 * Hybrid model:
 * - Admin-managed server-side API keys (TMDB via ctx.tmdb, optional DoesTheDogDie via ctx.config.ddtdApiKey)
 * - Global shared 7-day KV cache for upstream API responses (zero duplicate calls across users)
 * - Per-user KV preferences (region, showWarnings, warning category filter, maxWarnings)
 */
export async function handler(req, ctx) {
  const rawType = String(req.query?.mediaType ?? "").trim().toLowerCase();
  const mediaType =
    rawType === "tv" || rawType === "tv_show" ? "tv" : rawType === "movie" ? "movie" : null;
  const tmdbId = String(req.query?.tmdbId ?? "").trim();
  const title = String(req.query?.title ?? "").trim();
  const locale = String(req.query?.locale ?? "en").toLowerCase();
  const it = isItalian(locale);

  if (!mediaType || !/^\d+$/.test(tmdbId)) {
    return {
      status: 400,
      body: {
        error: {
          code: "VALIDATION_ERROR",
          message: "Valid mediaType ('movie' or 'tv') and numeric tmdbId are required.",
        },
      },
    };
  }

  if (!ctx.tmdb || !ctx.tmdb.isConfigured()) {
    return {
      status: 200,
      body: {
        cardTitle: it ? "Prima di iniziare" : "Before You Watch",
        cardSubtitle: it
          ? "Configura TMDB_API_KEY sul server Oryven per abilitare questa scheda."
          : "Configure TMDB_API_KEY on the Oryven server to enable this card.",
        headlineTitle: it ? "TMDB non configurato" : "TMDB not configured",
        headlineMessage: it
          ? "L'amministratore dell'istanza deve configurare TMDB_API_KEY."
          : "The instance administrator needs to configure TMDB_API_KEY.",
        fact1Label: it ? "Stato" : "Status",
        fact1Value: "—",
        fact2Label: it ? "Durata" : "Runtime",
        fact2Value: "—",
        fact3Label: it ? "Classificazione" : "Rating",
        fact3Value: "—",
        fact4Label: it ? "Note" : "Notes",
        fact4Value: "—",
        warnings: [],
        warningsEmptyText: it ? "Nessun dato disponibile." : "No data available.",
      },
    };
  }

  const userPrefs = await readUserPrefs(ctx);
  const userRegion =
    typeof userPrefs.region === "string" && /^[A-Z]{2}$/.test(userPrefs.region)
      ? userPrefs.region
      : "";
  const rawRegion = String(req.query?.region ?? userRegion ?? ctx.config?.defaultRegion ?? "")
    .trim()
    .toUpperCase();
  const region = /^[A-Z]{2}$/.test(rawRegion)
    ? rawRegion
    : /^[A-Z]{2}$/.test(String(ctx.config?.defaultRegion ?? "").trim().toUpperCase())
      ? String(ctx.config?.defaultRegion ?? "").trim().toUpperCase()
      : it
        ? "IT"
        : "US";

  const ddtdApiKey = await resolveDdtdApiKey(ctx);
  const ddtdEnabled = ddtdApiKey.length > 0;
  const showWarnings = typeof userPrefs.showWarnings === "boolean" ? userPrefs.showWarnings : true;
  const category = typeof userPrefs.category === "string" ? userPrefs.category : "all";
  const minYesVotes = Math.max(1, Number(ctx.config?.ddtdMinYesVotes ?? 3) || 3);
  const defaultMaxWarnings = Math.min(12, Math.max(1, Number(ctx.config?.ddtdMaxWarnings ?? 6) || 6));
  const maxWarnings =
    Number.isFinite(Number(userPrefs.maxWarnings)) && Number(userPrefs.maxWarnings) >= 1
      ? Math.min(12, Math.round(Number(userPrefs.maxWarnings)))
      : defaultMaxWarnings;

  // 1. Global shared cache for raw TMDB data
  const tmdbCacheKey = `byw:tmdb:v1:${mediaType}:${tmdbId}`;
  let tmdbData = await readGlobalCache(ctx, tmdbCacheKey);
  if (!tmdbData) {
    const appendParams =
      mediaType === "movie"
        ? "keywords,release_dates,external_ids"
        : "keywords,content_ratings,external_ids";
    try {
      tmdbData = await ctx.tmdb.get(`/${mediaType}/${tmdbId}`, {
        append_to_response: appendParams,
      });
      if (tmdbData && typeof tmdbData === "object") {
        await writeGlobalCache(ctx, tmdbCacheKey, tmdbData);
      }
    } catch {
      return {
        status: 200,
        body: {
          cardTitle: it ? "Prima di iniziare" : "Before You Watch",
          cardSubtitle: it
            ? "Impossibile recuperare i dettagli da TMDB in questo momento."
            : "Could not load details from TMDB right now.",
          headlineTitle: it ? "Dati temporaneamente non disponibili" : "Temporarily unavailable",
          headlineMessage: it ? "Riprova più tardi." : "Please try again later.",
          fact1Label: "—",
          fact1Value: "—",
          fact2Label: "—",
          fact2Value: "—",
          fact3Label: "—",
          fact3Value: "—",
          fact4Label: "—",
          fact4Value: "—",
          warnings: [],
          warningsEmptyText: "",
        },
      };
    }
  }

  const brief =
    mediaType === "movie"
      ? buildMovieBrief(tmdbData ?? {}, region, it)
      : buildTvBrief(tmdbData ?? {}, region, it);

  // 2. Global shared cache for raw DoesTheDogDie topics (only fetched when admin configured ddtdApiKey)
  let warnings = [];
  let warningsEmptyText = "";

  if (!showWarnings) {
    warnings = [];
    warningsEmptyText = it
      ? "Avvisi contenuto nascosti dalle tue preferenze personali."
      : "Content warnings hidden by your personal preferences.";
  } else if (!ddtdEnabled) {
    warnings = [];
    warningsEmptyText = it
      ? "Avvisi contenuto opzionali non attivi (l'admin può configurare una chiave DoesTheDogDie nelle impostazioni plugin)."
      : "Optional content warnings not enabled (an instance admin can configure a DoesTheDogDie API key in plugin settings).";
  } else {
    const ddtdCacheKey = `byw:ddtd:v2:${mediaType}:${tmdbId}`;
    let rawTopics = await readGlobalCache(ctx, ddtdCacheKey);
    let ddtdErrorReason = null;
    if (!Array.isArray(rawTopics)) {
      const httpFetch =
        typeof ctx.fetch === "function"
          ? ctx.fetch.bind(ctx)
          : ctx.http?.fetch ?? globalThis.fetch.bind(globalThis);
      const candidateTitles = [
        tmdbData?.original_title,
        tmdbData?.original_name,
        tmdbData?.title,
        tmdbData?.name,
        title,
      ];
      const fetched = await fetchRawDdtdTopics(httpFetch, ddtdApiKey, brief.imdbId, candidateTitles);
      rawTopics = fetched.topics;
      ddtdErrorReason = fetched.errorReason;
      if (fetched.ok) {
        await writeGlobalCache(ctx, ddtdCacheKey, rawTopics);
      }
    }

    warnings = filterWarningsForUser(rawTopics, {
      category,
      minYesVotes,
      maxWarnings,
      it,
    });

    if (warnings.length > 0) {
      warningsEmptyText = "";
    } else if (ddtdErrorReason === "invalid_key") {
      warningsEmptyText = it
        ? "Chiave API DoesTheDogDie rifiutata (401/403). Verifica la chiave in Admin → Plugin → Before You Watch."
        : "DoesTheDogDie API key was rejected (401/403). Check the key in Admin → Plugins → Before You Watch.";
    } else if (ddtdErrorReason === "rate_limited") {
      warningsEmptyText = it
        ? "Limite richieste DoesTheDogDie raggiunto temporaneamente (429)."
        : "DoesTheDogDie rate limit reached temporarily (429).";
    } else if (ddtdErrorReason === "missing_permission") {
      warningsEmptyText = it
        ? "Permesso 'network.fetch' non approvato per questo plugin (controlla Admin → Plugin)."
        : "Plugin permission 'network.fetch' is not approved (check Admin → Plugins).";
    } else if (ddtdErrorReason) {
      warningsEmptyText = it
        ? `Impossibile contattare DoesTheDogDie al momento (${ddtdErrorReason}).`
        : `Could not reach DoesTheDogDie right now (${ddtdErrorReason}).`;
    } else if (category !== "all") {
      warningsEmptyText = it
        ? "Nessun avviso rilevante nella categoria selezionata nelle tue preferenze."
        : "No major warnings found for your selected preference category.";
    } else {
      warningsEmptyText = it
        ? "Nessun avviso contenuto rilevante segnalato su DoesTheDogDie."
        : "No major content warnings reported on DoesTheDogDie.";
    }
  }

  return {
    status: 200,
    headers: {
      "Cache-Control": "private, max-age=300",
    },
    body: {
      cardTitle: brief.cardTitle,
      cardSubtitle: brief.cardSubtitle,
      headlineTitle: brief.headlineTitle,
      headlineMessage: brief.headlineMessage,
      fact1Label: brief.fact1Label,
      fact1Value: brief.fact1Value,
      fact2Label: brief.fact2Label,
      fact2Value: brief.fact2Value,
      fact3Label: brief.fact3Label,
      fact3Value: brief.fact3Value,
      fact4Label: brief.fact4Label,
      fact4Value: brief.fact4Value,
      warnings,
      warningsEmptyText,
    },
  };
}

export default handler;
