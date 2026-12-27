const PREFS_KEY = "prefs:v1";

const VALID_CATEGORIES = new Set([
  "all",
  "animals",
  "violence",
  "medical_phobias",
  "flashing_sensory",
  "mental_health",
]);

const VALID_REGIONS = new Set(["auto", "IT", "US", "GB", "DE", "FR", "ES", "CA", "JP"]);

function categoryLabel(cat, it) {
  switch (cat) {
    case "animals":
      return it ? "Solo animali" : "Animals only";
    case "violence":
      return it ? "Violenza e gore" : "Violence & gore";
    case "medical_phobias":
      return it ? "Fobie e temi medici" : "Medical & phobias";
    case "flashing_sensory":
      return it ? "Luci lampeggianti e sensoriali" : "Flashing lights & sensory";
    case "mental_health":
      return it ? "Salute mentale e abusi" : "Mental health & abuse";
    default:
      return it ? "Tutti gli avvisi principali" : "All top warnings";
  }
}

function normalizePrefs(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const showWarnings = typeof src.showWarnings === "boolean" ? src.showWarnings : true;
  const category = VALID_CATEGORIES.has(String(src.category || "")) ? String(src.category) : "all";
  const region = VALID_REGIONS.has(String(src.region || "")) ? String(src.region) : "auto";
  const parsedMax = Number(src.maxWarnings);
  const maxWarnings =
    Number.isFinite(parsedMax) && parsedMax >= 1 && parsedMax <= 12 ? Math.round(parsedMax) : null;
  return { showWarnings, category, region, maxWarnings };
}

async function hasInstanceDdtdKey(ctx) {
  if (typeof ctx.getSecret === "function") {
    try {
      const secret = await ctx.getSecret("ddtdApiKey");
      if (typeof secret === "string" && secret.trim().length > 0) {
        return true;
      }
    } catch {
      // ignore
    }
  }
  return Boolean(String(ctx.config?.ddtdApiKey ?? "").trim());
}

async function formatSummary(prefs, ctx, it) {
  const instanceHasDdtd = await hasInstanceDdtdKey(ctx);
  const defaultRegion = String(ctx.config?.defaultRegion ?? "").trim() || (it ? "IT" : "US");
  const defaultMax = Math.min(12, Math.max(1, Number(ctx.config?.ddtdMaxWarnings ?? 6) || 6));

  return {
    ...prefs,
    instanceDdtdStatus: instanceHasDdtd
      ? it
        ? "Attivo (chiave gestita dall'amministratore)"
        : "Enabled (API key managed by instance admin)"
      : it
        ? "Non configurato dall'amministratore dell'istanza"
        : "Not configured by the instance administrator",
    currentShowWarnings: prefs.showWarnings
      ? it
        ? "Sì (visibili)"
        : "Yes (shown)"
      : it
        ? "No (nascosti per il tuo account)"
        : "No (hidden for your account)",
    currentCategory: categoryLabel(prefs.category, it),
    currentRegion:
      prefs.region === "auto"
        ? it
          ? `Predefinita istanza (${defaultRegion})`
          : `Instance default (${defaultRegion})`
        : prefs.region,
    currentMaxWarnings: String(prefs.maxWarnings ?? defaultMax),
  };
}

/**
 * Per-user preferences handler: GET / POST /api/v1/p/oryven-plugin-before-you-watch/preferences
 * Stored in user-scoped plugin KV (`ctx.storage` with scope `"user"`).
 */
export async function handler(req, ctx) {
  const locale = String(req.query?.locale ?? "en").toLowerCase();
  const it = locale.startsWith("it");

  let existing = {};
  if (ctx.storage?.get) {
    try {
      const stored = await ctx.storage.get(PREFS_KEY, "user");
      if (stored && typeof stored === "object") {
        existing = stored;
      }
    } catch {
      // Ignore storage error
    }
  }

  if (String(req.method || "GET").toUpperCase() === "POST") {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const merged = {
      ...normalizePrefs(existing),
    };

    if (typeof body.showWarnings === "boolean") {
      merged.showWarnings = body.showWarnings;
    } else if (body.showWarnings === "true" || body.showWarnings === "false") {
      merged.showWarnings = body.showWarnings === "true";
    }
    if (typeof body.category === "string" && VALID_CATEGORIES.has(body.category)) {
      merged.category = body.category;
    }
    if (typeof body.region === "string" && VALID_REGIONS.has(body.region)) {
      merged.region = body.region;
    }
    if (body.maxWarnings !== undefined && body.maxWarnings !== "") {
      const n = Number(body.maxWarnings);
      if (Number.isFinite(n) && n >= 1 && n <= 12) {
        merged.maxWarnings = Math.round(n);
      }
    }

    if (ctx.storage?.set) {
      await ctx.storage.set(PREFS_KEY, merged, "user");
    }

    return {
      status: 200,
      body: await formatSummary(merged, ctx, it),
    };
  }

  return {
    status: 200,
    body: await formatSummary(normalizePrefs(existing), ctx, it),
  };
}

export default handler;
