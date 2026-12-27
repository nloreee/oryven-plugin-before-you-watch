const MEMORY_CACHE = new Map();
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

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

async function fetchDdtdWarnings(httpFetch, apiKey, imdbId, title, minYesVotes, maxWarnings, it) {
  const cleanKey = String(apiKey || "").trim();
  if (!cleanKey) {
    return {
      enabled: false,
      items: [],
    };
  }

  const headers = {
    Accept: "application/json",
    "X-API-KEY": cleanKey,
  };

  try {
    const queryParam = imdbId
      ? `imdb=${encodeURIComponent(imdbId)}`
      : title
        ? `q=${encodeURIComponent(title)}`
        : null;
    if (!queryParam) {
      return { enabled: true, items: [] };
    }

    const searchRes = await httpFetch(`https://www.doesthedogdie.com/dddsearch?${queryParam}`, {
      method: "GET",
      headers,
    });
    if (!searchRes.ok) {
      return { enabled: true, items: [] };
    }
    const searchJson = await searchRes.json();
    const firstMatch = Array.isArray(searchJson?.items) ? searchJson.items[0] : null;
    const ddtdId = firstMatch?.id;
    if (!ddtdId) {
      return { enabled: true, items: [] };
    }

    const detailRes = await httpFetch(
      `https://www.doesthedogdie.com/media/${encodeURIComponent(String(ddtdId))}`,
      { method: "GET", headers },
    );
    if (!detailRes.ok) {
      return { enabled: true, items: [] };
    }
    const detailJson = await detailRes.json();
    const topicStats = Array.isArray(detailJson?.topicItemStats)
      ? detailJson.topicItemStats
      : [];

    const filtered = topicStats
      .map((entry) => {
        const yesSum = Number(entry?.yesSum ?? 0);
        const noSum = Number(entry?.noSum ?? 0);
        const topicName = String(
          entry?.topic?.doesName || entry?.topic?.name || entry?.topic?.smmwDescription || "",
        ).trim();
        return {
          yesSum,
          noSum,
          score: yesSum - noSum,
          topicName,
        };
      })
      .filter((entry) => entry.topicName.length > 0 && entry.yesSum >= minYesVotes && entry.yesSum > entry.noSum)
      .sort((a, b) => b.score - a.score)
      .slice(0, maxWarnings)
      .map((entry) => ({
        title: entry.topicName,
        subtitle: it
          ? `Segnalato dalla community (${entry.yesSum} sì / ${entry.noSum} no)`
          : `Community reported (${entry.yesSum} yes / ${entry.noSum} no)`,
        badge: `${entry.yesSum} ${it ? "sì" : "yes"}`,
      }));

    return {
      enabled: true,
      items: filtered,
    };
  } catch {
    return { enabled: true, items: [] };
  }
}

async function readCache(ctx, key) {
  const now = Date.now();
  const mem = MEMORY_CACHE.get(key);
  if (mem && mem.expiresAt > now) {
    return mem.value;
  }
  if (ctx.storage?.get) {
    try {
      const stored = await ctx.storage.get(key);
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

async function writeCache(ctx, key, value) {
  const record = { value, expiresAt: Date.now() + CACHE_TTL_MS };
  if (MEMORY_CACHE.size > 500) {
    MEMORY_CACHE.clear();
  }
  MEMORY_CACHE.set(key, record);
  if (ctx.storage?.set) {
    try {
      await ctx.storage.set(key, record);
    } catch {
      // Ignore storage write failure
    }
  }
}

/**
 * Oryven Plugin API route handler: GET /api/v1/p/oryven-plugin-before-you-watch/insights
 * - Uses Oryven's mediated ctx.tmdb.get() (server-side TMDB_API_KEY)
 * - Uses admin-managed ctx.config.ddtdApiKey (never exposed to clients)
 */
export async function handler(req, ctx) {
  const rawType = String(req.query?.mediaType ?? "").trim().toLowerCase();
  const mediaType =
    rawType === "tv" || rawType === "tv_show" ? "tv" : rawType === "movie" ? "movie" : null;
  const tmdbId = String(req.query?.tmdbId ?? "").trim();
  const title = String(req.query?.title ?? "").trim();
  const locale = String(req.query?.locale ?? "en").toLowerCase();
  const it = isItalian(locale);

  const rawRegion = String(req.query?.region ?? ctx.config?.defaultRegion ?? "")
    .trim()
    .toUpperCase();
  const region = /^[A-Z]{2}$/.test(rawRegion) ? rawRegion : it ? "IT" : "US";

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

  const ddtdApiKey = String(ctx.config?.ddtdApiKey ?? "").trim();
  const minYesVotes = Math.max(1, Number(ctx.config?.ddtdMinYesVotes ?? 3) || 3);
  const maxWarnings = Math.min(12, Math.max(1, Number(ctx.config?.ddtdMaxWarnings ?? 6) || 6));

  const cacheKey = `byw:v1:${mediaType}:${tmdbId}:${region}:${it ? "it" : "en"}:${ddtdApiKey ? "ddtd" : "nodddd"}:${minYesVotes}:${maxWarnings}`;
  const cached = await readCache(ctx, cacheKey);
  if (cached) {
    return {
      status: 200,
      headers: { "Cache-Control": "private, max-age=1800" },
      body: cached,
    };
  }

  const appendParams =
    mediaType === "movie"
      ? "keywords,release_dates,external_ids"
      : "keywords,content_ratings,external_ids";

  let tmdbData;
  try {
    tmdbData = await ctx.tmdb.get(`/${mediaType}/${tmdbId}`, {
      append_to_response: appendParams,
    });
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

  const brief =
    mediaType === "movie"
      ? buildMovieBrief(tmdbData ?? {}, region, it)
      : buildTvBrief(tmdbData ?? {}, region, it);

  const httpFetch = ctx.http?.fetch ?? globalThis.fetch.bind(globalThis);
  const ddtd = await fetchDdtdWarnings(
    httpFetch,
    ddtdApiKey,
    brief.imdbId,
    title || tmdbData?.title || tmdbData?.name || "",
    minYesVotes,
    maxWarnings,
    it,
  );

  const payload = {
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
    warnings: ddtd.items,
    warningsEmptyText:
      ddtd.items.length > 0
        ? ""
        : ddtd.enabled
          ? it
            ? "Nessun avviso contenuto rilevante segnalato su DoesTheDogDie."
            : "No major content warnings reported on DoesTheDogDie."
          : it
            ? "Avvisi contenuto opzionali non attivi (l'admin può configurare una chiave DoesTheDogDie nelle impostazioni plugin)."
            : "Optional content warnings not enabled (an instance admin can configure a DoesTheDogDie API key in plugin settings).",
  };

  await writeCache(ctx, cacheKey, payload);

  return {
    status: 200,
    headers: {
      "Cache-Control": "private, max-age=1800",
    },
    body: payload,
  };
}

export default handler;
