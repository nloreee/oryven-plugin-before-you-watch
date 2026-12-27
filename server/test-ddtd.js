async function resolveDdtdApiKey(ctx) {
  if (typeof ctx.getSecret === "function") {
    try {
      const secret = await ctx.getSecret("ddtdApiKey");
      if (typeof secret === "string" && secret.trim().length > 0) {
        return secret.trim();
      }
    } catch {
      // ignore
    }
  }
  return String(ctx.config?.ddtdApiKey ?? "").trim();
}

/**
 * Admin-only diagnostic route: POST /api/v1/p/oryven-plugin-before-you-watch/test-ddtd
 * Verifies the stored DoesTheDogDie API key and network.fetch permission live.
 */
export async function handler(_req, ctx) {
  const apiKey = await resolveDdtdApiKey(ctx);
  if (!apiKey) {
    return {
      status: 400,
      body: {
        error: {
          code: "VALIDATION_ERROR",
          message:
            "No DoesTheDogDie API key is currently saved. Enter the key and click Save Settings first.",
        },
      },
    };
  }

  const httpFetch =
    typeof ctx.fetch === "function" ? ctx.fetch.bind(ctx) : globalThis.fetch.bind(globalThis);

  try {
    const res = await httpFetch("https://www.doesthedogdie.com/dddsearch?imdb=tt2911666", {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-API-KEY": apiKey,
        "User-Agent": "Oryven-BeforeYouWatch/1.1",
      },
    });
    if (res.status === 401 || res.status === 403) {
      return {
        status: 400,
        body: {
          error: {
            code: "UNAUTHORIZED",
            message: `DoesTheDogDie rejected the API key (HTTP ${res.status}). Check that you copied the full key from doesthedogdie.com/profile.`,
          },
        },
      };
    }
    if (!res.ok) {
      return {
        status: 502,
        body: {
          error: {
            code: "UPSTREAM_ERROR",
            message: `DoesTheDogDie returned HTTP ${res.status}.`,
          },
        },
      };
    }
    const json = await res.json();
    const count = Array.isArray(json?.items) ? json.items.length : 0;
    return {
      status: 200,
      body: {
        ok: true,
        message: `Connected to DoesTheDogDie successfully (test query matched ${count} item${count === 1 ? "" : "s"}).`,
      },
    };
  } catch (err) {
    return {
      status: 502,
      body: {
        error: {
          code: "UPSTREAM_ERROR",
          message:
            err instanceof Error
              ? `Request failed: ${err.message}`
              : "Failed to reach doesthedogdie.com",
        },
      },
    };
  }
}

export default handler;
