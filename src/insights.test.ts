import { describe, expect, it } from "bun:test";
// @ts-expect-error -- JS handler module loaded directly by Oryven runtime
import { handler } from "../server/insights.js";

function createMemoryStorage() {
  const map = new Map<string, unknown>();
  return {
    map,
    async get(key: string) {
      return map.get(key) ?? null;
    },
    async set(key: string, value: unknown) {
      map.set(key, value);
    },
  };
}

describe("oryven-plugin-before-you-watch handler", () => {
  it("returns 400 for invalid mediaType or tmdbId", async () => {
    const res = await handler(
      { query: { mediaType: "book", tmdbId: "abc" } },
      { tmdb: { isConfigured: () => true }, config: {} },
    );
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("extracts movie post-credits stingers, certification, runtime, and collection in Italian", async () => {
    const storage = createMemoryStorage();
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
    // No external DoesTheDogDie calls when admin did not configure an API key
    expect(httpCalls).toBe(0);
    expect(storage.map.size).toBe(1);
  });

  it("flags canceled TV shows and computes estimated total watch time", async () => {
    const storage = createMemoryStorage();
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

  it("fetches spoiler-free content warnings server-side when admin configures ddtdApiKey", async () => {
    const storage = createMemoryStorage();
    const seenHeaders: Array<Record<string, string>> = [];

    const res = await handler(
      { query: { mediaType: "movie", tmdbId: "555555", locale: "en", title: "John Wick" } },
      {
        config: {
          defaultRegion: "US",
          ddtdApiKey: "secret-admin-key-123",
          ddtdMinYesVotes: 5,
          ddtdMaxWarnings: 2,
        },
        storage,
        tmdb: {
          isConfigured: () => true,
          get: async () => ({
            title: "John Wick",
            runtime: 101,
            keywords: { keywords: [] },
            release_dates: { results: [] },
            external_ids: { imdb_id: "tt2911666" },
          }),
        },
        http: {
          fetch: async (url: string, init?: { headers?: Record<string, string> }) => {
            if (init?.headers) seenHeaders.push(init.headers);
            if (url.includes("/dddsearch")) {
              return new Response(JSON.stringify({ items: [{ id: 12345 }] }), { status: 200 });
            }
            return new Response(
              JSON.stringify({
                topicItemStats: [
                  { yesSum: 120, noSum: 2, topic: { doesName: "A dog dies" } },
                  { yesSum: 45, noSum: 5, topic: { doesName: "Gun violence" } },
                  { yesSum: 2, noSum: 1, topic: { doesName: "Below threshold" } },
                  { yesSum: 10, noSum: 20, topic: { doesName: "Mostly no" } },
                ],
              }),
              { status: 200 },
            );
          },
        },
      },
    );

    expect(res.status).toBe(200);
    expect(seenHeaders.length).toBe(2);
    expect(seenHeaders[0]?.["X-API-KEY"]).toBe("secret-admin-key-123");
    // API key is never leaked in response body
    expect(JSON.stringify(res.body)).not.toContain("secret-admin-key-123");
    expect(res.body.warnings).toHaveLength(2);
    expect(res.body.warnings[0]?.title).toBe("A dog dies");
    expect(res.body.warnings[1]?.title).toBe("Gun violence");
  });
});
