// The public site and the archive connector use the same search vocabulary.
(() => {
  "use strict";

  const normalize = (value) => String(value || "").toLowerCase().normalize("NFD")
    .replace(/\p{M}/gu, "").replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  // Match short abbreviations as words. For example, "AI" also occurs inside "blockchain".
  const abbreviations = new Map([
    ["ai", ["artificial intelligence"]],
    ["etf", ["etfs", "exchange traded fund", "exchange traded funds"]],
    ["ipo", ["ipos", "initial public offering", "initial public offerings"]],
    ["btc", ["bitcoin", "bitcoins"]],
    ["eth", ["ethereum", "ether"]],
    ["sol", ["solana"]],
    ["nft", ["nfts", "non fungible token", "non fungible tokens"]],
    ["defi", ["decentralized finance"]],
    ["dao", ["daos", "decentralized autonomous organization"]],
    ["llm", ["llms", "large language model", "large language models"]],
    ["us", ["united states"]],
    ["uk", ["united kingdom"]],
    ["eu", ["european union"]],
    ["sec", ["securities and exchange commission"]]
  ]);
  const normalizeSearch = (text) => normalize(text.normalize("NFKC")
    .replace(/['’]s\b/gi, "").replace(/\bc\+\+/gi, "cplusplus").replace(/\bc#/gi, "csharp"));
  const storySearchText = (item) => normalizeSearch(
    [item.title, item.author, item.editor, item.summary, item.category, item.type, item.searchTopics].join(" ")
  );
  const plurals = new Map([...abbreviations].filter(([term, aliases]) => aliases.includes(term + "s"))
    .map(([term]) => [term + "s", term]));
  // A dotted initialism is one search term, not several one-letter substrings.
  const searchTerms = (value) => {
    const query = value.replace(/\b(?:[a-z]\.)+[a-z]\b\.?/gi, (match) => {
      const term = match.replaceAll(".", "").toLowerCase();
      return abbreviations.has(term) ? term : match;
    });
    const terms = normalizeSearch(query).split(" ").filter(Boolean).map(term => plurals.get(term) || term);
    // Only an empty field should match every story.
    return terms.length || !query.trim() ? terms : [query.trim()];
  };
  const matchesTerm = (text, term) => {
    const aliases = abbreviations.get(term);
    if (!aliases) return text.includes(term);
    const words = " " + text + " ";
    return words.includes(" " + term + " ") || words.includes(" " + term.split("").join(" ") + " ") ||
      aliases.some((alias) => words.includes(" " + alias + " "));
  };
  const matchesTerms = (item, terms) => terms.every((term) => matchesTerm(item.searchText, term));

  // Resolve the small metadata set immediately. Search the body index only
  // for words still missing from a story, preserving mixed-field queries.
  const textLookup = ({ urls, terms }) => {
    const words = new Map(terms);
    const cache = new Map();
    return (term) => {
      if (cache.has(term)) return cache.get(term);
      const found = new Set();
      if (abbreviations.has(term)) {
        for (const id of words.get("@" + term) || []) found.add(urls[id]);
      } else {
        for (const [word, ids] of words) {
          if (!word.startsWith("@") && word.includes(term)) {
            for (const id of ids) found.add(urls[id]);
          }
        }
      }
      if (cache.size >= 24) cache.delete(cache.keys().next().value);
      cache.set(term, found);
      return found;
    };
  };
  const terms = Object.freeze({ normalizeSearch, storySearchText, searchTerms, matchesTerm, matchesTerms, textLookup,
    abbreviations: Object.freeze([...abbreviations.keys()]) });
  if (typeof module !== "undefined" && module.exports) module.exports = terms;
  else window.PresenceTerms = terms;
})();
