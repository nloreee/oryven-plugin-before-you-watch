import { describe, expect, it } from "bun:test";
// @ts-expect-error -- JS handler module loaded directly by Oryven runtime
import { handler } from "../server/insights.js";
// @ts-expect-error -- JS handler module loaded directly by Oryven runtime
import { handler as prefsHandler } from "../server/preferences.js";

function createScopedStorage(userId = "user-a") {
  const globalMap = new Map<string, unknown>();
  const userMaps = new Map<string, Map<string, unknown>>();
  let activeUser = userId;

  const getMap = (scope?: "global" | "user") => {
    if (scope === "user") {
      let m = userMaps.get(activeUser);
      if (!m) {
        m = new Map<string, unknown>();
        userMaps.set(activeUser, m);
      }
      return m;
    }
    return globalMap;
  };

  return {
    globalMap,
    setUser(nextUser: string) {
      activeUser = nextUser;
    },
    async get(key: string, scope?: "global" | "user") {
      return getMap(scope).get(key) ?? null;
    },
    async set(key: string, value: unknown, scope?: "global" | "user") {
      getMap(scope).set(key, value);
    },
  };
}

describe("oryven-plugin-before-you-watch hybrid model", () => {
  it("returns 400 for invalid mediaType or tmdbId", async () => {
    const res = await handler(
      { query: { mediaType: "book", tmdbId: "abc" } },
      { tmdb: { isConfigured: () => true }, config: {} },
    );
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("extracts movie post-credits stingers, certification, runtime, and collection in Italian", async () => {
    const storage = createScopedStorage("alice");
    let httpCalls = 0;

    const res = await handler(
      { query: { mediaType: "movie", tmdbId: "693134", locale: "it", title: "Dune: Part Two" } },
      {
        config: { defaultRegion: "IT" },
        storage,
        http: {
          fetch: async () => {
            httpCalls += 1;
            return new Response("{}", { status: 200 });
          },
        },
        tmdb: {
          isConfigured: () => true,
          get: async () => ({
            title: "Dune: Part Two",
            runtime: 166,
            belongs_to_collection: { name: "Dune Collection" },
            keywords: {
              keywords: [{ name: "aftercreditsstinger" }, { name: "duringcreditsstinger" }],
            },
            release_dates: {
              results: [
                {
                  iso_3166_1: "IT",
                  release_dates: [{ certification: "T" }],
                },
              ],
            },
            external_ids: { imdb_id: "tt15239678" },
          }),
        },
      },
    );

    expect(res.status).toBe(200);
    expect(res.body.cardTitle).toBe("Prima di iniziare");
    expect(res.body.headlineTitle).toBe("Resta fino alla fine dei titoli");
    expect(res.body.fact1Value).toContain("mid-credits e post-credits");
    expect(res.body.fact2Value).toBe("2h 46m");
    expect(res.body.fact3Value).toBe("T (IT)");
    expect(res.body.fact4Value).toBe("Dune Collection");
    expect(httpCalls).toBe(0);
    expect(storage.globalMap.size).toBe(1);
  });

  it("flags canceled TV shows and computes estimated total watch time", async () => {
    const storage = createScopedStorage("alice");
    const res = await handler(
      { query: { mediaType: "tv", tmdbId: "999999", locale: "en" } },
      {
        config: { defaultRegion: "US" },
        storage,
        tmdb: {
          isConfigured: () => true,
          get: async () => ({
            name: "Short Lived Show",
            status: "Canceled",
            type: "Scripted",
            number_of_seasons: 2,
            number_of_episodes: 18,
            episode_run_time: [50],
            content_ratings: {
              results: [{ iso_3166_1: "US", rating: "TV-MA" }],
            },
            external_ids: { imdb_id: "tt0000001" },
          }),
        },
      },
    );

    expect(res.status).toBe(200);
    expect(res.body.headlineTitle).toBe("Canceled series");
    expect(res.body.fact1Value).toBe("Canceled");
    expect(res.body.fact2Value).toBe("~15h (18 ep · ~50m)");
    expect(res.body.fact3Value).toBe("2 / 18");
    expect(res.body.fact4Value).toBe("TV-MA (US)");
  });

  it("shares global API cache across users while applying per-user warning filters and hide toggle", async () => {
    const storage = createScopedStorage("alice");
    let tmdbCalls = 0;
    let ddtdCalls = 0;

    const sharedCtx = {
      config: {
        defaultRegion: "US",
        ddtdMinYesVotes: 5,
        ddtdMaxWarnings: 6,
      },
      async getSecret(key: string) {
        return key === "ddtdApiKey" ? "secret-admin-key-123" : null;
      },
      storage,
      tmdb: {
        isConfigured: () => true,
        get: async () => {
          tmdbCalls += 1;
          return {
            title: "John Wick",
            runtime: 101,
            keywords: { keywords: [] },
            release_dates: { results: [] },
            external_ids: { imdb_id: "tt2911666" },
          };
        },
      },
      fetch: async (url: string) => {
        ddtdCalls += 1;
        if (url.includes("/dddsearch")) {
          return new Response(JSON.stringify({ items: [{ id: 12345 }] }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            topicItemStats: [
              { yesSum: 120, noSum: 2, topic: { doesName: "A dog dies" } },
              { yesSum: 45, noSum: 5, topic: { doesName: "Gun violence" } },
              { yesSum: 30, noSum: 2, topic: { doesName: "Flashing lights" } },
            ],
          }),
          { status: 200 },
        );
      },
    };

    // Alice saves preference: animals only
    const saveAlice = await prefsHandler(
      { method: "POST", query: { locale: "en" }, body: { category: "animals", showWarnings: "true" } },
      sharedCtx,
    );
    expect(saveAlice.status).toBe(200);
    expect(saveAlice.body.category).toBe("animals");

    const aliceRes = await handler(
      { query: { mediaType: "movie", tmdbId: "555555", locale: "en", title: "John Wick" } },
      sharedCtx,
    );
    expect(aliceRes.status).toBe(200);
    expect(aliceRes.body.warnings).toHaveLength(1);
    expect(aliceRes.body.warnings[0]?.title).toBe("A dog dies");
    expect(tmdbCalls).toBe(1);
    expect(ddtdCalls).toBe(2);

    // Bob hides warnings on his account -> reuses global TMDB cache (0 extra TMDB or DDD calls)
    storage.setUser("bob");
    await prefsHandler(
      { method: "POST", query: { locale: "en" }, body: { showWarnings: "false" } },
      sharedCtx,
    );
    const bobRes = await handler(
      { query: { mediaType: "movie", tmdbId: "555555", locale: "en", title: "John Wick" } },
      sharedCtx,
    );
    expect(bobRes.status).toBe(200);
    expect(bobRes.body.warnings).toHaveLength(0);
    expect(bobRes.body.warningsEmptyText).toContain("hidden");
    expect(tmdbCalls).toBe(1);
    expect(ddtdCalls).toBe(2);

    // Charlie keeps default "all" -> reuses BOTH global TMDB and global DDD cache (still 0 extra calls!)
    storage.setUser("charlie");
    const charlieRes = await handler(
      { query: { mediaType: "movie", tmdbId: "555555", locale: "en", title: "John Wick" } },
      sharedCtx,
    );
    expect(charlieRes.status).toBe(200);
    expect(charlieRes.body.warnings).toHaveLength(3);
    expect(tmdbCalls).toBe(1);
    expect(ddtdCalls).toBe(2);
    expect(JSON.stringify(charlieRes.body)).not.toContain("secret-admin-key-123");
  });
});
