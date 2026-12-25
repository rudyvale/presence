(() => {
  const categories = new Set(["all", "crypto", "technology", "companies"]);
  const listing = document.querySelector("[data-listing]");
  const articleCategory = listing?.dataset.category;
  const newsPage = listing?.dataset.listing === "news";
  const profilePage = ["project", "author"].includes(listing?.dataset.listing);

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
  const profileCount = listing?.querySelector(".project-tools h2 span");
  if (!listing || !grid || !empty || (!profilePage && !(search instanceof HTMLInputElement))) return;

  const { normalize, normalizeSearch, searchTerms, matchesTerms, keywordHint, suggestedQuery, saveSearchState } = window.PresenceSearch;
  const digest = newsPage || listing.dataset.listing === "topic";
  const { makeBookmark, registerPaths, syncSaved } = window.PresenceReader;
  const indexCard = (element) => {
    const category = normalize(element.querySelector(".news-card__category").textContent);
    const title = element.querySelector("h2").textContent;
    const authors = Array.from(element.querySelectorAll(".news-card__foot > span:not(:last-child)"),
      node => node.textContent).join(" ");
    const summary = element.querySelector(".news-card__summary").textContent;
    const type = element.querySelector(".news-card__type")?.textContent || "";
    const topic = element.dataset.topics || element.querySelector(".digest-topic")?.textContent || "";
    // A card in an inert template has no document base URL yet.
    const url = element.querySelector("h2 a").getAttribute("href");
    if (element.dataset.previousUrls) registerPaths(url, element.dataset.previousUrls.split(" "));
    const tags = (element.dataset.tags || "").split(" ").filter(Boolean);
    const date = element.querySelector(".news-card__date").dateTime;
    const group = digest ? element.closest(".digest-day") : null;
    return { element, category, title, authors, url, date, tags, group,
      searchText: normalizeSearch([title, summary, authors, category, type, topic].join(" ")) };
  };
  const prepare = ({ element, url, title }) => {
    if (element.querySelector(".bookmark")) return;
    const mark = makeBookmark(url, title);
    if (digest) element.append(mark);
    else element.prepend(mark);
  };
  const cards = Array.from(grid.querySelectorAll(".news-card"), indexCard);
  cards.forEach(prepare);

  // Short or already paginated profile lists still support bookmarks.
  if (!search) {
    syncSaved();
    window.PresenceReader.showRead(grid);
    return;
  }
  // Later batches are the same escaped HTML the server supplies without JS.
  // Parse only local article markup, never query strings or browser storage.
  const pending = Array.from(grid.querySelectorAll("noscript[data-list-page]"));
  const paged = pending.length > 0;
  const batchSize = cards.length || 36;
  const nextBatch = () => {
    const page = pending[0];
    if (!page) return;
    const template = document.createElement("template");
    template.innerHTML = page.textContent;
    cards.push(...Array.from(template.content.querySelectorAll(".news-card"), indexCard));
    pending.shift();
    page.remove();
  };
  // Only an active filter needs to index the entire archive. Yield between
  // small runs so a new query, a scroll or clearing the input can interrupt it.
  let indexing;
  const indexRemaining = (finish) => {
    const tick = () => {
      const end = performance.now() + 8;
      while (pending.length && performance.now() < end) nextBatch();
      if (pending.length) indexing = setTimeout(tick, 0);
      else finish();
    };
    indexing = setTimeout(tick, 0);
  };
  const more = document.createElement("button");
  more.className = "archive-more";
  more.type = "button";
  more.hidden = true;
  more.setAttribute("aria-controls", grid.id);
  if (paged) grid.after(more);
  let limit = batchSize;
  let mounted = cards.slice();
  const mount = (items, hasMore) => {
    const rows = items.slice(0, limit);
    more.hidden = items.length <= rows.length && !hasMore;
    more.textContent = newsPage ? "Show more news" : "Show more articles";
    const append = mounted.length <= rows.length && mounted.every((item, i) => rows[i] === item);
    if (append && mounted.length === rows.length) return;
    const fragment = document.createDocumentFragment();
    const groups = new Map();
    if (append && mounted.at(-1)?.group) {
      const last = mounted.at(-1);
      groups.set(last.group, last.element.parentElement);
    }
    for (const card of append ? rows.slice(mounted.length) : rows) {
      prepare(card);
      if (!card.group) {
        fragment.append(card.element);
        continue;
      }
      if (!groups.has(card.group)) {
        const group = card.group.cloneNode(false);
        const body = document.createElement("div");
        group.append(card.group.querySelector("time").cloneNode(true), body);
        groups.set(card.group, body);
        fragment.append(group);
      }
      groups.get(card.group).append(card.element);
    }
    if (append) grid.append(fragment);
    else grid.replaceChildren(fragment);
    mounted = rows;
  };
  const filterNotice = document.createElement("p");
  filterNotice.className = "news-filter-notice";
  filterNotice.hidden = true;
  grid.before(filterNotice);
  search.maxLength = 300;

  const feed = listing.querySelector(".feed-nav");
  const editor = listing.querySelector("#feed-editor");
  const edit = feed?.querySelector(".feed-edit");
  const intro = listing.querySelector(".feed-intro");
  const options = [...(editor?.querySelectorAll('input[type="checkbox"]') || [])];
  const topicKey = "presence-topics-v1";
  const { getList, storeList, announce, readStories, showRead } = window.PresenceReader;
  const followed = () => new Set(getList(topicKey).filter(tag => typeof tag === "string" && /^[a-z0-9-]+$/.test(tag)));
  const subscription = listing.querySelector(".topic-follow");
  if (subscription) {
    const button = subscription.querySelector("button");
    const link = subscription.querySelector("a");
    const slug = button.dataset.topic;
    const sync = () => {
      const topics = followed();
      const selected = topics.has(slug);
      button.textContent = selected ? "✓ Following" : "+ Follow";
      button.setAttribute("aria-pressed", String(selected));
      link.hidden = !topics.size;
    };
    button.addEventListener("click", () => {
      const topics = followed();
      if (!topics.delete(slug)) topics.add(slug);
      if (!storeList(topicKey, [...topics])) return announce("Enable site storage to follow this topic.");
      sync();
      announce(topics.has(slug) ? "Added to My feed" : "Removed from My feed");
    });
    sync();
    subscription.hidden = false;
    window.addEventListener("pageshow", sync);
    window.addEventListener("storage", event => { if (!event.key || event.key === topicKey) sync(); });
  }
  const defaultHint = search.placeholder;
  const params = () => new URLSearchParams(location.search);
  const view = () => feed && ["mine", "brief"].includes(params().get("view")) ? params().get("view") : "all";
  const unread = listing.querySelector(".feed-unread");
  const changeView = (mode, onlyUnread = false) => {
    saveSearchState.flush();
    const target = new URL(location.href);
    if (mode === "all") target.searchParams.delete("view");
    else target.searchParams.set("view", mode);
    if (onlyUnread) target.searchParams.set("unread", "1");
    else target.searchParams.delete("unread");
    if (view() !== mode) {
      target.searchParams.delete("q");
      target.searchParams.delete("category");
    }
    if (location.href !== target.href) history.pushState(null, "", target);
    restoreLocation();
  };
  const setEditor = (open) => {
    if (!editor) return;
    editor.hidden = !open;
    edit.setAttribute("aria-expanded", String(open));
    editor.querySelector('[role="status"]').textContent = "";
    if (open) {
      const current = followed();
      for (const option of options) option.checked = current.has(option.value);
      options[0]?.focus({ preventScroll: true });
    }
  };
  if (feed) {
    feed.hidden = false;
    feed.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => {
      changeView(button.dataset.view);
      if (view() === "mine" && !followed().size) setEditor(true);
    }));
    unread.addEventListener("click", () => changeView(view(), params().get("unread") !== "1"));
    edit.addEventListener("click", () => setEditor(editor.hidden));
    const cancel = () => { setEditor(false); edit.focus(); };
    editor.querySelector("[data-cancel]").addEventListener("click", cancel);
    editor.addEventListener("keydown", event => { if (event.key === "Escape") cancel(); });
    editor.addEventListener("submit", event => {
      event.preventDefault();
      const names = options.filter(option => option.checked).map(option => option.value);
      if (!storeList(topicKey, names)) {
        editor.querySelector('[role="status"]').textContent = "Enable site storage to save topics in this browser.";
        return;
      }
      changeView(names.length ? "mine" : "all");
      feed.querySelector('[aria-pressed="true"][data-view]').focus();
      announce(names.length ? "My feed updated" : "Topic choices cleared");
    });
  }

  // Day boundaries are the UTC edition dates on the server-rendered cards.
  const brief = (items) => {
    const previous = new Date();
    previous.setUTCDate(previous.getUTCDate() - 1);
    const date = previous.toISOString().slice(0, 10);
    const eligible = items.filter(item => item.date <= date && item.category === "crypto");
    // Prefer a spread of topics when more than five stories are available.
    const daily = eligible.filter(item => item.date === date);
    const seen = new Set();
    const priority = daily.filter(item => {
      const subject = item.tags[0];
      if (!subject || seen.has(subject)) return false;
      seen.add(subject);
      return true;
    });
    const selection = new Set();
    for (const item of [...priority, ...eligible]) {
      selection.add(item);
      if (selection.size === 5) break;
    }
    const label = previous.toLocaleDateString("en-US", {month:"long", day:"numeric", year:"numeric", timeZone:"UTC"});
    intro.querySelector("h2").textContent = daily.length ? "Yesterday in Crypto" : "Recent crypto coverage";
    const count = Math.min(daily.length, selection.size);
    intro.querySelector("p").textContent = count
      ? label + " · " + count + (count === 1 ? " story" : " stories") + (selection.size > count ? " from yesterday, followed by earlier coverage." : "")
      : "No new reports on " + label + ". Here are the latest earlier stories.";
    return eligible.filter(item => selection.has(item));
  };

  const selectFeed = (items) => {
    if (!feed) return items;
    const mode = view();
    const active = followed();
    feed.querySelectorAll("[data-view]").forEach(button => button.setAttribute("aria-pressed", String(mode === button.dataset.view)));
    search.placeholder = mode === "mine" ? "Search my feed" : mode === "brief" ? "Search this brief" : defaultHint;
    edit.textContent = active.size ? "Edit topics" : "Choose topics";
    intro.hidden = mode === "all";
    if (mode === "mine") {
      const labels = options.filter(opt => active.has(opt.value)).map(opt => opt.nextElementSibling.textContent);
      intro.querySelector("h2").textContent = labels.length ? "Following" : "Create your feed";
      intro.querySelector("p").textContent = labels.length ? labels.join(" · ") : "Choose topics to see their news here.";
      items = items.filter(item => item.tags.some(tag => active.has(tag)));
    }
    if (mode === "brief") items = brief(items);
    const onlyUnread = params().get("unread") === "1";
    unread.setAttribute("aria-pressed", String(onlyUnread));
    const status = readStories();
    return onlyUnread ? items.filter(item => !status.has(item.url)) : items;
  };

  const setQuery = (text) => {
    search.value = text;
    search.dispatchEvent(new Event("input", { bubbles: true }));
    search.focus();
  };

  const renderEmpty = (terms, items, query) => {
    empty.replaceChildren();
    const message = document.createElement("span");
    const hint = keywordHint(terms);
    message.textContent = hint || (query ? "No matches in this section." : "No stories in this section yet.");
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
    if (!hint) actions.append(archive);
    actions.append(reset);
    empty.append(actions);
  };

  const render = (requestedCategory) => {
    clearTimeout(indexing);
    const category = !newsPage && categories.has(articleCategory)
      ? articleCategory
      : categories.has(requestedCategory) ? requestedCategory : "all";
    const query = search.value.trim();
    const terms = searchTerms(query);
    const mode = view();
    const filtered = terms.length > 0 || (newsPage && category !== "all") || mode !== "all" || params().get("unread") === "1";
    while (pending.length && !filtered && cards.length < limit) nextBatch();
    const categoryStories = selectFeed(category === "all" ? cards : cards.filter((card) => card.category === category));
    const visibleStories = categoryStories.filter((card) => matchesTerms(card, terms));
    const unconfigured = mode === "mine" && !followed().size;
    const completeBrief = mode === "brief" && categoryStories.length === 5;
    const busy = pending.length > 0 && filtered && !unconfigured && !completeBrief;
    // All digests group complete days. Earlier days cannot displace five
    // eligible reports from a more recent, already-indexed daily brief.
    if (busy) indexRemaining(() => render(requestedCategory));
    grid.setAttribute("aria-busy", String(busy));
    if (profileCount) {
      profileCount.dataset.total ??= profileCount.textContent;
      profileCount.textContent = !terms.length ? profileCount.dataset.total : busy ? "…" : String(visibleStories.length);
    }

    filterNotice.hidden = !newsPage || category === "all";
    if (!filterNotice.hidden) {
      const clear = document.createElement("a");
      clear.textContent = "Show all news";
      clear.href = query ? "/news/?" + new URLSearchParams({ q: query }) : "/news/";
      filterNotice.replaceChildren(category[0].toUpperCase() + category.slice(1) + " news", clear);
    }

    grid.classList.toggle("is-filtered", profilePage || terms.length > 0);
    mount(visibleStories, pending.length && !filtered);
    syncSaved();
    showRead(grid);
    empty.hidden = visibleStories.length > 0;
    if (!visibleStories.length) {
      if (busy) empty.textContent = "Searching…";
      else if (unconfigured) empty.hidden = true;
      else if (!query && feed && params().get("unread") === "1") {
        empty.textContent = "You’re all caught up. ";
        const reset = document.createElement("button");
        reset.type = "button";
        reset.textContent = "Show read stories";
        reset.addEventListener("click", () => changeView(view()));
        empty.append(reset);
      } else renderEmpty(terms, categoryStories, query);
    }
    if (results) {
      const count = visibleStories.length;
      results.textContent = !query ? "" : busy ? "Searching…" : `${count} ${count === 1 ? "result" : "results"}`;
    }
  };

  const categoryFromLocation = () => new URLSearchParams(window.location.search).get("category") || "all";
  more.addEventListener("click", () => {
    saveSearchState.flush();
    const index = mounted.length;
    limit += batchSize;
    saveSearchState({ ...history.state, listingRows: limit }, location.href);
    saveSearchState.flush();
    render(categoryFromLocation());
    mounted[index]?.element.querySelector("h2 a")?.focus();
  });
  const restoreLocation = () => {
    if (redirectLegacyCategory()) return;
    setEditor(false);
    const count = history.state?.listingRows;
    limit = Number.isSafeInteger(count) && count > 0 ? Math.max(batchSize, count) : batchSize;
    search.value = (new URLSearchParams(window.location.search).get("q") || "").slice(0, search.maxLength);
    render(categoryFromLocation());
  };

  window.addEventListener("hashchange", restoreLocation);
  window.addEventListener("popstate", restoreLocation);
  search.addEventListener("input", () => {
    limit = batchSize;
    const url = new URL(window.location.href);
    if (search.value.trim()) url.searchParams.set("q", search.value.trim());
    else url.searchParams.delete("q");
    saveSearchState(null, url);
    render(categoryFromLocation());
  });
  if (newsPage && window.location.hash === "#all") {
    const url = new URL(window.location.href);
    url.hash = "";
    window.history.replaceState(null, "", url);
  }
  window.addEventListener("storage", event => {
    if (!event.key || [topicKey, "presence-read-v1"].includes(event.key)) render(categoryFromLocation());
  });
  window.addEventListener("pageshow", event => { if (event.persisted) restoreLocation(); });
  if (feed) {
    const refresh = () => {
      if (view() === "brief") render(categoryFromLocation());
      setTimeout(refresh, 86400000 - Date.now() % 86400000 + 100);
    };
    setTimeout(refresh, 86400000 - Date.now() % 86400000 + 100);
  }
  restoreLocation();
})();
