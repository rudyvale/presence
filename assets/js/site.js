(() => {
  "use strict";

  if (window.location.pathname.endsWith("/index.html")) {
    window.history.replaceState(null, "", window.location.pathname.slice(0, -10) + window.location.search + window.location.hash);
  }

  const toggle = document.querySelector(".nav__toggle");
  const menu = document.getElementById("nav-menu");
  document.querySelectorAll(".nav__links a, .nav__cta a").forEach((link) => {
    if (link.pathname === location.pathname) link.setAttribute("aria-current", "page");
  });
  if (toggle && menu) {
    const closeMenu = () => {
      const wasOpen = menu.classList.contains("is-open");
      menu.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Menu");
      return wasOpen;
    };

    toggle.addEventListener("click", () => {
      const open = menu.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Menu");
      if (open) {
        const firstLink = menu.querySelector("a");
        if (firstLink && typeof firstLink.focus === "function") {
          const focusFirstLink = () => {
            if (menu.classList.contains("is-open")) firstLink.focus({ preventScroll: true });
          };
          if (typeof window.requestAnimationFrame === "function") {
            window.requestAnimationFrame(() => window.requestAnimationFrame(focusFirstLink));
          } else {
            focusFirstLink();
          }
        }
      }
    });

    menu.addEventListener("click", (event) => {
      if (event.target.closest("a")) closeMenu();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && closeMenu()) {
        event.preventDefault();
        toggle.focus();
      }
    });

    const closeOutsideMenu = (event) => {
      if (menu.classList.contains("is-open") && !menu.contains(event.target) && !toggle.contains(event.target)) {
        closeMenu();
      }
    };
    document.addEventListener("click", closeOutsideMenu);
    document.addEventListener("focusin", closeOutsideMenu);

    window.addEventListener("resize", () => {
      if (menu.classList.contains("is-open") && !toggle.offsetWidth) closeMenu();
    });
  }

  if (matchMedia("(prefers-reduced-motion: no-preference)").matches) {
    document.addEventListener("load", event => {
      const image = event.target;
      if (image instanceof HTMLImageElement && image.loading === "lazy" &&
          !image.closest(".figure-viewer") && image.getBoundingClientRect().top < innerHeight) {
        image.classList.add("loaded-in-view");
        image.addEventListener("animationend", () => image.classList.remove("loaded-in-view"), { once: true });
      }
    }, true);
  }

  // Both candidates are resolutions of the same cover. A missing size
  // during a cache refresh should not leave a broken image on the page.
  const coverSources = new WeakMap();
  for (const image of document.querySelectorAll(".article__hero-media img[srcset], .front-lead img[srcset]")) {
    const pair = image.srcset.match(/^(\/assets\/img\/[^\s,]+) 640w, (\/assets\/img\/[^\s,]+) 1280w$/);
    if (!pair) continue;
    const small = new URL(pair[1], location.href).href;
    const large = new URL(pair[2], location.href).href;
    coverSources.set(image, large);
    const tryAlternate = () => {
      if (!image.srcset || image.naturalWidth) return;
      const failed = image.currentSrc || image.src;
      image.src = failed === small ? large : small;
      image.removeAttribute("srcset");
    };
    image.addEventListener("error", tryAlternate, { once: true });
    if (image.complete && !image.naturalWidth) tryAlternate();
  }

  const year = document.querySelector("[data-year]");
  if (year) year.textContent = String(new Date().getFullYear());

  const editions = document.querySelector(".newsletter-editions");
  if (editions) {
    const openLinkedIssue = () => {
      const issue = document.getElementById(location.hash.slice(1));
      if (issue?.classList.contains("newsletter-issue")) issue.open = true;
    };
    openLinkedIssue();
    window.addEventListener("hashchange", openLinkedIssue);
    editions.addEventListener("click", (event) => {
      const issue = event.target.closest("summary")?.parentElement;
      if (!issue?.classList.contains("newsletter-issue")) return;
      const url = new URL(location.href);
      if (issue.open && url.hash !== "#" + issue.id) return;
      url.hash = issue.open ? "" : issue.id;
      history.replaceState(history.state, "", url);
    });
  }

  const inviteTemplate = document.querySelector("template[data-newsletter-invite]");
  const readingRoute = /^\/(?:articles\/[^/]+\/|(?:news|crypto|technology|companies)\/)?$/;
  if (inviteTemplate && readingRoute.test(window.location.pathname)) {
    const preference = "presence-newsletter-invite-dismissed";
    const tracking = new AbortController();
    const passive = { passive: true, signal: tracking.signal };
    const invite = inviteTemplate.content.firstElementChild.cloneNode(true);
    const footerLink = inviteTemplate.closest("footer")?.querySelector('a[href="/newsletter/"]');
    let intentUntil = -1;
    let touchY = 0;

    const removeInvite = () => {
      tracking.abort();
      if (invite.contains(document.activeElement)) footerLink?.focus({ preventScroll: true });
      invite.remove();
    };

    const rememberDismissal = () => {
      try { window.localStorage.setItem(preference, "1"); } catch {}
    };

    const dismissInvite = () => {
      rememberDismissal();
      removeInvite();
    };

    const syncDismissal = () => {
      try {
        if (window.localStorage.getItem(preference) === "1") removeInvite();
      } catch {}
    };

    const revealAtEnd = () => {
      const scroller = document.scrollingElement;
      if (tracking.signal.aborted || performance.now() > intentUntil || !scroller || scroller.scrollTop <= 0) return;
      if (scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop > 32) return;
      tracking.abort();
      inviteTemplate.after(invite);
      invite.scrollIntoView({ block: "end", behavior: "instant" });
    };

    const trackScrollIntent = () => {
      intentUntil = performance.now() + 2000;
      window.requestAnimationFrame(revealAtEnd);
    };

    syncDismissal();
    if (!tracking.signal.aborted) {
      window.addEventListener("wheel", (event) => {
        if (!event.ctrlKey && event.deltaY > 0) trackScrollIntent();
      }, passive);
      window.addEventListener("touchstart", (event) => {
        touchY = event.touches[0].clientY;
      }, passive);
      window.addEventListener("touchmove", (event) => {
        const nextY = event.touches[0].clientY;
        if (event.touches.length === 1 && nextY < touchY) trackScrollIntent();
        touchY = nextY;
      }, passive);
      document.addEventListener("pointerdown", (event) => {
        if (event.clientX >= document.documentElement.clientWidth) trackScrollIntent();
      }, passive);
      document.addEventListener("keydown", (event) => {
        if (event.defaultPrevented || event.altKey || event.metaKey || event.shiftKey) return;
        if (event.target.closest?.("input, textarea, select, [contenteditable=true]")) return;
        if (["End", "PageDown", "ArrowDown", " "].includes(event.key)) trackScrollIntent();
      }, passive);
      window.addEventListener("scroll", revealAtEnd, passive);
      window.addEventListener("pageshow", syncDismissal);
      window.addEventListener("storage", (event) => {
        if (event.key === preference && event.newValue === "1") removeInvite();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || event.defaultPrevented || !invite.isConnected || invite.hidden) return;
        const bounds = invite.getBoundingClientRect();
        if (invite.contains(event.target) || (bounds.top < innerHeight && bounds.bottom > 0)) dismissInvite();
      });
      invite.querySelector('button[aria-label="Dismiss newsletter invitation"]').addEventListener("click", dismissInvite);
      const subscribeLink = invite.querySelector('a[href="/newsletter/#subscribe"]');
      const form = invite.querySelector("form[data-newsletter-subscribe]");
      const emailInput = form?.querySelector('input[type="email"]');
      if (form?.method === "post" && emailInput) {
        form.hidden = true;
        form.id = "newsletter-invite-form";
        const reveal = document.createElement("button");
        reveal.type = "button";
        reveal.className = subscribeLink.className;
        reveal.textContent = subscribeLink.textContent;
        reveal.setAttribute("aria-controls", form.id);
        reveal.setAttribute("aria-expanded", "false");
        reveal.addEventListener("click", () => {
          invite.classList.add("newsletter-invite--form");
          reveal.setAttribute("aria-expanded", "true");
          reveal.hidden = true;
          form.hidden = false;
          invite.scrollIntoView({ block: "end", behavior: "instant" });
          emailInput.focus({ preventScroll: true });
        });
        subscribeLink.replaceWith(reveal);
        form.addEventListener("submit", (event) => {
          if (event.defaultPrevented) return;
          rememberDismissal();
          if (invite.contains(document.activeElement)) footerLink?.focus({ preventScroll: true });
          invite.hidden = true;
        });
      } else {
        subscribeLink.addEventListener("click", dismissInvite);
        subscribeLink.addEventListener("auxclick", (event) => {
          if (event.button === 1) dismissInvite();
        });
      }
    }
  }

  const publicationMonths = Object.freeze([
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ]);

  const safePublicationDate = (value) => {
    if (typeof value !== "string") return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return null;

    const yearValue = Number(match[1]);
    const monthValue = Number(match[2]);
    const dayValue = Number(match[3]);
    if (yearValue < 1 || monthValue < 1 || monthValue > 12 || dayValue < 1) return null;

    const leapYear = yearValue % 4 === 0 && (yearValue % 100 !== 0 || yearValue % 400 === 0);
    const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return dayValue <= daysInMonth[monthValue - 1] ? value : null;
  };

  const formatPublicationDate = (value) => {
    const date = safePublicationDate(value);
    if (!date) return null;
    const [yearValue, monthValue, dayValue] = date.split("-");
    return `${publicationMonths[Number(monthValue) - 1]} ${Number(dayValue)}, ${yearValue}`;
  };

  const makePublicationTime = (value, className = "") => {
    const date = safePublicationDate(value);
    const label = date && formatPublicationDate(date);
    if (!date || !label) return null;

    const time = document.createElement("time");
    if (className) time.className = className;
    time.dateTime = date;
    time.textContent = label;
    return time;
  };

  const listingDate = (story) => story.republishedDate || story.date;

  const makeStoryTime = (story) => {
    const time = makePublicationTime(listingDate(story));
    const imported = Array.isArray(story.archiveTopics);
    if (time && story.republishedDate && !imported) time.prepend("On Presence · ");
    else if (time && listingDate(story) < "2019-01-01") time.prepend("Archive · ");
    return time;
  };

  const readingArticle = document.querySelector("main.article-layout > article");
  const articleBody = readingArticle?.querySelector(".article__body");
  const articleMeta = readingArticle?.querySelector(".article__meta");
  if (articleMeta && !articleMeta.querySelector("time")) {
    let articleFilename = window.location.pathname.replace(/\/(?:index\.html)?$/, "").split("/").pop() || "";
    try {
      articleFilename = decodeURIComponent(articleFilename);
    } catch (_error) {
      articleFilename = "";
    }

    const filenameDate = /^(\d{4}-\d{2}-\d{2})_[a-z0-9]+(?:-[a-z0-9]+)*(?:\.html)?$/.exec(articleFilename)?.[1];
    const publicationTime = makePublicationTime(filenameDate);
    if (publicationTime) {
      articleMeta.prepend(publicationTime, document.createTextNode(" · "));
    }
  }

  // Measure only the distance between the first line at the reading edge and
  // the last line entering the viewport. The masthead and hero are not text.
  // Use the resting edge even when a saved story opens during the entrance animation.
  const readingEdge = () => readingProgress.offsetTop + readingProgress.offsetHeight + 14;
  const calculateReadingProgress = () => {
    const bounds = (articleBody || readingArticle).getBoundingClientRect();
    const distance = readingEdge() - bounds.top;
    if (distance <= 1) return 0;
    const remaining = bounds.bottom - innerHeight;
    return remaining <= 1 ? 100 : Math.min(99, Math.floor(100 * distance / (distance + remaining)));
  };
  let updateSections;
  const readingProgress = readingArticle && document.createElement("div");
  if (readingProgress) {
    readingProgress.className = "reading-progress";

    const readingProgressBar = document.createElement("progress");
    readingProgressBar.className = "reading-progress__meter";
    readingProgressBar.max = 100;
    readingProgressBar.value = 0;
    readingProgressBar.setAttribute("role", "progressbar");
    readingProgressBar.setAttribute("aria-label", "Article reading progress");
    readingProgressBar.setAttribute("aria-valuemin", "0");
    readingProgressBar.setAttribute("aria-valuemax", "100");
    readingProgressBar.setAttribute("aria-valuenow", "0");
    readingProgressBar.setAttribute("aria-valuetext", "0% read");

    const readingProgressValue = document.createElement("span");
    readingProgressValue.className = "reading-progress__value";
    readingProgressValue.setAttribute("aria-hidden", "true");
    readingProgressValue.textContent = "0%";
    readingProgress.append(readingProgressBar, readingProgressValue);

    const navigation = document.querySelector(".nav");
    if (navigation) navigation.after(readingProgress);
    else document.body.prepend(readingProgress);

    let readingProgressFrame = null;
    let previousReadingProgress = -1;

    const updateReadingProgress = () => {
      readingProgressFrame = null;
      updateSections?.();
      const value = calculateReadingProgress();
      if (value === previousReadingProgress) return;
      previousReadingProgress = value;
      readingProgressBar.value = value;
      readingProgressBar.setAttribute("aria-valuenow", String(value));
      readingProgressBar.setAttribute("aria-valuetext", `${value}% read`);
      readingProgressValue.textContent = `${value}%`;
    };

    const scheduleReadingProgress = () => {
      if (readingProgressFrame !== null) return;
      readingProgressFrame = window.requestAnimationFrame(updateReadingProgress);
    };

    window.addEventListener("scroll", scheduleReadingProgress, { passive: true });
    window.addEventListener("resize", scheduleReadingProgress, { passive: true });
    window.addEventListener("pageshow", scheduleReadingProgress);
    window.addEventListener("load", scheduleReadingProgress);
    if (typeof window.ResizeObserver === "function") {
      new window.ResizeObserver(scheduleReadingProgress).observe(readingArticle);

      // A rail taller than the viewport must scroll with the story so that
      // its last link can be reached without first finishing the article.
      const rail = document.querySelector(".article-sidebar");
      if (rail) {
        const fitRail = () => {
          const chrome = (navigation?.offsetHeight || 0) + readingProgress.offsetHeight;
          rail.classList.toggle("is-tall", rail.offsetHeight + chrome + 32 > window.innerHeight);
        };
        const resize = new window.ResizeObserver(fitRail);
        resize.observe(rail);
        resize.observe(readingProgress);
        window.addEventListener("resize", fitRail, { passive: true });
      }
    }
    scheduleReadingProgress();
  }

  const cleanText = (value, maximum) => (
    typeof value === "string" &&
    value.length <= maximum &&
    value === value.trim() &&
    !/[\u0000-\u001f\u007f]/.test(value)
      ? value
      : null
  );

  const safeStoryUrl = (value) => (
    typeof value === "string" &&
    /^\/articles\/\d{4}-\d{2}-\d{2}_[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(value)
      ? value
      : null
  );

  const seriesImage = /^\/assets\/img\/series\/(crypto|technology|companies)-[123]-[a-f0-9]{10}-(?:1280|640)\.webp$/;
  const safeStoryImage = (value) => (
    typeof value === "string" &&
    (seriesImage.test(value) || /^\/assets\/img\/articles\/\d{4}-\d{2}-\d{2}_[a-z0-9]+(?:-[a-z0-9]+)*\/(?:images\/)?[a-z0-9]+(?:[-_][a-z0-9]+)*\.(?:avif|jpe?g|png|webp)$/.test(value))
      ? value
      : null
  );

  const safeReadingTime = (value) => {
    const readingTime = cleanText(value, 32);
    const match = readingTime && /^([1-9]\d*) min read$/.exec(readingTime);
    return match && Number.isSafeInteger(Number(match[1])) ? readingTime : null;
  };

  const safeStory = (story) => {
    if (!story || Object.getPrototypeOf(story) !== Object.prototype) return null;
    const title = cleanText(story.title, 300);
    const author = cleanText(story.author ?? "", 300);
    const summary = cleanText(story.summary, 1200);
    const category = cleanText(story.category, 40);
    const type = cleanText(story.type, 100);
    const date = safePublicationDate(cleanText(story.date, 10));
    const republishedDate = story.republishedDate === undefined
      ? null
      : safePublicationDate(cleanText(story.republishedDate, 10));
    if (story.republishedDate !== undefined && (!republishedDate || republishedDate < date)) return null;
    const readingTime = safeReadingTime(story.readingTime);
    const url = safeStoryUrl(story.url);
    const image = safeStoryImage(story.image);
    const preview = safeStoryImage(story.preview);
    const previewAlt = preview && cleanText(story.previewAlt, 300);
    const thumbnail = story.thumbnail === "/assets/img/presence-editorial-cover-23d892572b.jpg"
      ? story.thumbnail
      : safeStoryImage(story.thumbnail) || image;
    const imageAlt = image ? cleanText(story.imageAlt, 300) : null;
    const featuredRank = Number.isSafeInteger(story.featuredRank) &&
      story.featuredRank >= 1 && story.featuredRank <= 100
        ? story.featuredRank
        : null;
    if (!title || author === null || !summary || !category || !type || !date || !readingTime || !url) return null;
    if (!["crypto", "technology", "companies"].includes(category) &&
        !(category === "archive" && Array.isArray(story.archiveTopics))) return null;
    if (!type.toUpperCase().includes("PRESENCE") && !url.startsWith("/articles/")) return null;
    return Object.freeze({
      ...story,
      title,
      author,
      summary,
      category,
      type,
      date,
      republishedDate,
      readingTime,
      url,
      image: preview || image,
      imageAlt: previewAlt || imageAlt,
      thumbnail: preview || thumbnail,
      featuredRank,
      searchTopics: cleanText(story.searchTopics, 500) || "",
      publishedAt: Number.isSafeInteger(story.publishedAt) ? story.publishedAt : Date.parse(republishedDate || date) / 1000
    });
  };

  const frontStories = document.getElementById("front-stories");
  const initialStories = frontStories ? JSON.parse(frontStories.content.textContent) : window.PRESENCE_NEWS;
  const stories = Array.isArray(initialStories) ? initialStories.map(safeStory).filter(Boolean) : [];

  const normalize = (value) => String(value || "").toLowerCase().normalize("NFD")
    .replace(/\p{M}/gu, "").replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const byAuthor = (authors, name) => authors.split(" & ").some((author) => normalize(author) === name);
  const categoryLabel = (category) => ({
    archive: "Archive",
    crypto: "Crypto",
    technology: "Technology",
    companies: "Companies"
  })[category];

  const appendText = (parent, tag, className, value) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = value;
    parent.append(element);
    return element;
  };

  const makeStoryLink = (story) => {
    const link = document.createElement("a");
    link.href = story.url;
    link.textContent = story.title;
    return link;
  };

  const appendCredit = (parent, credit) => {
    if (!credit) return;
    const badge = document.createElement("span");
    badge.className = "cover-avatar";
    badge.dataset.credit = credit;
    badge.setAttribute("aria-hidden", "true");
    if (/^[\p{Lu}\d]{1,2}$/u.test(credit)) badge.textContent = credit;
    parent.append(badge);
  };

  const addArticleRecommendation = (body) => {
    // Prefer a section or interview break. Keep inline figures and their captions together.
    const paragraphs = body.querySelectorAll(":scope > p:not(.article__image, .article__image + p)");
    const section = body.querySelector(":scope > p:nth-of-type(2) ~ h2");
    const question = body.querySelector(":scope > p:nth-of-type(2) ~ p > strong:only-child");
    const target = section || question?.parentElement || paragraphs[Math.max(2, Math.floor(paragraphs.length / 3))];
    if (!target) return;
    const data = document.querySelector(".article-sidebar")?.dataset;
    const url = safeStoryUrl(data?.recommend);
    const thumbnail = safeStoryImage(data?.recommendImage);
    if (!url || !thumbnail || url === location.pathname || !data.recommendTitle) return;
    if ([...body.querySelectorAll("a[href]")].some((link) => link.pathname === url)) return;
    const link = document.createElement("a");
    link.className = "article-recommendation";
    link.href = url;
    link.setAttribute("aria-label", data.recommendTitle);
    const copy = document.createElement("span");
    copy.className = "article-recommendation__copy";
    appendText(copy, "span", "article-recommendation__title", data.recommendTitle);
    appendText(copy, "span", "article-recommendation__summary", data.recommendSummary);
    appendText(copy, "span", "article-recommendation__source", "presence.news");
    const image = new Image(320, 180);
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    const art = document.createElement("span");
    art.className = "article-recommendation__art";
    image.addEventListener("error", () => art.remove(), { once: true });
    image.src = thumbnail;
    art.append(image);
    if (seriesImage.test(thumbnail)) appendCredit(art, data.recommendBadge);
    link.append(copy, art);
    target.before(link);
  };

  const articleIcon = (path, viewBox = "0 0 24 24") => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("aria-hidden", "true");
    const line = document.createElementNS(svg.namespaceURI, "path");
    line.setAttribute("d", path);
    svg.append(line);
    return svg;
  };

  // Resolve article paths against the current catalog before displaying saved items.
  const savedKey = "presence-saved-v1";
  const progressKey = "presence-positions-v1";
  // Resolve only the routes present on this page. Reading a single article
  // shouldn't need to download the whole archive or rewrite other saved data.
  const previousPaths = new Map();
  const registerPaths = (url, previous) => {
    if (!safeStoryUrl(url) || !Array.isArray(previous)) return;
    for (const path of previous) if (safeStoryUrl(path)) previousPaths.set(path, url);
  };
  for (const story of stories) registerPaths(story.url, story.previousUrls);
  for (const item of document.querySelectorAll("[data-previous-urls]")) {
    const url = item === readingArticle ? location.pathname : item.querySelector("h2 a")?.pathname;
    registerPaths(url, item.dataset.previousUrls.split(" "));
  }
  const currentEntry = (entry) => {
    if (typeof entry === "string") return previousPaths.get(entry) || entry;
    const url = previousPaths.get(entry?.url);
    return url ? { ...entry, url } : entry;
  };
  const getList = (key) => {
    try {
      const data = JSON.parse(localStorage.getItem(key));
      if (!Array.isArray(data)) return [];
      return previousPaths.size ? data.map(currentEntry) : data;
    } catch {
      return [];
    }
  };
  const bookmarks = () => new Set(getList(savedKey).filter(safeStoryUrl));
  const positions = () => getList(progressKey).filter((entry) =>
    safeStoryUrl(entry?.url) && Number.isInteger(entry.percent) && entry.percent > 0 && entry.percent < 100 &&
    Number.isInteger(entry.block) && entry.block >= 0 && entry.offset >= 0 && entry.offset <= 1 &&
    Number.isFinite(entry.offset) &&
    (entry.gap == null || (Number.isFinite(entry.gap) && entry.gap >= 0 && entry.gap <= 1))
  );
  const storeList = (key, values) => {
    try {
      if (values.length) localStorage.setItem(key, JSON.stringify(values));
      else localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  };

  const readKey = "presence-read-v1";
  const readStories = () => new Set(getList(readKey).filter(safeStoryUrl));
  const showRead = (root = document) => {
    const read = readStories();
    root.querySelectorAll(".news-card, .front-page article, .latest-row, .search-hit, .archive-row, .library-row").forEach(row => {
      const link = row.querySelector("h2 a, h3 a");
      if (!link) return;
      row.classList.toggle("story-read", read.has(link.pathname));
      if (row.classList.contains("story-read")) link.setAttribute("aria-label", link.textContent + ", read");
      else link.removeAttribute("aria-label");
    });
  };
  const markRead = (url, complete) => {
    const values = readStories();
    if (values.has(url) === complete) return true;
    if (complete) values.add(url);
    else values.delete(url);
    if (!storeList(readKey, [...values].slice(-1000))) return false;
    window.dispatchEvent(new Event("presence-read"));
    return true;
  };
  window.addEventListener("storage", event => { if (!event.key || event.key === readKey) showRead(); });
  window.addEventListener("pageshow", () => showRead());

  const bookmarkPath = "M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5z";
  let messageTimer;
  const announce = (message, undo) => {
    let notice = document.querySelector(".reader-notice");
    if (!notice) {
      notice = appendText(document.body, "div", "reader-notice", "");
      notice.setAttribute("role", "status");
    }
    notice.textContent = message;
    clearTimeout(messageTimer);
    const clear = () => { notice.textContent = ""; };
    messageTimer = setTimeout(clear, undo ? 10000 : 3000);
    if (!undo) return;
    const action = appendText(notice, "button", "reader-notice__undo", "Undo");
    action.type = "button";
    action.setAttribute("aria-keyshortcuts", "Control+z Meta+z");
    action.addEventListener("click", undo);
    const pause = () => clearTimeout(messageTimer);
    const restart = () => {
      if (!action.isConnected || action.matches(":hover, :focus")) return;
      pause();
      messageTimer = setTimeout(clear, 10000);
    };
    action.addEventListener("focus", pause);
    action.addEventListener("blur", restart);
    action.addEventListener("pointerenter", pause);
    action.addEventListener("pointerleave", restart);
  };
  const updateMark = (button, selected) => {
    button.setAttribute("aria-pressed", String(selected));
    button.title = selected ? "Remove from saved" : "Save for later";
    const text = button.querySelector("span");
    if (text) text.textContent = selected ? "Saved" : "Save";
  };
  let saved = bookmarks();
  const syncSaved = () => {
    saved = bookmarks();
    document.querySelectorAll("[data-mark]").forEach((button) => updateMark(button, saved.has(button.dataset.mark)));
    document.querySelector(".nav-saved")?.classList.toggle("has-saved", saved.size > 0);
  };

  const makeBookmark = (url, title, withLabel = false) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "bookmark";
    button.dataset.mark = url;
    button.setAttribute("aria-label", "Save " + title);
    button.append(articleIcon(bookmarkPath, withLabel ? undefined : "4 0 16 24"));
    if (withLabel) appendText(button, "span", "", "");
    updateMark(button, saved.has(url));
    button.addEventListener("click", () => {
      const next = bookmarks();
      const removing = next.delete(url);
      if (!removing) next.add(url);
      if (!storeList(savedKey, [...next])) {
        announce("Can’t update bookmarks. Allow site storage in your browser.");
        return;
      }
      syncSaved();
      if (!removing && window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
        button.querySelector("svg")?.animate?.(
          [{ transform: "scale(.8)" }, { transform: "scale(1.17)" }, { transform: "scale(1)" }],
          { duration: 330, easing: "ease-out" }
        );
      }
      if (library && removing) offerRestore(savedKey, url);
      else announce(removing ? "Removed from saved" : "Saved in this browser");
      if (library) renderLibrary(button);
    });
    return button;
  };

  const addReadingSize = (body, preserve) => {
    const preference = "presence-text-size-v1";
    const choices = [90, 100, 115, 130, 150];
    const readSize = () => {
      try {
        const size = Number(localStorage.getItem(preference));
        if (choices.includes(size)) return size;
      } catch {}
      return 100;
    };
    const picker = document.createElement("details");
    picker.className = "reading-size";
    const summary = appendText(picker, "summary", "", "");
    appendText(summary, "span", "", "Aa");
    summary.title = "Text size";
    const panel = appendText(picker, "div", "reading-size__panel", "");
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", "Article text size");
    appendText(panel, "span", "reading-size__label", "Text size");
    const reset = appendText(panel, "button", "reading-size__reset", "Reset");
    const down = appendText(panel, "button", "reading-size__step", "−");
    const value = appendText(panel, "output", "", "");
    const up = appendText(panel, "button", "reading-size__step", "+");
    let current;
    const apply = (size, initial = false) => {
      if (current === size) return;
      current = size;
      const resize = () => { body.dataset.textSize = size; };
      if (initial) resize();
      else preserve(resize);
      value.textContent = size + "%";
      summary.setAttribute("aria-label", "Text size, " + value.textContent);
      down.setAttribute("aria-disabled", String(size === choices[0]));
      up.setAttribute("aria-disabled", String(size === choices.at(-1)));
      reset.setAttribute("aria-disabled", String(size === 100));
    };
    const setup = (button, label, step) => {
      button.type = "button";
      button.setAttribute("aria-label", label);
      button.addEventListener("click", () => {
        if (button.getAttribute("aria-disabled") === "true") return;
        apply(step ? choices[choices.indexOf(current) + step] : 100);
        try {
          if (current === 100) localStorage.removeItem(preference);
          else localStorage.setItem(preference, String(current));
        } catch {
          announce("Text size changed for this page only.");
        }
      });
    };
    setup(reset, "Reset text size", 0);
    setup(down, "Decrease text size", -1);
    setup(up, "Increase text size", 1);
    picker.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !picker.open) return;
      event.preventDefault();
      picker.open = false;
      summary.focus({ preventScroll: true });
    });
    const closeOutside = (event) => {
      if (picker.open && !picker.contains(event.target)) picker.open = false;
    };
    document.addEventListener("click", closeOutside);
    document.addEventListener("focusin", closeOutside);
    window.addEventListener("storage", (event) => {
      if (!event.key || event.key === preference) apply(readSize());
    });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) apply(readSize());
    });
    readingProgress.append(picker);
    apply(readSize(), true);
  };

  // Keep the reading anchor relative to a paragraph so it also works after
  // changing font size or switching orientation. Never move a reader on entry
  // unless they followed a Continue reading link.
  const trackReading = (body, ready) => {
    const url = safeStoryUrl(location.pathname);
    if (!url || !articleMeta) return;
    const blocks = [...body.children].filter((el) => !el.classList.contains("article-recommendation"));
    const currentPosition = () => positions().find((entry) => entry.url === url && blocks[entry.block]);
    let resume;
    let timer;
    let dirty = false;
    let visible;
    let atProfile = !!document.querySelector(".author:target");
    window.addEventListener("hashchange", () => {
      visible = null;
      atProfile = !!document.querySelector(".author:target");
    });
    const inset = readingEdge;
    // The top reading line can fall between paragraphs or on a related story.
    // Keep that space proportional when the viewport changes between visits.
    const gapBefore = (i, rect) => i ? Math.max(0, rect.top - blocks[i - 1].getBoundingClientRect().bottom) : 0;
    const findAnchor = (top) => {
      const block = blocks.findIndex((el) => el.getBoundingClientRect().bottom > top);
      if (block === -1) return null;
      const rect = blocks[block].getBoundingClientRect();
      if (rect.top > top) {
        const space = gapBefore(block, rect);
        return { block, offset: 0, gap: space ? Math.min(1, (rect.top - top) / space) : 0 };
      }
      return { block, offset: (top - rect.top) / rect.height };
    };
    const rememberView = (anchor) => {
      visible = { anchor, width: innerWidth, y: scrollY };
    };
    const scrollToAnchor = (anchor) => {
      const { block, offset, gap } = anchor;
      const rect = blocks[block].getBoundingClientRect();
      const distance = gap ? -gap * gapBefore(block, rect) : offset * rect.height;
      window.scrollBy({top: rect.top + distance - inset(), behavior: "instant"});
      rememberView(anchor);
    };
    // Only reflow a settled reading position. A scroll still in progress wins.
    const reflow = () => {
      if (!visible || visible.width === innerWidth || window.matchMedia("print").matches) return;
      if (dirty && Math.abs(scrollY - visible.y) > 1) visible = null;
      else scrollToAnchor(visible.anchor);
    };
    window.addEventListener("resize", reflow);
    const preserve = (resize) => {
      const top = inset();
      const bounds = body.getBoundingClientRect();
      const anchor = bounds.top <= top && bounds.bottom > top ? findAnchor(top) : null;
      resize();
      if (anchor) scrollToAnchor(anchor);
      else if (bounds.bottom <= top) {
        window.scrollBy({top: body.getBoundingClientRect().bottom - bounds.bottom, behavior: "instant"});
      }
    };
    addReadingSize(body, preserve);
    window.PresenceReading?.start({body, blocks, url, preserve, announce, articleIcon,
      getList, storeList, safeStoryUrl, markRead, readStories});
    const savePosition = (position) => {
      const rest = positions().filter((entry) => entry.url !== url);
      const next = position ? [position, ...rest].slice(0, 20) : rest;
      if (storeList(progressKey, next)) updateResume(position);
    };
    const capture = () => {
      clearTimeout(timer);
      if (!dirty) return;
      reflow();
      visible = null;
      dirty = false;
      const top = inset();
      const bounds = body.getBoundingClientRect();
      if (bounds.top > top) return;
      if (bounds.bottom <= innerHeight + 1) {
        // Visiting the bio from the byline should leave an unfinished story in the library.
        if (!atProfile) {
          if (!document.body.hasAttribute("data-keep-unread") && bounds.bottom >= top) markRead(url, true);
          savePosition(null);
        }
        return;
      }
      atProfile = false;
      const anchor = findAnchor(top);
      if (!anchor) return;
      const percent = Math.max(1, calculateReadingProgress());
      rememberView(anchor);
      savePosition({ url, ...anchor, percent });
    };
    const restore = async () => {
      await ready;
      const previous = currentPosition();
      if (!previous) return;
      const anchor = blocks[previous.block];
      scrollToAnchor(previous);
      anchor.tabIndex = -1;
      anchor.focus({ preventScroll: true });
    };
    const updateResume = (position) => {
      if (!position) {
        if (resume) preserve(() => resume.remove());
        resume = null;
        return;
      }
      if (!resume) {
        // Adding the button reserves space below the credits. Keep the line
        // being read in view, including on browsers without scroll anchoring.
        preserve(() => {
          resume = appendText(articleMeta, "button", "resume-reading", "");
        });
        resume.type = "button";
        resume.addEventListener("click", restore);
      }
      resume.textContent = "Continue reading · " + position.percent + "%";
    };
    const syncResume = () => updateResume(currentPosition());
    syncResume();
    if (location.hash === "#resume" && performance.getEntriesByType("navigation")[0]?.type !== "back_forward") {
      restore();
      history.replaceState(history.state, "", location.pathname + location.search);
    }
    window.addEventListener("storage", (event) => {
      if (!event.key || event.key === progressKey) syncResume();
    });
    window.addEventListener("pageshow", syncResume);
    window.addEventListener("scroll", () => {
      dirty = true;
      clearTimeout(timer);
      timer = setTimeout(capture, 250);
    }, {passive: true});
    window.addEventListener("pagehide", capture);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) capture();
    });
  };

  // Render each keystroke immediately, but coalesce rapid history writes.
  // WebKit can otherwise reject further updates and interrupt filtering.
  const saveSearchState = (() => {
    let pending;
    let timer;
    let lastWrite = -Infinity;
    const flush = () => {
      clearTimeout(timer);
      if (!pending) return;
      const { state, url } = pending;
      pending = null;
      lastWrite = performance.now();
      try {
        history.replaceState(state, "", url);
      } catch (error) {
        if (error.name !== "SecurityError") throw error;
      }
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("popstate", () => { pending = null; });
    const schedule = (state, url) => {
      pending = { state, url };
      clearTimeout(timer);
      const delay = 160 - (performance.now() - lastWrite);
      if (delay <= 0) flush();
      else timer = setTimeout(flush, delay);
    };
    schedule.flush = flush;
    return schedule;
  })();

  const library = document.querySelector("[data-library]");
  const librarySearch = library?.querySelector("input");
  const previousList = library && history.state?.readingList;
  const quoteKey = "presence-quotes-v1";
  const savedQuotes = () => window.PresenceReading?.loadQuotes(getList, safeStoryUrl) || [];
  let activeList = ["bookmarks", "continue-reading", "quotes"].includes(previousList?.tab)
    ? previousList.tab
    : library && !saved.size && positions().length ? "continue-reading"
    : library && !saved.size && savedQuotes().length ? "quotes" : "bookmarks";
  if (librarySearch && typeof previousList?.query === "string") {
    librarySearch.value = previousList.query.slice(0, librarySearch.maxLength);
  }
  // Keep the filter with this history entry, out of the URL and other tabs.
  const updateLibraryView = () => {
    const readingList = { tab: activeList, query: librarySearch.value };
    saveSearchState({ ...history.state, readingList }, location.href);
    renderLibrary();
  };
  // Keep the last unfiltered display order through a run of deletions. Two
  // tabs can undo neighbouring rows in either order, so indices alone drift.
  const listOrder = new Map();
  const rememberOrder = (key, urls) => {
    const previous = listOrder.get(key) || [];
    let matched = 0;
    for (const url of previous) if (url === urls[matched]) matched++;
    if (matched !== urls.length) listOrder.set(key, urls);
  };
  const offerRestore = (key, entry) => {
    const progress = key === progressKey;
    const url = progress ? entry.url : entry;
    const order = listOrder.get(key) || [];
    const older = new Set(order.slice(order.indexOf(url) + 1));
    announce(progress ? "Reading position removed" : "Bookmark removed", () => {
      const current = progress ? positions() : [...bookmarks()];
      if (!current.some((item) => (progress ? item.url : item) === url)) {
        if (progress && current.length >= 20) {
          announce("Reading history is full. Newer positions were kept.");
          return;
        }
        // Positions are stored newest first, bookmarks oldest first.
        if (progress) {
          const next = current.findIndex((item) => older.has(item.url));
          current.splice(next < 0 ? current.length : next, 0, entry);
        } else {
          current.splice(current.findLastIndex((item) => older.has(item)) + 1, 0, entry);
        }
        if (!storeList(key, current)) {
          announce("Couldn’t restore this story. Check your browser’s storage settings.");
          return;
        }
      }
      syncSaved();
      renderLibrary(null, key);
      const restored = [...library.querySelectorAll(".library-row h3 a")].find((link) => link.pathname === url);
      const tab = library.querySelector('.library-switch [aria-pressed="true"]');
      (restored || tab).focus({ preventScroll: true });
      announce(progress ? "Reading position restored" : "Bookmark restored");
    });
  };
  if (library) document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.altKey || event.shiftKey || event.isComposing ||
        !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z" ||
        event.target.closest?.("input, textarea, [contenteditable=true]")) return;
    const undo = document.querySelector(".reader-notice__undo");
    if (undo) {
      event.preventDefault();
      undo.click();
    }
  });

  const renderLibrary = (trigger, changedKey) => {
    if (!library) return;
    const catalog = new Map(stories.map((story) => [story.url, story]));
    const ongoing = library.querySelector("#continue-reading");
    const list = library.querySelector("#bookmarks .library-rows");
    const reading = ongoing.querySelector(".library-rows");
    const empty = library.querySelector(".library-empty");
    const addRow = (container, story, position) => {
      const row = document.createElement("article");
      row.className = "library-row";
      const copy = document.createElement("div");
      const heading = document.createElement("h3");
      const link = makeStoryLink(story);
      if (position) link.hash = "resume";
      heading.append(link);
      copy.append(heading);
      const meta = appendStoryMeta(copy, story);
      if (position) {
        const label = appendText(meta, "span", "library-percent", position.percent + "% read");
        meta.prepend(label);
      }
      if (story.thumbnail) {
        const image = storyImageLink({ ...story, image: story.thumbnail }, "archive-thumb");
        image.href = link.href;
        if (position) {
          const progress = document.createElement("progress");
          progress.max = 100;
          progress.value = position.percent;
          progress.setAttribute("aria-hidden", "true");
          image.append(progress);
        }
        row.append(image);
      }
      row.append(copy);
      if (position) {
        const dismiss = appendText(row, "button", "bookmark", "");
        dismiss.type = "button";
        dismiss.append(articleIcon("M5 5l14 14M5 19 19 5", "4 2 16 24"));
        dismiss.title = "Forget reading position";
        dismiss.setAttribute("aria-label", "Forget reading position for " + story.title);
        dismiss.addEventListener("click", () => {
          const items = positions();
          const index = items.findIndex((entry) => entry.url === story.url);
          if (index === -1) return renderLibrary(dismiss);
          const [removed] = items.splice(index, 1);
          if (storeList(progressKey, items)) {
            renderLibrary(dismiss);
            offerRestore(progressKey, removed);
          } else announce("Couldn’t remove reading position");
        });
      } else {
        row.append(makeBookmark(story.url, story.title));
      }
      container.append(row);
    };
    const terms = searchTerms(librarySearch.value);
    const matches = (url) => {
      const item = catalog.get(url);
      if (!item) return false;
      return matchesTerms({ searchText: storySearchText(item) }, terms);
    };
    const unfinished = positions();
    const marked = [...saved].reverse();
    rememberOrder(progressKey, unfinished.map((entry) => entry.url));
    rememberOrder(savedKey, marked);
    const recent = unfinished.filter((entry) => matches(entry.url));
    const selected = marked.filter(matches);
    const quotes = savedQuotes().filter(q => catalog.has(q.url) &&
      matchesTerms({searchText: storySearchText(catalog.get(q.url)) + " " + normalizeSearch(q.text)}, terms));
    const quotePanel = library.querySelector("#quotes");
    const quoteList = quotePanel.querySelector(".library-rows");
    const quoting = activeList === "quotes";
    quotePanel.hidden = !quoting;
    const inProgress = activeList === "continue-reading";
    ongoing.hidden = !inProgress;
    list.parentElement.hidden = inProgress || quoting;
    library.querySelectorAll(".library-switch button").forEach((tab) => {
      const name = tab.getAttribute("aria-controls");
      tab.setAttribute("aria-pressed", String(name === activeList));
      tab.querySelector("span").textContent = name === "bookmarks" ? selected.length : name === "quotes" ? quotes.length : recent.length;
    });
    // Updates in the other list only change its count.
    if (changedKey && changedKey !== (quoting ? quoteKey : inProgress ? progressKey : savedKey)) return;
    const container = inProgress ? reading : list;
    const focus = trigger || document.activeElement;
    const previous = focus?.closest(".library-row");
    const focusIndex = previous ? [...container.children].indexOf(previous) : -1;
    list.replaceChildren();
    reading.replaceChildren();
    quoteList.replaceChildren();
    if (quoting) {
      window.PresenceReading?.renderQuotes({quoteList, quotes, catalog, announce, storeList, savedQuotes, renderLibrary});
    } else if (inProgress) {
      recent.forEach((entry) => addRow(reading, catalog.get(entry.url), entry));
    } else {
      selected.forEach((url) => addRow(list, catalog.get(url)));
    }
    showRead(library);
    empty.hidden = Boolean(list.childElementCount || reading.childElementCount || quoteList.childElementCount);
    if (!empty.hidden) {
      if (terms.length) {
        empty.textContent = keywordHint(terms) || "No matches in this list. ";
        const clear = appendText(empty, "button", "archive-correction", "Clear search");
        clear.type = "button";
        clear.addEventListener("click", () => {
          librarySearch.value = "";
          updateLibraryView();
          librarySearch.focus();
        });
      } else {
        empty.textContent = quoting ? "Select text in an article to save a quote here. " : inProgress ? "Unfinished stories will appear here as you read. "
          : "Use the bookmark icon on any story to save it here. ";
        appendText(empty, "a", "", "Browse news").href = "/news/";
      }
    }
    if (focusIndex >= 0) {
      const link = previous.querySelector("h3 a");
      const rows = [...container.children];
      const same = rows.find((row) => row.querySelector("h3 a").href === link.href);
      const next = same || rows[Math.min(focusIndex, rows.length - 1)];
      const target = next?.querySelector(focus === link ? "h3 a" : "button");
      (target || library.querySelector('.library-switch [aria-pressed="true"]')).focus();
    }
  };
  librarySearch?.addEventListener("input", updateLibraryView);
  library?.querySelectorAll(".library-switch button").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeList = tab.getAttribute("aria-controls");
      updateLibraryView();
    });
  });

  syncSaved();
  window.addEventListener("storage", (event) => {
    if (!event.key || event.key === savedKey) syncSaved();
    if (!event.key || event.key === savedKey || event.key === progressKey || event.key === quoteKey) renderLibrary(null, event.key);
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      syncSaved();
      renderLibrary();
    }
  });

  const addContents = (tools, headings) => {
    const contents = document.createElement("details");
    const summary = appendText(contents, "summary", "", "");
    const label = appendText(summary, "span", "", "In this article");
    summary.prepend(articleIcon("M3 6h1m4 0h13M3 12h1m4 0h13M3 18h1m4 0h13"));
    const list = document.createElement("ol");
    if (headings.some((heading) => /^\d{1,2}[.):]\s/.test(heading.textContent.trim()))) {
      list.className = "numbered-headings";
      list.setAttribute("role", "list");
    }
    headings.forEach((heading) => {
      const label = heading.textContent.trim();
      if (!heading.id) {
        const base = "section-" + normalize(label).replaceAll(" ", "-");
        let id = base;
        for (let n = 2; document.getElementById(id); n++) id = base + "-" + n;
        heading.id = id;
      }
      const item = document.createElement("li");
      const link = appendText(item, "a", "", label);
      link.href = "#" + heading.id;
      link.addEventListener("click", (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        contents.open = false;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      });
      list.append(item);
    });
    contents.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && contents.open) {
        contents.open = false;
        summary.focus();
      }
    });
    contents.append(list);
    tools.append(contents);
    return { contents, summary, label, list };
  };

  const addSectionPicker = (tools, headings) => {
    const { contents, summary, label, list } = addContents(readingProgress, headings);
    contents.className = "reading-sections";
    contents.hidden = true;
    const links = [...list.querySelectorAll("a")];
    const top = appendText(contents, "a", "reading-sections__top", "Back to top");
    contents.insertBefore(top, list);
    top.href = "#main";
    top.addEventListener("click", () => { contents.open = false; });

    const dismiss = (event) => {
      if (contents.open && !contents.contains(event.target)) contents.open = false;
    };
    document.addEventListener("click", dismiss);
    document.addEventListener("focusin", dismiss);
    contents.addEventListener("toggle", () => {
      if (!contents.open) return;
      const active = list.querySelector('[aria-current="location"]');
      list.scrollTop = active ? active.offsetTop - (list.clientHeight - active.offsetHeight) / 2 : 0;
    });

    let current = -2;
    updateSections = () => {
      const edge = readingProgress.getBoundingClientRect().bottom;
      const pastTools = tools.getBoundingClientRect().bottom <= edge;
      if (!pastTools) {
        if (!contents.hidden) {
          contents.open = false;
          contents.hidden = true;
        }
        return;
      }
      if (contents.hidden) contents.hidden = false;
      const index = headings.findLastIndex((heading) => heading.getBoundingClientRect().top <= edge + 24);
      if (current === index) return;
      links[current]?.removeAttribute("aria-current");
      current = index;
      links[current]?.setAttribute("aria-current", "location");
      label.textContent = current < 0 ? "In this article" : links[current].textContent;
      summary.setAttribute("aria-label", current < 0 ? "In this article" : "In this article, current section: " + label.textContent);
    };
  };

  const enableImageViewer = () => {
    if (!window.HTMLDialogElement?.prototype.showModal) return;
    const pictures = [...readingArticle.querySelectorAll(".article__hero-media img, .article__image > img:only-child")];
    if (!pictures.length) return;

    const viewer = document.createElement("dialog");
    viewer.className = "figure-viewer";
    viewer.setAttribute("aria-label", "Image viewer");
    const toolbar = appendText(viewer, "div", "figure-viewer__tools", "");
    const control = (parent, name, icon, text = "") => {
      const button = appendText(parent, "button", "figure-viewer__button", "");
      button.type = "button";
      button.setAttribute("aria-label", name);
      button.title = name;
      button.append(articleIcon(icon));
      if (text) appendText(button, "span", "", text);
      return button;
    };
    const multiple = pictures.length > 1;
    let previous, next, counter;
    if (multiple) {
      previous = control(toolbar, "Previous image", "M20 12H4m7-7-7 7 7 7");
      counter = appendText(toolbar, "span", "figure-viewer__count", "");
      counter.setAttribute("role", "status");
      next = control(toolbar, "Next image", "M4 12h16m-7-7 7 7-7 7");
    }
    const lens = "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5M7 10.5h7";
    const zoom = control(toolbar, "Zoom in", lens, "Zoom in");
    zoom.classList.add("figure-viewer__zoom");
    const close = control(toolbar, "Close", "M5 5l14 14M19 5 5 19", "Close");
    close.autofocus = true;
    const canvas = appendText(viewer, "div", "figure-viewer__canvas", "");
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "region");
    canvas.setAttribute("aria-label", "Image");
    const caption = appendText(viewer, "div", "figure-viewer__caption", "");
    const description = appendText(caption, "p", "", "");
    description.setAttribute("aria-hidden", "true"); // The same description is available on the image.
    const locate = control(caption, "View in article", "M5 5h14v14H5zM9 10h6M9 14h4", "View in article");

    let index = 0;
    let full;
    let drag;
    const setZoom = (enlarged) => {
      viewer.classList.toggle("is-enlarged", enlarged);
      const label = enlarged ? "Fit image" : "Zoom in";
      zoom.setAttribute("aria-label", label);
      zoom.title = label;
      zoom.lastChild.textContent = label;
      zoom.querySelector("path").setAttribute("d", lens + (enlarged ? "" : "M10.5 7v7"));
      if (!enlarged) full.removeAttribute("width");
    };
    const select = (position) => {
      index = (position + pictures.length) % pictures.length;
      const image = pictures[index];
      const cover = !!image.closest(".article__hero-media");
      if (counter) counter.textContent = (index + 1) + " / " + pictures.length;
      caption.hidden = cover;
      description.textContent = cover ? "" : image.alt;
      description.scrollTop = 0;
      drag = null;
      const photo = new Image();
      full = photo;
      setZoom(false);
      photo.alt = image.alt;
      photo.draggable = false;
      zoom.disabled = true;
      canvas.setAttribute("aria-busy", "true");
      canvas.replaceChildren(photo);
      photo.onload = () => {
        if (photo !== full) return;
        canvas.removeAttribute("aria-busy");
        zoom.disabled = false;
      };
      photo.onerror = () => {
        if (photo !== full) return;
        if (cover && image.naturalWidth && image.currentSrc && image.currentSrc !== photo.src) {
          photo.src = image.currentSrc;
          return;
        }
        canvas.removeAttribute("aria-busy");
        const notice = document.createElement("div");
        notice.setAttribute("role", "status");
        notice.className = "figure-viewer__error";
        appendText(notice, "p", "", "This image couldn’t load.");
        const retry = appendText(notice, "button", "figure-viewer__button", "Try again");
        retry.type = "button";
        retry.onclick = () => {
          canvas.focus({ preventScroll: true });
          select(index);
        };
        canvas.replaceChildren(notice);
      };
      // The cover can have a small animated preview. Inline diagrams can have a sharper source.
      if (!cover && image.srcset) photo.srcset = image.srcset;
      photo.src = coverSources.get(image) || image.src;
    };

    const toggleZoom = (event) => {
      if (zoom.disabled) return;
      if (viewer.classList.contains("is-enlarged")) {
        setZoom(false);
        return;
      }
      const rect = full.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = event.target === full ? (event.clientX - rect.x) / rect.width : 0.5;
      const y = event.target === full ? (event.clientY - rect.y) / rect.height : 0.5;
      full.width = Math.round(Math.max(rect.width * 2, Math.min(full.naturalWidth, rect.width * 4)));
      setZoom(true);
      canvas.scrollLeft = full.clientWidth * x - canvas.clientWidth / 2;
      canvas.scrollTop = full.clientHeight * y - canvas.clientHeight / 2;
      canvas.focus({ preventScroll: true });
    };
    previous?.addEventListener("click", () => select(index - 1));
    next?.addEventListener("click", () => select(index + 1));
    zoom.addEventListener("click", toggleZoom);
    close.addEventListener("click", () => viewer.close());
    locate.addEventListener("click", () => {
      const target = pictures[index].closest(".figure-expand");
      viewer.close();
      target.focus({ preventScroll: true });
      const room = innerHeight - readingProgress.getBoundingClientRect().bottom - 32;
      target.scrollIntoView({ block: target.offsetHeight > room ? "start" : "center", behavior: "instant" });
    });
    viewer.addEventListener("keydown", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || (event.shiftKey && event.key !== "+")) return;
      const enlarged = viewer.classList.contains("is-enlarged");
      if (multiple && !enlarged && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        const to = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: pictures.length - 1 };
        select(to[event.key]);
        if (event.target === locate && caption.hidden) close.focus();
      } else if (enlarged ? ["-", "0"].includes(event.key) : ["+", "="].includes(event.key)) {
        event.preventDefault();
        toggleZoom(event);
      }
    });

    // Swipes change slides only while the whole image fits. Keep native panning and pinch zoom.
    let swipe;
    let suppressClick = false;
    const horizontalSwipe = (point, threshold) => swipe &&
      Math.abs(point.clientX - swipe.clientX) > Math.max(threshold, Math.abs(point.clientY - swipe.clientY) * 1.5);
    canvas.addEventListener("pointerdown", (event) => {
      drag = swipe = null;
      suppressClick = false;
      if (!event.isPrimary || event.button || event.target.closest("button")) return;
      if (!viewer.classList.contains("is-enlarged")) {
        if (multiple && event.pointerType !== "mouse") swipe = event;
      } else if (event.pointerType === "mouse" && event.target === full) {
        drag = { x: event.clientX, y: event.clientY, left: canvas.scrollLeft, top: canvas.scrollTop };
        full.setPointerCapture(event.pointerId);
      }
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!drag || !full.hasPointerCapture(event.pointerId)) return;
      const dx = drag.x - event.clientX;
      const dy = drag.y - event.clientY;
      if (!suppressClick && Math.hypot(dx, dy) < 4) return;
      suppressClick = true;
      canvas.scrollTo(drag.left + dx, drag.top + dy);
    });
    // A native fling can swallow the next tap on a gallery control. Only claim
    // the horizontal movement of one finger once its direction is clear.
    if (multiple) canvas.addEventListener("touchmove", (event) => {
      if (event.cancelable && event.touches.length === 1 && horizontalSwipe(event.touches[0], 8)) {
        event.preventDefault();
      }
    }, { passive: false });
    canvas.addEventListener("pointercancel", () => { swipe = drag = null; });
    canvas.addEventListener("pointerup", (event) => {
      if (swipe?.pointerId === event.pointerId && horizontalSwipe(event, 44)) {
        suppressClick = true;
        select(index + (event.clientX < swipe.clientX ? 1 : -1));
      }
      swipe = drag = null;
    });
    viewer.addEventListener("click", (event) => {
      if (suppressClick && canvas.contains(event.target) && event.detail) return;
      if (event.target === full) toggleZoom(event);
      else if (event.target === canvas || event.target === viewer) viewer.close();
    });
    viewer.addEventListener("close", () => {
      if (viewer.open) return;
      canvas.replaceChildren();
      full = drag = swipe = null;
    });

    pictures.forEach((image, i) => {
      const media = image.closest("picture") || image;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "figure-expand";
      button.setAttribute("aria-haspopup", "dialog");
      const number = multiple ? " " + (i + 1) + " of " + pictures.length : "";
      button.setAttribute("aria-label", "Enlarge image" + number + (image.alt ? ": " + image.alt : ""));
      media.before(button);
      button.append(media, articleIcon("M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6"));
      button.addEventListener("click", () => {
        if (!viewer.isConnected) document.body.append(viewer);
        select(i);
        viewer.showModal();
      });
    });
  };

  const formatArticleHeader = () => {
    const category = readingArticle.querySelector(".article__cat");
    const names = category?.textContent.trim().split(" / ");
    if (names?.every((name) => /^(News|Crypto|Technology|Companies)$/.test(name))) {
      const section = names[0].toLowerCase();
      menu?.querySelector(`a[href="/${section}/"]`)?.setAttribute("aria-current", "location");
      category.replaceChildren();
      names.forEach((name, index) => {
        if (index) category.append(" / ");
        appendText(category, "a", "", name).href = "/" + name.toLowerCase() + "/";
      });
    }
  };

  const addCopyLink = (tools) => {
    const button = document.createElement("button");
    button.type = "button";
    button.append(articleIcon("M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19"));
    const label = appendText(button, "span", "", "Copy link");
    label.setAttribute("aria-live", "polite");
    let timer;
    button.addEventListener("click", async () => {
      const url = new URL(location.pathname, location.origin);
      try {
        await navigator.clipboard.writeText(url.href);
        label.textContent = "Copied";
        clearTimeout(timer);
        timer = setTimeout(() => { label.textContent = "Copy link"; }, 2000);
      } catch {
        const field = document.createElement("input");
        field.readOnly = true;
        field.setAttribute("aria-label", "Article link to copy");
        field.value = url.href;
        field.addEventListener("blur", () => field.remove());
        field.addEventListener("keydown", (event) => {
          if (event.key === "Escape") button.focus();
        });
        tools.append(field);
        field.focus();
        field.select();
      }
    });
    tools.append(button);
  };

  if (articleBody) {
    const tools = readingArticle.querySelector(".article-tools") || document.createElement("div");
    tools.className = "article-tools";
    const headings = [...articleBody.querySelectorAll(":scope > h2")];
    formatArticleHeader();
    enableImageViewer();
    if (headings.length >= 2) {
      addContents(tools, headings);
      addSectionPicker(tools, headings);
    }
    tools.append(makeBookmark(location.pathname, readingArticle.querySelector("h1").textContent, true));
    addCopyLink(tools);
    if (!tools.isConnected) articleBody.before(tools);

    // Insert the card before resolving deep links and saved reading positions.
    const target = headings.find((heading) => heading.id && "#" + heading.id === location.hash);
    addArticleRecommendation(articleBody);
    trackReading(articleBody, document.fonts.ready);
    if (target && performance.getEntriesByType("navigation")[0]?.type !== "back_forward") {
      document.fonts.ready.then(() => {
        requestAnimationFrame(() => {
          if (!target.matches(":target")) return;
          // Don't pull a reader back if they already moved away while loading.
          const top = target.getBoundingClientRect().top;
          if (window.scrollY === 0 || (top > -300 && top < window.innerHeight)) {
            target.scrollIntoView({ behavior: "instant" });
          }
        });
      });
    }
  }

  const appendStoryMeta = (parent, story) => {
    const meta = appendText(parent, "p", "story-author", "");
    if (story.author) appendText(meta, "span", "story-name", story.author + " ");
    const details = appendText(meta, "span", "story-details", "");
    const date = makeStoryTime(story);
    if (date) details.append(date);
    appendText(details, "span", "story-duration", story.readingTime);
    return meta;
  };

  const latestRoot = document.getElementById("latest-edits");
  const publishedStories = stories.filter((story) => !story.editionOf).sort((left, right) => (
    right.publishedAt - left.publishedAt ||
    (left.url < right.url ? -1 : left.url > right.url ? 1 : 0)
  ));
  const frontEligible = story => story.image && !story.coverBadge && story.promotable !== false;
  const editorialStories = publishedStories.filter(frontEligible);

  const storyImageLink = (story, className) => {
    const link = document.createElement("a");
    link.className = className;
    link.href = story.url || story.localUrl;
    link.tabIndex = -1;
    link.setAttribute("aria-label", story.title);
    const image = new Image(1280, 720);
    image.alt = story.imageAlt || "";
    image.loading = "lazy";
    link.append(image);
    image.src = story.image;
    if (seriesImage.test(story.image)) appendCredit(link, story.coverBadge);
    return link;
  };

  const newsTimes = latestRoot?.querySelectorAll(".latest-row__time[title]");
  if (newsTimes?.length) {
    const refreshAges = () => {
      const now = Date.now();
      newsTimes.forEach((time) => {
        const minutes = Math.floor((now - Date.parse(time.dateTime)) / 60000);
        let label = time.title;
        if (minutes >= 0) {
          if (minutes < 1) label = "Just now";
          else if (minutes < 60) label = `${minutes}m ago`;
          else if (minutes < 1440) label = `${Math.floor(minutes / 60)}h ago`;
          else label = `${Math.floor(minutes / 1440)}d ago`;
        }
        if (time.textContent !== label) time.textContent = label;
        time.setAttribute("aria-label", label === time.title ? label : `${label}, ${time.title}`);
      });
    };
    refreshAges();
    window.setInterval(refreshAges, 60000);
    window.addEventListener("pageshow", refreshAges);
  }

  const inEdition = new Set([...document.querySelectorAll(".front-page h2 a")].map(link => link.pathname));
  const ticker = document.querySelector("[data-story-ticker]");
  if (ticker && editorialStories.length) {
    const tickerStories = editorialStories.filter(item => !inEdition.has(item.url)).slice(0, 8);
    tickerStories.forEach(item => inEdition.add(item.url));
    const makeSequence = (hidden = false) => {
      const sequence = document.createElement("div");
      sequence.className = "story-ticker__sequence";
      if (hidden) sequence.setAttribute("aria-hidden", "true");

      tickerStories.forEach((story, index) => {
        const link = document.createElement("a");
        link.className = "story-ticker__item";
        link.href = story.url;
        if (hidden) link.tabIndex = -1;
        const label = document.createElement("span");
        label.textContent = index === 0 ? "More news" : story.category;
        link.append(label, document.createTextNode(story.title));
        sequence.append(link);
      });
      return sequence;
    };

    ticker.replaceChildren(makeSequence(), makeSequence(true));
    ticker.addEventListener("focusin", (event) => {
      const link = event.target;
      if (!link.matches(".story-ticker__item:focus-visible")) return;
      const inline = link.offsetWidth > ticker.parentElement.clientWidth ? "start" : "nearest";
      link.scrollIntoView({ block: "nearest", inline, behavior: "instant" });
    });
    ticker.closest(".story-ticker")?.classList.add("is-ready");
  }

  const { normalizeSearch, storySearchText, searchTerms, matchesTerm, matchesTerms, textLookup } = window.PresenceTerms || {};
  const keywordHint = (terms) => terms.length === 1 && !/[\p{L}\p{N}]/u.test(terms[0])
    ? "Enter a word or number to search. " : "";

  // Only offer one edit, and only if the resulting query has a real match.
  const oneEditAway = (a, b) => {
    if (Math.abs(a.length - b.length) > 1 || a === b) return false;
    let i = 0;
    while (a[i] === b[i]) i++;
    if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
    if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
    return a.slice(i + 1) === b.slice(i + 1) ||
      (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  };

  const suggestionWords = new WeakMap();
  const wordsFor = (item) => {
    if (!suggestionWords.has(item)) {
      const words = item.headline ? item.headline + " " + item.category :
        normalizeSearch([item.title, item.authors, item.category].join(" "));
      suggestionWords.set(item, [...new Set(words.split(" ").filter(word => word.length >= 4))]);
    }
    return suggestionWords.get(item);
  };
  const suggestedQuery = (terms, items, category = "all") => {
    if (!terms.some(term => term.length >= 4) || terms.length > 8) return "";
    const candidates = new Map();
    for (const item of items) {
      if (category !== "all" && item.category !== category) continue;
      // Only called on an empty result set. A lone term is already known
      // to be missing, so do not scan the summary of every story again.
      const missing = terms.length === 1 ? terms : terms.filter((term) => !matchesTerm(item.searchText, term));
      if (missing.length !== 1 || missing[0].length < 4) continue;
      for (const word of wordsFor(item)) {
        if (!oneEditAway(missing[0], word)) continue;
        const query = terms.map((term) => term === missing[0] ? word : term).join(" ");
        candidates.set(query, (candidates.get(query) || 0) + 1);
      }
    }
    return [...candidates].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  };

  // The static section pages load news.js after this shared script.
  if (document.querySelector("[data-listing]")) {
    window.PresenceReader = Object.freeze({ makeBookmark, syncSaved, getList, storeList, announce, readStories, showRead, registerPaths });
    window.PresenceSearch = Object.freeze({
      normalize, normalizeSearch, searchTerms, matchesTerms, keywordHint, suggestedQuery, saveSearchState
    });
  }

  renderLibrary();

  const archiveRoot = document.querySelector("[data-archive-grid]");
  if (!archiveRoot) return;

  const suggestions = document.querySelector("[data-search-suggestions]");
  const archiveStatus = document.querySelector("[data-archive-status]");
  const archiveControls = document.querySelector("[data-archive-controls]");
  const archiveMore = document.querySelector("[data-archive-more]");
  const archiveSearch = document.getElementById("archive-search");
  const clearSearch = document.querySelector(".search-clear");
  const archiveState = { items: [], visible: 24, category: "all", author: "" };

  if (!archiveSearch || !archiveStatus || !archiveControls || !archiveMore) return;

  const { readerCatalog, articleText } = document.querySelector("[data-reader-catalog]")?.dataset || {};
  const quickTerms = new Set(window.PresenceTerms.abbreviations);
  let quickTermsReady = false;
  const initialTotal = Number(frontStories?.dataset.count) || 0;
  const browseTotal = Number(frontStories?.dataset.featured) || initialTotal;
  let catalogReady = !readerCatalog;
  let catalogLoading = false;
  let catalogError = false;
  let focusAfterLoad = false;

  const normalizeArchiveHash = () => {
    if (window.location.hash !== "#future-archive") return;
    const section = document.getElementById("search");
    if (!section) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search + "#search");
    section.scrollIntoView();
  };

  window.addEventListener("hashchange", normalizeArchiveHash);
  normalizeArchiveHash();

  const archiveCategories = new Set(["all", "crypto", "technology", "companies"]);

  const restoreArchiveLocation = () => {
    const params = new URLSearchParams(window.location.search);
    const query = params.get("q") ?? params.get("author") ?? "";
    if (archiveSearch) archiveSearch.value = cleanText(query.trim(), 300) || "";
    archiveState.author = params.has("q") ? "" : normalize(archiveSearch.value);
    const category = params.get("topic") || "all";
    archiveState.category = archiveCategories.has(category) ? category : "all";
    const visible = Number(params.get("count"));
    archiveState.visible = Number.isSafeInteger(visible) && visible >= 24
      ? Math.min(visible, Math.max(24, initialTotal, archiveState.items.length))
      : 24;
  };

  const archiveLocation = (category, visible) => {
    const url = new URL(window.location.href);
    const query = archiveSearch?.value.trim() || "";
    url.searchParams.delete("author");
    url.searchParams.delete("q");
    if (query) url.searchParams.set(archiveState.author ? "author" : "q", query);
    if (category !== "all") url.searchParams.set("topic", category);
    else url.searchParams.delete("topic");
    if (visible > 24) url.searchParams.set("count", String(visible));
    else url.searchParams.delete("count");
    url.hash = suggestions ? "" : "search";
    return url;
  };
  const saveArchiveLocation = () => saveSearchState(null, archiveLocation(archiveState.category, archiveState.visible));

  // Archive and site search share the same story hierarchy and keyboard order.
  const makeArchiveRow = (item) => {
    const row = document.createElement("article");
    row.className = suggestions ? "search-hit" : "archive-row";
    if (item.image) row.append(storyImageLink(item, "archive-thumb"));

    const heading = appendText(row, "h3", "", "");
    appendText(heading, "a", "", item.title).href = item.localUrl;

    const meta = appendText(row, "p", "listing-meta", "");
    const publication = appendText(meta, "span", "", "");
    appendText(publication, "span", "listing-category", categoryLabel(item.category) + " ");
    const date = makeStoryTime(item);
    if (date) publication.append(date);

    meta.append(" ");
    const credit = appendText(meta, "span", "", "");
    if (item.authors) appendText(credit, "span", "", item.authors + " ");
    if (item.editor) appendText(credit, "span", "", "Editor · " + item.editor + " ");
    appendText(credit, "span", "story-duration", item.readingTime);

    row.append(makeBookmark(item.localUrl, item.title));
    return row;
  };

  // Keep the same link, image and bookmark for a story while a query is
  // refined or a slower index finishes loading. Discard off-screen results.
  const archiveRows = new Map();
  const displayArchiveRows = (items, focusNew = false) => {
    const previousCount = archiveRows.size;
    const visible = new Set(items.map(item => item.localUrl));
    for (const [url, row] of archiveRows) {
      if (visible.has(url)) continue;
      row.remove();
      archiveRows.delete(url);
    }
    let next = archiveRoot.firstElementChild;
    for (const item of items) {
      let row = archiveRows.get(item.localUrl);
      if (!row) {
        row = makeArchiveRow(item);
        archiveRows.set(item.localUrl, row);
      }
      if (row !== next) archiveRoot.insertBefore(row, next);
      next = row.nextElementSibling;
    }
    if (items.length) showRead(archiveRoot);
    if (focusNew) archiveRoot.children[previousCount]?.querySelector("h3 a")?.focus();
  };

  const projectResults = document.querySelector("[data-search-projects]");
  const projectIndex = document.getElementById("project-directory")?.content.textContent;
  const projectKey = value => normalizeSearch(value).replaceAll(" ", "");
  const projects = new Map();
  for (const project of JSON.parse(projectIndex || "[]")) {
    const labels = [project.name, project.ticker, ...project.aliases].filter(Boolean);
    projects.set(project.slug, { ...project, keys: labels.map(projectKey) });
  }

  const findProjects = (key) => {
    if (archiveState.author || !key) return [];
    const exact = [], partial = [];
    for (const project of projects.values()) {
      if (project.keys.includes(key)) exact.push(project);
      else if (key.length >= 2 && project.keys.some(value => value.startsWith(key))) partial.push(project);
    }
    // A ticker such as ETH should lead straight to its project, even if
    // other names start with the same letters.
    return (exact.length ? exact : partial).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  };

  const renderProjects = (matches) => {
    if (!projectResults) return;
    projectResults.replaceChildren();
    for (const project of matches.slice(0, 4)) {
      const link = appendText(projectResults, "a", "project-hit", "");
      link.href = `/projects/${project.slug}/`;
      const image = appendText(link, "img", "project-mark", "");
      image.alt = "";
      image.src = "/assets/img/projects/" + project.slug + (project.logo === "webp" ? ".webp" : ".svg");
      const copy = appendText(link, "span", "project-hit__copy", "");
      const label = appendText(copy, "strong", "", project.name);
      if (project.ticker && project.ticker !== project.name) {
        label.append(" ");
        appendText(label, "span", "project-ticker", project.ticker);
      }
      appendText(copy, "small", "", project.kind);
      appendText(link, "span", "project-hit__count", `${project.count} ${project.count === 1 ? "article" : "articles"}`);
    }
    projectResults.parentElement.hidden = !projectResults.childElementCount;
  };

  // A slow secondary search must never replace a focused result or change
  // its rank. Only append matches that did not match the catalog itself.
  let lookupText = null;
  let textTimer = 0;
  let loadingText = false;
  let textError = false;
  const searchArticleText = (terms, matches, key) =>
    articleText && !archiveState.author && terms.some(term => /[\p{L}\p{N}]/u.test(term)) &&
    (terms.length > 1 || [...terms[0]].length > 1) && !matches.some(project => project.keys.includes(key));
  const readIndex = async (url) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error("Archive unavailable");
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  };

  const loadCatalog = async () => {
    if (catalogLoading || catalogReady || catalogError) return;
    catalogLoading = true;
    try {
      const data = await readIndex(readerCatalog);
      if (!Array.isArray(data) || !data.length) throw new Error("Empty archive");
      const entries = [];
      let start = performance.now();
      for (const row of data) {
        const story = safeStory(row);
        if (!story) throw new Error("Invalid archive");
        registerPaths(story.url, story.previousUrls);
        entries.push(archiveItem(story));
        // Mobile readers must be able to type, clear or navigate while the
        // catalog is being prepared. Only expose the finished array.
        if (performance.now() - start > 10) {
          if (window.scheduler?.yield) await window.scheduler.yield();
          else await new Promise(resolve => setTimeout(resolve, 0));
          start = performance.now();
        }
      }
      archiveState.items = entries;
      quickTermsReady = data.every(row => typeof row.bodyTerms === "string");
      catalogReady = true;
    } catch {
      catalogError = true;
    } finally {
      catalogLoading = false;
    }
    const focusNew = focusAfterLoad && document.activeElement === archiveMore;
    focusAfterLoad = false;
    renderArchive({ append: true, focusNew });
  };

  const loadArticleText = async () => {
    textTimer = 0;
    loadingText = true;
    try {
      const index = await readIndex(articleText);
      lookupText = textLookup(index);
    } catch {
      textError = true;
    } finally {
      loadingText = false;
    }
    renderArchive({ append: true });
  };

  const retrySearch = () => {
    if (!catalogError && !textError) return;
    textError = catalogError = false;
    renderArchive({ append: true });
  };
  window.addEventListener("online", retrySearch);

  const filteredArchiveItems = (terms, matches, key, searchBody) => {
    const category = archiveState.category;
    const exactProjects = matches.filter(project => project.keys.includes(key));
    const projectSlugs = new Set(exactProjects.map(project => project.slug));
    const isTicker = exactProjects.some(project => projectKey(project.ticker) === key);
    const checks = terms.map(term => ({
      term, quick: quickTermsReady && quickTerms.has(term) ? " " + term + " " : "", urls: null
    }));
    const direct = [], related = [], body = [];
    for (const item of archiveState.items) {
      if (category !== "all" && item.category !== category) continue;
      if (archiveState.author) {
        if (byAuthor(item.authors, archiveState.author) || normalize(item.editor) === archiveState.author) direct.push(item);
      } else if (!terms.length) {
        // Only the unfiltered home feed is curated. Keep older stories
        // accessible through search, sections, authors and projects.
        if (category !== "all" || (!inEdition.has(item.localUrl) && (!frontStories || frontEligible(item)))) direct.push(item);
      } else if (projectSlugs.size && item.projects.some(slug => projectSlugs.has(slug))) {
        direct.push(item);
      } else if (!isTicker) {
        // Short tickers must not pick up substrings (HYPE in Hypergraph, for example).
        // Check each field at most once per term and resolve a posting
        // list at most once per query, even for long pasted headlines.
        let hits = direct;
        for (const check of checks) {
          if (matchesTerm(item.searchText, check.term)) {
            if (hits === direct && !matchesTerm(item.headline, check.term)) hits = related;
          } else if (searchBody && (check.quick ? item.bodyTerms.includes(check.quick) :
              (check.urls ??= lookupText(check.term)).has(item.localUrl))) {
            hits = body;
          } else {
            hits = null;
            break;
          }
        }
        hits?.push(item);
      }
    }
    return direct.concat(related, body);
  };

  const pageResults = document.querySelector("[data-search-pages]");
  const directory = document.getElementById("author-directory")?.content;
  const siteLinks = [];
  if (pageResults) {
    for (const link of document.querySelectorAll('#nav-menu a[href], .nav-account-link, .nav-saved, .footer__updates a[href="/newsletter/"]')) {
      const label = link.textContent.trim();
      const keywords = link.classList.contains("nav-saved") ? "bookmarks continue reading" : "";
      siteLinks.push({ label, href: link.href, searchText: normalize(label + " " + keywords) });
    }
    for (const profile of directory?.querySelectorAll("a[data-author]") || []) {
      const label = profile.dataset.author;
      siteLinks.push({ label, profile, searchText: normalizeSearch(label) });
    }
    siteLinks.push(
      { label: "Our team", href: "/about/#team", searchText: "our team authors" },
      { label: "Topics", href: "/topics/", searchText: "topics" },
      { label: "Advertise with us", href: "/contact/?reason=advertising#contact-form", searchText: "advertise advertising" }
    );
  }
  const renderMatchingPages = (terms) => {
    if (!pageResults) return;
    pageResults.replaceChildren();
    if (terms.length && archiveState.category === "all" && !archiveState.author) {
      const people = [];
      for (const link of siteLinks) {
        if (!matchesTerms(link, terms)) continue;
        if (link.profile) people.push(link);
        else appendText(pageResults, "a", "", link.label).href = link.href;
      }
      const query = normalizeSearch(archiveSearch.value);
      if (query.length > 1) {
        const rank = ({ searchText }) => {
          if (searchText === query) return -1;
          const index = searchText.indexOf(query);
          return index < 0 ? Infinity : index;
        };
        people.sort((a, b) => rank(a) - rank(b));
        for (const link of people.slice(0, 4)) pageResults.append(link.profile.cloneNode(true));
      }
    }
    pageResults.parentElement.hidden = !pageResults.childElementCount;
  };

  const offerAllSections = () => {
    if (archiveState.category === "all") return;
    const link = appendText(archiveStatus, "a", "archive-all-sections", "Search all sections");
    link.href = archiveLocation("all", 24);
  };

  const renderAuthor = () => {
    if (!directory) return;
    document.querySelector(".writer-profile")?.remove();
    if (!archiveState.author) return;
    const bio = [...directory.querySelectorAll("a[data-author]")].find(entry => normalize(entry.dataset.author) === archiveState.author);
    if (!bio) return;
    const panel = document.createElement("section");
    panel.className = "writer-profile";
    const name = bio.dataset.author;
    panel.append(bio.querySelector(".directory-avatar").cloneNode(true));
    const text = appendText(panel, "div", "", "");
    const heading = appendText(text, "h2", "", "");
    appendText(heading, "a", "", name).href = bio.href;
    appendText(text, "p", "", bio.dataset.bio);
    archiveStatus.before(panel);
  };

  const renderArchive = ({ append = false, focusNew = false } = {}) => {
    const terms = searchTerms(archiveSearch.value);
    const key = projectKey(archiveSearch.value);
    const projectMatches = findProjects(key);
    if (!append) {
      clearTimeout(textTimer);
      textTimer = 0;
      focusAfterLoad = false;
      catalogError = textError = false;
      renderProjects(archiveState.category === "all" ? projectMatches : []);
      renderMatchingPages(terms);
      renderAuthor();
    }
    if (clearSearch) clearSearch.hidden = !archiveSearch.value;
    archiveStatus.hidden = false;
    archiveRoot.removeAttribute("aria-busy");
    archiveMore.removeAttribute("aria-disabled");
    archiveMore.textContent = "Show more";
    if (suggestions) {
      suggestions.hidden = terms.length > 0 || archiveState.category !== "all";
      archiveRoot.hidden = !suggestions.hidden;
      archiveStatus.hidden = !suggestions.hidden;
      if (!suggestions.hidden) {
        archiveMore.hidden = true;
        displayArchiveRows([]);
        archiveStatus.replaceChildren();
        return;
      }
    }
    const browse = !terms.length && !archiveState.author && archiveState.category === "all";
    const available = frontStories ? editorialStories.length - inEdition.size : archiveState.items.length;
    const needCatalog = !catalogReady && (!browse || archiveState.visible > available);
    if (needCatalog) {
      if (focusNew) focusAfterLoad = true;
      loadCatalog();
    }
    const searchBody = searchArticleText(terms, projectMatches, key);
    // A two-letter prefix often turns into a ticker. Let the smaller
    // catalog finish first and give the reader time for the last letter.
    // Abbreviation postings (including their synonyms) are already in the
    // catalog. A cached catalog without them can still use the full index.
    const needsText = searchBody && (terms.some(term => !quickTerms.has(term)) || (catalogReady && !quickTermsReady));
    const shortPrefix = terms.length === 1 && key.length === 2 && projectMatches.length > 0;
    if (needsText && (!shortPrefix || catalogReady) && !textTimer && !loadingText && !lookupText && !textError && !catalogError) {
      textTimer = setTimeout(loadArticleText, shortPrefix ? 700 : 320);
    }
    const busy = (needCatalog && catalogLoading) || (needsText && (loadingText || textTimer));
    if (busy) archiveRoot.setAttribute("aria-busy", "true");
    // Keep body hits in a single append. Partial matches for a mixed query
    // could otherwise move above the first body row after its link was focused.
    const showBody = searchBody && (!needsText || lookupText);
    const filtered = needCatalog && !browse ? [] : filteredArchiveItems(terms, projectMatches, key, showBody);
    const total = browse && !catalogReady ? Math.max(filtered.length, browseTotal - inEdition.size) : filtered.length;
    const visible = filtered.slice(0, needCatalog && browse ? archiveRoot.childElementCount || 24 : archiveState.visible);
    displayArchiveRows(visible, focusNew);
    archiveMore.hidden = visible.length >= total;
    if (browse && needCatalog && catalogLoading) {
      archiveMore.setAttribute("aria-disabled", "true");
      archiveMore.textContent = "Loading…";
    }
    const section = archiveState.category === "all" ? "" : ` in ${categoryLabel(archiveState.category)}`;
    const message = document.createElement("span");
    archiveStatus.replaceChildren(message);
    const searchIncomplete = (needCatalog && catalogError) || (needsText && textError);
    const offerRetry = () => {
      message.append(needCatalog && catalogError ? " The archive couldn’t load. " : " Full text unavailable. ");
      const retry = appendText(message, "button", "archive-correction", "Retry");
      retry.type = "button";
      retry.addEventListener("click", retrySearch);
    };
    if (filtered.length) {
      const prefix = visible.length < total ? `Showing ${visible.length} of ` : "";
      const sameCoverage = !prefix && !section && projectMatches.length === 1 &&
        projectMatches[0].keys.includes(key) && projectMatches[0].count === filtered.length;
      if (sameCoverage) {
        message.className = "project-list-label";
        message.textContent = "Articles";
      } else {
        message.textContent = `${prefix}${total} ${total === 1 ? "article" : "articles"}${section}`;
      }
      if (inEdition.size && !terms.length && !archiveState.author && archiveState.category === "all") {
        message.textContent += " beyond today’s front page";
      }
      if (searchIncomplete) offerRetry();
      offerAllSections();
      return;
    }
    if (searchIncomplete) {
      offerRetry();
      return;
    }
    if (busy) {
      message.textContent = "Searching articles…";
      return;
    }
    if (pageResults?.childElementCount || projectResults?.childElementCount) {
      archiveStatus.hidden = true;
      return;
    }
    const hint = keywordHint(terms);
    if (hint) {
      message.textContent = hint;
      offerAllSections();
      return;
    }
    const correction = archiveState.author ? "" : suggestedQuery(terms, archiveState.items, archiveState.category);
    message.textContent = `No articles found${section}. `;
    if (correction) {
      message.append("Did you mean ");
      const button = appendText(message, "button", "archive-correction", correction);
      button.type = "button";
      button.addEventListener("click", () => {
        archiveSearch.value = correction;
        archiveSearch.focus();
        resetAndRenderArchive();
      });
      message.append("?");
    } else {
      message.append("Try a shorter title or a last name.");
    }
    offerAllSections();
    if (suggestions && !section) suggestions.hidden = false;
  };

  const resetAndRenderArchive = () => {
    archiveState.author = "";
    archiveState.visible = 24;
    saveArchiveLocation();
    renderArchive();
  };

  archiveSearch?.addEventListener("input", resetAndRenderArchive);
  clearSearch?.addEventListener("click", () => {
    archiveSearch.value = "";
    resetAndRenderArchive();
    archiveSearch.focus();
  });
  const back = document.querySelector(".search-back");
  // The Navigation API only exposes same-origin history, even when the
  // referrer policy hides the previous URL. Otherwise keep the home link.
  if (back && window.navigation?.canGoBack) {
    back.title = "Back to previous page";
    back.setAttribute("aria-label", back.title);
    back.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.back();
    });
  }
  archiveMore?.addEventListener("click", (event) => {
    if (archiveMore.getAttribute("aria-disabled") === "true") return;
    if (catalogError) {
      retrySearch();
      return;
    }
    archiveState.visible += 24;
    saveArchiveLocation();
    renderArchive({ append: true, focusNew: event.detail === 0 });
  });
  window.addEventListener("popstate", () => {
    restoreArchiveLocation();
    renderArchive();
  });

  const archiveItem = (story) => Object.freeze({
    key: `story:${story.url}`,
    projects: Array.isArray(story.projects) ? story.projects : [],
    searchText: storySearchText(story),
    bodyTerms: " " + (story.bodyTerms || "") + " ",
    headline: normalizeSearch([story.title, story.author, story.editor].join(" ")),
    title: story.title,
    authors: story.author,
    editor: story.editor,
    date: story.date,
    republishedDate: story.republishedDate,
    archiveTopics: story.archiveTopics,
    readingTime: story.readingTime,
    category: story.category,
    image: story.thumbnail,
    imageAlt: story.imageAlt,
    coverBadge: story.coverBadge,
    promotable: story.promotable,
    localUrl: story.url
  });

  archiveState.items = publishedStories.map(archiveItem);
  archiveControls.hidden = !readerCatalog && archiveState.items.length === 0;
  restoreArchiveLocation();
  renderArchive();
  if (suggestions && !window.location.search && document.activeElement === document.body && window.matchMedia("(pointer: fine)").matches) {
    archiveSearch.focus({ preventScroll: true });
  }

})();
