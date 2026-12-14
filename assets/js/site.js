(() => {
  "use strict";

  if (window.location.pathname.endsWith("/index.html")) {
    window.history.replaceState(null, "", window.location.pathname.slice(0, -10) + window.location.search + window.location.hash);
  }

  const toggle = document.querySelector(".nav__toggle");
  const menu = document.getElementById("nav-menu");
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
      if (event.key === "Escape" && closeMenu()) toggle.focus();
    });

    document.addEventListener("click", (event) => {
      if (!menu.contains(event.target) && !toggle.contains(event.target)) closeMenu();
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth > 900) closeMenu();
    });
  }

  const year = document.querySelector("[data-year]");
  if (year) year.textContent = String(new Date().getFullYear());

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
        if (event.key === "Escape" && invite.isConnected && !invite.hidden) dismissInvite();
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
          emailInput.focus();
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

  const makeStoryTime = (story) => makePublicationTime(listingDate(story));

  const motionSelector = [
    ".editorial-catalog .catalog-heading",
    ".featured-row",
    ".latest-column",
    ".latest-row",
    ".index-intro > *",
    ".index-route",
    ".index-principles > *",
    ".archive-header > *",
    ".archive-controls",
    ".archive-row",
    ".newsroom-hero__inner > *",
    ".section__head > *",
    ".news-filter",
    ".news-card",
    ".page-hero__inner > *",
    ".about-grid > article",
    ".article__cat",
    ".article__title",
    ".article__meta",
    ".article__hero-media",
    ".article__image",
    ".article__body h2",
    ".article__body blockquote",
    ".article__callout",
    ".article__matrix",
    ".author",
    ".sidebar"
  ].join(",");

  const motionRoot = document.documentElement;
  if (
    motionRoot?.classList &&
    typeof document.querySelectorAll === "function"
  ) {
    let reduceMotion = false;
    if (typeof window.matchMedia === "function") {
      try {
        reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      } catch (_error) {
        reduceMotion = false;
      }
    }
    let motionObserver = null;

    if (!reduceMotion && typeof window.IntersectionObserver === "function") {
      try {
        motionObserver = new window.IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting && entry.intersectionRatio <= 0) return;
            entry.target.classList.add("is-visible");
            motionObserver?.unobserve(entry.target);
          });
        }, {
          threshold: 0.1,
          rootMargin: "0px 0px -8% 0px"
        });
      } catch (_error) {
        motionObserver = null;
      }
    }

    const registerMotionTargets = () => {
      let delay = 0;
      document.querySelectorAll(motionSelector).forEach((element) => {
        if (!element.classList || element.classList.contains("motion-target")) return;
        if (element.closest?.(".article--news .article__body, .article--news .authors")) return;
        element.classList.add("motion-target", `motion-delay-${delay % 6}`);
        delay += 1;
        if (!motionObserver) {
          element.classList.add("is-visible");
          return;
        }
        try {
          motionObserver.observe(element);
        } catch (_error) {
          element.classList.add("is-visible");
        }
      });
    };

    motionRoot.classList.add("motion-ready");
    registerMotionTargets();

    if (typeof window.MutationObserver === "function") {
      let motionFrame = null;
      try {
        new window.MutationObserver(() => {
          if (motionFrame !== null) return;
          if (typeof window.requestAnimationFrame !== "function") {
            registerMotionTargets();
            return;
          }
          motionFrame = window.requestAnimationFrame(() => {
            motionFrame = null;
            registerMotionTargets();
          });
        }).observe(document.body, { childList: true, subtree: true });
      } catch (_error) {
        registerMotionTargets();
      }
    }
  }

  const readingArticle = document.querySelector("main.article-layout > article");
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

  if (readingArticle) {
    const readingProgress = document.createElement("div");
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

    const finiteNumber = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;

    const calculateReadingProgress = () => {
      const bounds = readingArticle.getBoundingClientRect();
      const scrollTop = Math.max(
        0,
        finiteNumber(window.scrollY || document.documentElement.scrollTop)
      );
      const viewportHeight = Math.max(
        0,
        finiteNumber(window.innerHeight || document.documentElement.clientHeight)
      );
      const measuredHeight = finiteNumber(bounds.height) ||
        finiteNumber(bounds.bottom) - finiteNumber(bounds.top);
      const articleHeight = Math.max(
        0,
        measuredHeight,
        finiteNumber(readingArticle.offsetHeight),
        finiteNumber(readingArticle.scrollHeight)
      );
      if (articleHeight === 0) return 0;

      const articleTop = scrollTop + finiteNumber(bounds.top);
      const scrollableArticleHeight = articleHeight - viewportHeight;
      let ratio;

      if (scrollableArticleHeight > 0) {
        ratio = (scrollTop - articleTop) / scrollableArticleHeight;
      } else if (scrollTop >= articleTop) {
        ratio = 1;
      } else {
        ratio = (scrollTop + viewportHeight - articleTop) / articleHeight;
      }

      if (!Number.isFinite(ratio)) return 0;
      return Math.round(Math.min(1, Math.max(0, ratio)) * 100);
    };

    const updateReadingProgress = () => {
      readingProgressFrame = null;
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

  const safeStoryImage = (value) => (
    typeof value === "string" &&
    /^\/assets\/img\/articles\/\d{4}-\d{2}-\d{2}_[a-z0-9]+(?:-[a-z0-9]+)*\/(?:images\/)?[a-z0-9]+(?:[-_][a-z0-9]+)*\.(?:avif|jpe?g|png|webp)$/.test(value)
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
    if (!["crypto", "technology", "companies"].includes(category)) return null;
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
      featuredRank
    });
  };

  const readStories = () => Array.isArray(window.PRESENCE_NEWS)
    ? window.PRESENCE_NEWS.map(safeStory).filter(Boolean)
    : [];
  const stories = readStories();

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

  const addArticleRecommendation = async (body) => {
    // Prefer a section or interview break. Keep inline figures and their captions together.
    const paragraphs = body.querySelectorAll(":scope > p:not(.article__image, .article__image + p)");
    const section = body.querySelector(":scope > p:nth-of-type(2) ~ h2");
    const question = body.querySelector(":scope > p:nth-of-type(2) ~ p > strong:only-child");
    const target = section || question?.parentElement || paragraphs[Math.max(2, Math.floor(paragraphs.length / 3))];
    if (!target) return;

    // Standalone articles don't preload the archive. Keep reading independent of its availability.
    if (!Array.isArray(window.PRESENCE_NEWS)) {
      try {
        await import("/assets/js/news-data.js");
      } catch {
        return;
      }
    }
    const excluded = new Set([window.location.pathname]);
    document.querySelectorAll("main a[href]").forEach((link) => excluded.add(link.pathname));
    const choices = (stories.length ? stories : readStories()).filter((story) =>
      story.promotable !== false && story.thumbnail && !excluded.has(story.url)
    );
    if (!choices.length) return;
    const story = choices[Math.floor(Math.random() * choices.length)];
    const link = document.createElement("a");
    link.className = "article-recommendation";
    link.href = story.url;
    link.setAttribute("aria-label", story.title);
    const copy = document.createElement("span");
    copy.className = "article-recommendation__copy";
    appendText(copy, "span", "article-recommendation__title", story.title);
    appendText(copy, "span", "article-recommendation__summary", story.summary);
    appendText(copy, "span", "article-recommendation__source", "presence.news");
    const image = new Image(320, 180);
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("error", () => link.remove(), { once: true });
    image.src = story.thumbnail;
    link.append(copy, image);
    target.before(link);
  };

  const articleBody = readingArticle?.querySelector(".article__body");
  if (articleBody) addArticleRecommendation(articleBody);

  const appendStoryMeta = (parent, story) => {
    const meta = document.createElement("p");
    meta.className = "story-author";
    if (story.author) meta.append(document.createTextNode(`${story.author} · `));

    const publicationTime = makeStoryTime(story);
    if (publicationTime) meta.append(publicationTime, document.createTextNode(" · "));
    meta.append(document.createTextNode(story.readingTime));
    parent.append(meta);
    return meta;
  };

  const featuredRoot = document.getElementById("featured-edits");
  const latestRoot = document.getElementById("latest-edits");
  const latestOrder = new Map();
  latestRoot?.querySelectorAll("h2 a").forEach((link, index) => {
    latestOrder.set(link.getAttribute("href"), index);
  });
  const releaseOrder = (url) => latestOrder.get(url) ?? latestOrder.size;
  const publishedStories = [...stories].sort((left, right) => (
    listingDate(right).localeCompare(listingDate(left)) ||
    releaseOrder(left.url) - releaseOrder(right.url) ||
    left.url.localeCompare(right.url)
  ));
  const editorialStories = publishedStories.filter((story) => story.promotable !== false);

  const storyImageLink = (story, className) => {
    const link = document.createElement("a");
    link.className = className;
    link.href = story.url || story.localUrl;
    link.tabIndex = -1;
    link.setAttribute("aria-label", story.title);
    const image = new Image(1280, 720);
    image.alt = story.imageAlt || "";
    if (className === "archive-thumb") image.loading = "lazy";
    else image.fetchPriority = "high";
    const motion = className === "front-image" && safeStoryImage(story.motionThumbnail);
    if (motion) {
      const picture = document.createElement("picture");
      const source = document.createElement("source");
      source.media = "(prefers-reduced-motion: no-preference)";
      source.srcset = motion;
      picture.append(source, image);
      link.append(picture);
    } else {
      link.append(image);
    }
    image.src = story.image;
    return link;
  };

  const frontNotes = document.getElementById("front-notes")?.content;
  const makeFrontStory = (story, className, withArt = false) => {
    const article = document.createElement("article");
    article.className = className;
    const note = frontNotes?.querySelector(`a[href="${story.url}"]`);
    const copy = document.createElement("div");
    copy.className = "front-copy";
    appendText(copy, "p", "front-section", note?.dataset.topic || story.type);
    const title = document.createElement("h2");
    title.append(makeStoryLink(story));
    copy.append(title);
    const summary = note?.textContent || story.summary;
    if (summary) appendText(copy, "p", "front-summary", summary);
    appendStoryMeta(copy, story);
    article.append(copy);
    if (withArt && story.image) {
      const media = className === "front-lead" ? story : { ...story, image: story.thumbnail };
      article.append(storyImageLink(media, "front-image"));
    }
    return article;
  };

  const showFrontPage = (pinned, others) => {
    const layout = document.querySelector(".catalog-layout");
    if (!layout) return;
    const leadUrl = frontNotes?.querySelector("[data-lead]")?.getAttribute("href");
    const lead = pinned.find((story) => story.url === leadUrl && story.image) || pinned.find((story) => story.image);
    const picks = pinned.filter((story) => story !== lead);
    const spotlightUrl = frontNotes?.querySelector("[data-spotlight]")?.getAttribute("href");
    const spotlight = others.find((story) => story.url === spotlightUrl);
    const latest = layout.querySelector(".latest-column");
    const index = layout.querySelector(".index-intro");
    if (!lead || !latest || !index) return;

    const front = document.createElement("div");
    front.className = "front-page";
    const side = document.createElement("section");
    side.className = "front-picks";
    side.setAttribute("aria-label", "Editor's picks");
    const sideCount = spotlight ? 2 : 3;
    const highlights = picks.slice(0, sideCount);
    if (spotlight) highlights.unshift(spotlight);
    highlights.forEach((story, position) => {
      side.append(makeFrontStory(story, "front-pick", position !== 1));
    });
    const more = document.createElement("div");
    more.className = "front-more";
    for (const story of picks.slice(sideCount, sideCount + 2)) more.append(makeFrontStory(story, "front-pick"));
    front.append(makeFrontStory(lead, "front-lead", true), latest, side, more);
    document.querySelector(".index-routes").before(index);
    layout.replaceWith(front);
  };

  if (featuredRoot && latestRoot && editorialStories.length) {
    const pinnedFeatured = editorialStories
      .filter((story) => story.featuredRank !== null)
      .map((story) => {
        const image = safeStoryImage(story.featuredImage);
        if (!image) return story;
        const imageAlt = cleanText(story.featuredImageAlt, 300) || "";
        return { ...story, image, imageAlt, thumbnail: image };
      })
      .sort((left, right) => (
        left.featuredRank - right.featuredRank ||
        listingDate(right).localeCompare(listingDate(left)) ||
        left.url.localeCompare(right.url)
      ));
    const otherStories = editorialStories.filter((story) => story.featuredRank === null);
    const featured = [...pinnedFeatured, ...otherStories].slice(0, 4);
    const latestStories = editorialStories.filter((story) => story.type === "NEWS").slice(0, 5);

    const featuredRows = featured.map((story) => {
      const article = document.createElement("article");
      article.className = "featured-row";
      if (story.image) article.classList.add("featured-row--with-image");

      const main = document.createElement("div");
      main.className = "featured-row__main";
      const heading = document.createElement("h2");
      heading.append(makeStoryLink(story));
      main.append(heading);
      appendStoryMeta(main, story);

      if (story.image) {
        appendText(main, "p", "featured-row__summary", story.summary);

        const media = document.createElement("a");
        media.className = "featured-row__media";
        media.href = story.url;
        media.setAttribute("aria-label", `Read ${story.title}`);

        const image = document.createElement("img");
        image.src = story.thumbnail;
        image.alt = story.imageAlt || "";
        image.width = 1280;
        image.height = 720;
        image.decoding = "async";
        image.fetchPriority = "high";
        media.append(image);
        article.append(main, media);
      } else {
        article.append(main);
        appendText(article, "p", "featured-row__summary", story.summary);
      }
      return article;
    });

    const latestRows = latestStories.map((story) => {
      const article = document.createElement("article");
      article.className = "latest-row";
      const heading = document.createElement("h2");
      heading.append(makeStoryLink(story));
      article.append(heading);
      appendStoryMeta(article, story);
      return article;
    });

    if (!featuredRoot.querySelector(".featured-row")) featuredRoot.replaceChildren(...featuredRows);
    if (!latestRoot.querySelector(".latest-row")) latestRoot.replaceChildren(...latestRows);
    showFrontPage(pinnedFeatured, otherStories);
  }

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

  const ticker = document.querySelector("[data-story-ticker]");
  if (ticker && editorialStories.length) {
    const tickerRegion = ticker.closest(".story-ticker");
    const tickerControl = tickerRegion?.querySelector("[data-ticker-control]");
    const tickerStories = editorialStories.slice(0, 8);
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
        label.textContent = index === 0 ? "Latest" : story.category;
        link.append(label, document.createTextNode(story.title));
        sequence.append(link);
      });
      return sequence;
    };

    ticker.replaceChildren(makeSequence(), makeSequence(true));
    tickerRegion?.classList.add("is-ready");
    if (tickerControl) {
      tickerControl.hidden = false;
      tickerControl.setAttribute("aria-label", "Pause ticker");
    }

    tickerControl?.addEventListener("click", () => {
      const paused = tickerRegion.classList.toggle("is-paused");
      tickerControl.textContent = paused ? "Play ticker" : "Pause ticker";
      tickerControl.setAttribute("aria-label", tickerControl.textContent);
    });
  }

  const archiveRoot = document.querySelector("[data-archive-grid]");
  if (!archiveRoot) return;

  const suggestions = document.querySelector("[data-search-suggestions]");
  const archiveCount = document.querySelector("[data-archive-count]");
  const archiveStatus = document.querySelector("[data-archive-status]");
  const archiveControls = document.querySelector("[data-archive-controls]");
  const archiveMore = document.querySelector("[data-archive-more]");
  const archiveSearch = document.getElementById("archive-search");
  const archiveState = { items: [], visible: 24, category: "all" };

  if (!archiveSearch || !archiveStatus || !archiveControls || !archiveMore) return;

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
    const category = params.get("topic") || "all";
    archiveState.category = archiveCategories.has(category) ? category : "all";
    const visible = Number(params.get("count"));
    archiveState.visible = Number.isSafeInteger(visible) && visible >= 24
      ? Math.min(visible, Math.max(24, archiveState.items.length))
      : 24;
  };

  const saveArchiveLocation = () => {
    const url = new URL(window.location.href);
    const query = archiveSearch?.value.trim() || "";
    const category = archiveState.category;
    url.searchParams.delete("author");
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    if (category !== "all") url.searchParams.set("topic", category);
    else url.searchParams.delete("topic");
    if (archiveState.visible > 24) url.searchParams.set("count", String(archiveState.visible));
    else url.searchParams.delete("count");
    url.hash = suggestions ? "" : "search";
    window.history.replaceState(null, "", url);
  };

  const normalize = (value) => String(value || "").trim().toLocaleLowerCase("en");
  const categoryLabel = (category) => ({
    crypto: "Crypto",
    technology: "Technology",
    companies: "Companies"
  })[category] || "Technology";

  const makeSearchRow = (item) => {
    const row = document.createElement("article");
    row.className = "search-hit";
    const heading = document.createElement("h3");
    const link = appendText(heading, "a", "", item.title);
    link.href = item.localUrl;
    const meta = document.createElement("p");
    const date = makeStoryTime(item);
    if (date) meta.append(date);
    appendText(meta, "span", "", categoryLabel(item.category));
    if (item.authors) appendText(meta, "span", "", item.authors);
    if (item.image) row.append(storyImageLink(item, "archive-thumb"));
    row.append(heading, meta);
    return row;
  };

  const makeArchiveRow = (item) => {
    const article = document.createElement("article");
    article.className = "archive-row";

    if (item.image) article.append(storyImageLink(item, "archive-thumb"));

    const meta = document.createElement("p");
    meta.className = "archive-row__meta";
    appendText(meta, "span", "", categoryLabel(item.category));
    const publicationTime = makeStoryTime(item);
    if (publicationTime) meta.append(publicationTime);
    const readingTime = safeReadingTime(item.readingTime);
    appendText(meta, "span", "", readingTime || item.source);

    const heading = document.createElement("h3");
    const link = document.createElement("a");
    link.href = item.localUrl;
    link.textContent = item.title;
    heading.append(link);

    const foot = document.createElement("div");
    foot.className = "archive-row__foot";
    if (item.authors) appendText(foot, "p", "story-author", item.authors);
    const sourceLink = document.createElement("a");
    sourceLink.className = "archive-row__source";
    sourceLink.href = item.localUrl;
    sourceLink.textContent = "Read article";
    sourceLink.setAttribute("aria-label", `Open ${item.title} on PRESENCE`);
    foot.append(sourceLink);

    article.append(meta, heading, foot);
    return article;
  };

  const filteredArchiveItems = (terms) => {
    const category = archiveState.category;
    return archiveState.items.filter((item) => {
      const matchesCategory = category === "all" || item.category === category;
      return matchesCategory && terms.every((term) => item.searchText.includes(term));
    });
  };

  const pageResults = document.querySelector("[data-search-pages]");
  const siteLinks = [...(menu?.querySelectorAll("a[href]") || [])];
  const renderMatchingPages = (terms) => {
    if (!pageResults) return;
    const matches = terms.length ? siteLinks.filter((link) => {
      const label = normalize(link.textContent);
      return terms.every((term) => label.includes(term));
    }) : [];
    pageResults.replaceChildren(...matches.map((link) => link.cloneNode(true)));
    pageResults.parentElement.hidden = matches.length === 0;
  };

  const renderArchive = ({ append = false, focusNew = false } = {}) => {
    const terms = normalize(archiveSearch?.value).split(/\s+/).filter(Boolean);
    renderMatchingPages(terms);
    if (suggestions) {
      suggestions.hidden = terms.length > 0 || archiveState.category !== "all";
      archiveRoot.hidden = !suggestions.hidden;
      archiveStatus.hidden = !suggestions.hidden;
      if (!suggestions.hidden) {
        archiveMore.hidden = true;
        archiveRoot.replaceChildren();
        return;
      }
    }
    const filtered = filteredArchiveItems(terms);
    const visible = filtered.slice(0, archiveState.visible);
    const previousCount = append ? archiveRoot.children.length : 0;
    const rows = visible.slice(previousCount).map(suggestions ? makeSearchRow : makeArchiveRow);
    if (append) archiveRoot.append(...rows);
    else archiveRoot.replaceChildren(...rows);
    if (focusNew) rows[0]?.querySelector("h3 a")?.focus();
    archiveMore.hidden = visible.length >= filtered.length;
    const section = archiveState.category === "all" ? "" : ` in ${categoryLabel(archiveState.category)}`;
    archiveStatus.textContent = filtered.length
      ? `Showing ${visible.length} of ${filtered.length} articles${section}.`
      : "No articles match this search.";
  };

  const resetAndRenderArchive = () => {
    archiveState.category = "all";
    archiveState.visible = 24;
    saveArchiveLocation();
    renderArchive();
  };

  archiveSearch?.addEventListener("input", resetAndRenderArchive);
  archiveMore?.addEventListener("click", (event) => {
    archiveState.visible += 24;
    saveArchiveLocation();
    renderArchive({ append: true, focusNew: event.detail === 0 });
  });
  window.addEventListener("popstate", () => {
    restoreArchiveLocation();
    renderArchive();
  });

  const localArchiveItems = publishedStories.map((story) => Object.freeze({
    key: `story:${story.url}`,
    searchText: normalize([story.title, story.author, story.summary, story.category, story.type].join(" ")),
    title: story.title,
    authors: story.author,
    date: story.date,
    republishedDate: story.republishedDate,
    readingTime: story.readingTime,
    source: "PRESENCE",
    category: story.category,
    image: story.thumbnail,
    imageAlt: story.imageAlt,
    localUrl: story.url
  }));

  const updateArchive = () => {
    const unique = new Map();
    localArchiveItems.forEach((item) => {
      if (!unique.has(item.key)) unique.set(item.key, item);
    });
    archiveState.items = [...unique.values()].sort((left, right) => (
      listingDate(right).localeCompare(listingDate(left)) ||
      releaseOrder(left.localUrl) - releaseOrder(right.localUrl) ||
      left.title.localeCompare(right.title, "en")
    ));
    if (archiveCount) archiveCount.textContent = String(archiveState.items.length);
    archiveControls.hidden = archiveState.items.length === 0;
    restoreArchiveLocation();
    renderArchive();
  };

  updateArchive();
  if (suggestions && !window.location.search && document.activeElement === document.body && window.matchMedia("(pointer: fine)").matches) {
    archiveSearch.focus({ preventScroll: true });
  }

})();
