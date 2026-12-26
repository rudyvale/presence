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
  const wordForms = new Map([...abbreviations].map(([term, aliases]) =>
    [term, [term, term.split("").join(" "), ...aliases].map(word => " " + word + " ")]));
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
    const forms = wordForms.get(term);
    if (!forms) return text.includes(term);
    const words = " " + text + " ";
    return forms.some(form => words.includes(form));
  };
  const matchesTerms = (item, terms) => terms.every((term) => matchesTerm(item.searchText, term));

  // Resolve the small metadata set immediately. Search the body index only
  // for words still missing from a story, preserving mixed-field queries.
  const textLookup = ({ urls, terms, postings }) => {
    if (!Array.isArray(urls) || !Array.isArray(terms) || !Array.isArray(postings) ||
        !urls.length || !terms.length || terms.length !== postings.length ||
        !terms.every(word => typeof word === "string") ||
        !postings.every(codes => typeof codes === "string")) {
      throw new Error("Invalid search index");
    }
    // Decode just the posting lists selected by this query. The five-bit
    // gaps correspond to pack() in the search index builder.
    const collect = (index, found) => {
      const codes = postings[index];
      let id = 0, scale = 1;
      for (let i = 0; i < codes.length; ++i) {
        const code = codes.charCodeAt(i) - 48;
        id += (code & 31) * scale;
        if (code < 32) {
          found.add(urls[id]);
          scale = 1;
        } else {
          scale *= 32;
        }
      }
    };
    const cache = new Map();
    return (term) => {
      if (cache.has(term)) return cache.get(term);
      const found = new Set();
      if (abbreviations.has(term)) {
        const index = terms.indexOf("@" + term);
        if (index >= 0) collect(index, found);
      } else {
        for (let i = 0; i < terms.length; ++i) {
          const word = terms[i];
          if (!word.startsWith("@") && word.includes(term)) collect(i, found);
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
