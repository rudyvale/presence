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
  const filters = Array.from(document.querySelectorAll("[data-news-filter]"));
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
      results.textContent = `${visibleStories.length} ${visibleStories.length === 1 ? "story" : "stories"}`;
    }

    filters.forEach((button) => {
      const active = button.dataset.newsFilter === category;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  };

  const categoryFromLocation = () => new URLSearchParams(window.location.search).get("category") || "all";
  const restoreLocation = () => {
    if (redirectLegacyCategory()) return;
    search.value = new URLSearchParams(window.location.search).get("q") || "";
    render(categoryFromLocation());
  };

  filters.forEach((button) => {
    button.addEventListener("click", () => {
      const category = button.dataset.newsFilter;
      if (category !== categoryFromLocation()) {
        const url = new URL(window.location.href);
        url.hash = "";
        if (category === "all") url.searchParams.delete("category");
        else url.searchParams.set("category", category);
        window.history.pushState(null, "", url);
      }
      render(category);
    });
  });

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
