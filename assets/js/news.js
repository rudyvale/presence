(() => {
  const categories = new Set(["all", "crypto", "technology", "companies"]);
  const listing = document.querySelector("[data-listing]");
  const articleCategory = listing?.dataset.category;
  const newsPage = listing?.dataset.listing === "news";

  const redirectLegacyCategory = () => {
    const category = window.location.hash.slice(1).toLowerCase();
    if (newsPage && category !== "all" && categories.has(category)) {
      const url = new URL(window.location.href);
      url.pathname = `/${category}/`;
      url.hash = "";
      url.searchParams.delete("category");
      window.location.replace(url);
      return true;
    }
    return false;
  };
  if (redirectLegacyCategory()) return;

  const grid = document.getElementById("news-grid");
  const empty = document.getElementById("news-empty");
  const search = document.querySelector("[data-news-search]");
  const results = document.querySelector("[data-news-results]");
  if (!listing || !grid || !empty || !(search instanceof HTMLInputElement)) return;

  const { normalize, searchTerms, matchesTerms, suggestedQuery } = window.PresenceSearch;
  const digest = newsPage || listing.dataset.listing === "topic";
  const cards = Array.from(grid.querySelectorAll(".news-card"), (element) => {
    const category = normalize(element.querySelector(".news-card__category").textContent);
    const title = element.querySelector("h2").textContent;
    const authors = element.querySelector(".news-card__foot > span:not(:last-child)")?.textContent || "";
    const summary = element.querySelector(".news-card__summary").textContent;
    const type = element.querySelector(".news-card__type")?.textContent || "";
    const topic = element.querySelector(".digest-topic")?.textContent || "";
    const url = element.querySelector("h2 a").pathname;
    const mark = window.PresenceReader.makeBookmark(url, title);
    if (digest) element.append(mark);
    else element.prepend(mark);
    return { element, category, title, authors, searchText: normalize([title, summary, authors, category, type, topic].join(" ")) };
  });

  // Preserve the server-rendered rows and their image boxes while filtering.
  const groups = Array.from(grid.querySelectorAll(".digest-day"));
  const filters = listing.querySelectorAll(".news-filter");
  const filterNotice = document.createElement("p");
  filterNotice.className = "news-filter-notice";
  filterNotice.hidden = true;
  grid.before(filterNotice);
  search.maxLength = 300;

  const setQuery = (text) => {
    search.value = text;
    search.dispatchEvent(new Event("input", { bubbles: true }));
    search.focus();
  };

  const renderEmpty = (terms, items, query) => {
    empty.replaceChildren();
    const message = document.createElement("span");
    message.textContent = query ? "No matches in this section." : "No stories in this section yet.";
    empty.append(message);
    if (!query) return;

    const correction = suggestedQuery(terms, items);
    if (correction) {
      const suggestion = document.createElement("button");
      suggestion.className = "archive-correction";
      suggestion.type = "button";
      suggestion.textContent = correction;
      suggestion.addEventListener("click", () => setQuery(correction));
      message.append(" Did you mean ", suggestion, "?");
    }

    const actions = document.createElement("span");
    actions.className = "news-empty__actions";
    const archive = document.createElement("a");
    archive.href = "/search/?" + new URLSearchParams({ q: query });
    archive.textContent = "Search all of Presence";
    const reset = document.createElement("button");
    reset.type = "button";
    reset.textContent = "Clear search";
    reset.addEventListener("click", () => setQuery(""));
    actions.append(archive, reset);
    empty.append(actions);
  };

  const render = (requestedCategory) => {
    const category = !newsPage && categories.has(articleCategory)
      ? articleCategory
      : categories.has(requestedCategory) ? requestedCategory : "all";
    const categoryStories = category === "all" ? cards : cards.filter((card) => card.category === category);
    const query = search.value.trim();
    const terms = searchTerms(query);
    const visibleStories = categoryStories.filter((card) => matchesTerms(card, terms));

    filters.forEach((link) => {
      const url = new URL(link.href);
      if (query) url.searchParams.set("q", query);
      else url.searchParams.delete("q");
      link.setAttribute("href", url.pathname + url.search);
    });
    filterNotice.hidden = !newsPage || category === "all";
    if (!filterNotice.hidden) {
      const clear = document.createElement("a");
      clear.textContent = "Show all news";
      clear.href = query ? "/news/?" + new URLSearchParams({ q: query }) : "/news/";
      filterNotice.replaceChildren(category[0].toUpperCase() + category.slice(1) + " news", clear);
    }

    grid.classList.toggle("is-filtered", terms.length > 0);
    const visible = new Set(visibleStories);
    for (const card of cards) card.element.hidden = !visible.has(card);
    for (const group of groups) group.hidden = !group.querySelector(".news-card:not([hidden])");
    window.PresenceReader.syncSaved();
    empty.hidden = visibleStories.length > 0;
    if (!visibleStories.length) renderEmpty(terms, categoryStories, query);
    if (results) {
      const count = visibleStories.length;
      results.textContent = query ? `${count} ${count === 1 ? "result" : "results"}` : "";
    }
  };

  const categoryFromLocation = () => new URLSearchParams(window.location.search).get("category") || "all";
  const restoreLocation = () => {
    if (redirectLegacyCategory()) return;
    search.value = (new URLSearchParams(window.location.search).get("q") || "").slice(0, search.maxLength);
    render(categoryFromLocation());
  };

  window.addEventListener("hashchange", restoreLocation);
  window.addEventListener("popstate", restoreLocation);
  search.addEventListener("input", () => {
    const url = new URL(window.location.href);
    if (search.value.trim()) url.searchParams.set("q", search.value.trim());
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
    render(categoryFromLocation());
  });
  if (newsPage && window.location.hash === "#all") {
    const url = new URL(window.location.href);
    url.hash = "";
    window.history.replaceState(null, "", url);
  }
  restoreLocation();
})();
