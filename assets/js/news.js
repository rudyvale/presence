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

  const cards = Array.from(grid.querySelectorAll(".news-card"), (element) => ({
    element,
    category: element.querySelector(".news-card__category").textContent.trim().toLowerCase(),
    fields: [
      element.querySelector("h2").textContent,
      element.querySelector(".news-card__summary").textContent,
      element.querySelector(".news-card__foot > span:not(:last-child)")?.textContent || ""
    ]
  }));

  const normalizeSearch = (value) => value.trim().toLocaleLowerCase("en");

  const render = (requestedCategory) => {
    const category = !newsPage && categories.has(articleCategory)
      ? articleCategory
      : categories.has(requestedCategory) ? requestedCategory : "all";
    const categoryStories = category === "all" ? cards : cards.filter((card) => card.category === category);
    const query = normalizeSearch(search.value);
    const visibleStories = query
      ? categoryStories.filter((card) => card.fields.some((value) => normalizeSearch(value).includes(query)))
      : categoryStories;

    grid.replaceChildren(...visibleStories.map((card) => card.element));
    empty.hidden = visibleStories.length > 0;
    empty.textContent = query
      ? "No stories match this search."
      : newsPage ? "No news in this section yet." : "No articles in this section yet.";
    if (results) {
      const count = visibleStories.length;
      results.textContent = query ? `${count} ${count === 1 ? "result" : "results"}` : "";
    }
  };

  const categoryFromLocation = () => new URLSearchParams(window.location.search).get("category") || "all";
  const restoreLocation = () => {
    if (redirectLegacyCategory()) return;
    search.value = new URLSearchParams(window.location.search).get("q") || "";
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
