import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createPresenceServer } from "./server.mjs";

const client = new Client({ name: "archive-tests", version: "1" });
const server = createPresenceServer();
const articles = [
  ["blockchain", "Blockchain roundup", "Markets", 2],
  ["ai", "Artificial intelligence", "Software", 3],
  ["eth", "Ethereum’s next step", "Governance", 4],
  ["security", "Blockchain security", "Security", 5],
  ["fund", "Exchange-traded funds", "ETF", 1],
].map(([slug, title, searchTopics, publishedAt]) => ({
  url: "/articles/2026-01-02_" + slug + "/", title, searchTopics, publishedAt,
  date: "2026-01-02", author: "Ren Wu", category: slug === "ai" ? "technology" : "crypto",
}));
articles.push({ ...articles[2], url: "/articles/2026-01-03_short/", editionOf: articles[2].url, publishedAt: 6 });
const original = globalThis.fetch;
before(async () => {
  globalThis.fetch = async (url) => {
    const path = new URL(url).pathname;
    if (path === "/assets/js/news-data.js") return new Response("window.PRESENCE_NEWS = " + JSON.stringify(articles) + ";");
    if (path === "/assets/data/article-redirects.json") return Response.json({"/articles/2026-01-01_old/": articles[2].url});
    if (path === articles[2].url) return new Response('<article><div class="article__body"><p>First.</p><p>Second.</p></div></article>');
    if (path === articles.at(-1).url) return new Response('<article><div class="article__body"><p>Brief edition.</p></div></article>');
    throw new Error("Unexpected request");
  };
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(a), server.connect(b)]);
});
after(async () => {
  globalThis.fetch = original;
  await Promise.all([client.close(), server.close()]);
});

async function call(name, args) {
  const result = await client.callTool({ name, arguments: args });
  assert.ok(!result.isError, result.content[0].text);
  return JSON.parse(result.content[0].text);
}

test("abbreviations and dotted initials do not match substrings", async () => {
  for (const [query, expected] of [["AI", 1], ["A.I.", 1], ["SEC", 0], ["ETH", 1], ["ETF", 1], ["...", 0]]) {
    assert.equal((await call("search_articles", { query })).total, expected, query);
  }
});

test("topics, authors, punctuation and section filters match the archive", async () => {
  const results = await call("search_articles", { query: "Ren Wu Ethereum's governance" });
  assert.equal(results.total, 1);
  assert.equal(results.articles[0].id, "2026-01-02_eth");
  assert.equal((await call("search_articles", { query: "AI", topic: "crypto" })).total, 0);
});

test("sort by release time within an edition and keep index fields private", async () => {
  const { articles: latest } = await call("list_recent_articles", { limit: 2 });
  assert.deepEqual(latest.map(x => x.id), ["2026-01-02_security", "2026-01-02_eth"]);
  assert.ok(!("searchText" in latest[0]));
});

test("additional editions stay readable via a direct link without duplicating search or recent stories", async () => {
  const result = await call("get_article", { article: "2026-01-03_short" });
  assert.equal(result.text, "Brief edition.");
  assert.equal((await call("search_articles", { query: "governance" })).total, 1);
  assert.equal((await call("list_recent_articles", { limit: 20 })).articles.length, 5);
});

test("legacy links resolve to the original text and canonical URL", async () => {
  const result = await call("get_article", { article: "https://presence.news/articles/2026-01-01_old.html#section" });
  assert.equal(result.url, "https://presence.news" + articles[2].url);
  assert.equal(result.text, "First.\n\nSecond.");
});
