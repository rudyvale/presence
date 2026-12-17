/* Article tools and saved passages. No archive download on the reading page. */
window.PresenceReading = (() => {
  "use strict";
  const key = "presence-quotes-v1";
  const limit = 340;
  const make = (parent, tag, className = "", text = "") => {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const button = (parent, label, action, className) => {
    const control = make(parent, "button", className, label);
    control.type = "button";
    control.addEventListener("click", action);
    return control;
  };
  const plain = text => text.replace(/\s+/gu, " ").trim();
  const loadQuotes = (getList, validate) => getList(key).filter(item =>
    validate(item?.url) && typeof item.text === "string" && item.text.length <= limit &&
    item.text.trim() && Number.isSafeInteger(item.block) && item.block >= 0);
  const same = (a, b) => a.url === b.url && a.block === b.block && a.text === b.text;

  // Lay out the card in the publication's fonts so the exported image works offline.
  const drawCard = (canvas, passage, author) => {
    const ctx = canvas.getContext("2d");
    canvas.width = canvas.height = 1080;
    const glow = ctx.createRadialGradient(995, 65, 0, 980, 35, 930);
    glow.addColorStop(0, "#331c49");
    glow.addColorStop(1, "#0b0a10");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1080, 1080);
    const line = ctx.createLinearGradient(80, 0, 1000, 0);
    ["#64e2fa", "#b698ff", "#ff76a4", "#feb363"].forEach((color, i) => line.addColorStop(i / 3, color));
    ctx.fillStyle = line;
    ctx.fillRect(80, 70, 920, 5);
    ctx.font = "700 30px Inter, sans-serif";
    ctx.fillStyle = "#f6f1e8";
    ctx.fillText("PRESENCE", 80, 139);
    ctx.font = "500 28px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("presence.news", 1000, 139);
    ctx.textAlign = "left";
    ctx.fillStyle = line;
    ctx.font = "700 155px Newsreader, Georgia, serif";
    ctx.fillText("“", 73, 313);
    const wrap = text => {
      const lines = [];
      let line = "";
      for (const word of text.split(" ")) {
        const next = line ? line + " " + word : word;
        if (ctx.measureText(next).width <= 920) {
          line = next;
          continue;
        }
        if (line) lines.push(line);
        line = "";
        for (const char of word) {
          if (ctx.measureText(line + char).width > 920) { lines.push(line); line = ""; }
          line += char;
        }
      }
      if (line) lines.push(line);
      return lines;
    };
    let size = 84;
    let lines;
    do {
      size -= 2;
      ctx.font = "500 " + size + "px Newsreader, Georgia, serif";
      lines = wrap(passage);
    } while (lines.length * size * 1.18 > 585 && size > 22);
    ctx.fillStyle = "#faf4eb";
    const baseline = 330 + size * .72;
    lines.forEach((text, i) => ctx.fillText(text, 80, baseline + i * size * 1.18, 920));
    ctx.fillStyle = "#abdef0";
    ctx.font = "600 30px Inter, sans-serif";
    ctx.fillText(author || "Presence", 80, 983, 920);
  };

  const quoteDialog = (item, article, options = {}) => {
    const modal = make(document.body, "dialog", "reader-dialog");
    modal.setAttribute("aria-label", "Quote card");
    const header = make(modal, "header");
    make(header, "strong", "", "Quote card");
    button(header, "Close", () => modal.close());
    const canvas = make(modal, "canvas");
    canvas.setAttribute("aria-label", item.text);
    canvas.setAttribute("role", "img");
    drawCard(canvas, item.text, article.author);
    const actions = make(modal, "div", "quote-actions");
    const status = make(modal, "p");
    status.setAttribute("role", "status");
    if (options.save) {
      const save = button(actions, options.saved ? "Saved" : "Save quote", () => {
        if (!options.save()) {
          status.textContent = "Couldn’t save. Check browser storage.";
          return;
        }
        save.disabled = true;
        save.textContent = "Saved";
        status.textContent = "Saved in this browser under Saved → Quotes.";
      });
      save.disabled = options.saved;
    }
    const link = new URL(item.url, location.origin);
    link.hash = "passage-" + item.block;
    button(actions, "Copy", async () => {
      try {
        await navigator.clipboard.writeText("“" + item.text + "”\n" + (article.author || "Presence") + "\n" + link.href);
        status.textContent = "Copied with article link";
      } catch {
        const field = make(status, "textarea", "", item.text + "\n" + link.href);
        field.readOnly = true;
        field.select();
      }
    });
    let downloadUrl;
    const download = make(actions, "a", "", "Download PNG");
    download.download = "presence-quote.png";
    canvas.toBlob(blob => {
      if (!modal.isConnected || !blob) return;
      download.href = downloadUrl = URL.createObjectURL(blob);
      if (!navigator.share || !window.File) return;
      const files = [new File([blob], download.download, {type:"image/png"})];
      if (!navigator.canShare?.({files})) return;
      button(actions, "Share", async () => {
        try { await navigator.share({ files, title: article.title, text: link.href }); }
        catch (error) {
          if (error.name !== "AbortError") status.textContent = "Use Download PNG to share the card.";
        }
      });
    }, "image/png");
    modal.addEventListener("close", () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      modal.remove();
      options.closed?.();
    });
    modal.showModal();
  };

  const renderQuotes = ({quoteList, quotes, catalog, announce, storeList, savedQuotes, renderLibrary}) => {
    quotes.forEach((item, index) => {
      const article = catalog.get(item.url);
      const row = make(quoteList, "article", "saved-passage");
      make(row, "blockquote", "", item.text);
      make(row, "a", "", article.title).href = item.url + "#passage-" + item.block;
      if (article.author) make(row, "p", "", article.author);
      const actions = make(row, "div");
      button(actions, "Quote card", () => quoteDialog(item, article));
      button(actions, "Remove", () => {
        if (!storeList(key, savedQuotes().filter(q => !same(q, item)))) return announce("Couldn’t remove quote");
        renderLibrary();
        const next = quoteList.children[Math.min(index, quoteList.children.length - 1)];
        (next?.querySelector("a") || document.querySelector('[aria-controls="quotes"]')).focus();
        announce("Quote removed", () => {
          const values = savedQuotes();
          if (!values.some(q => same(q, item))) values.splice(index, 0, item);
          if (!storeList(key, values)) return announce("Couldn’t restore quote");
          renderLibrary();
          announce("Quote restored");
        });
      });
    });
  };

  const selectPassage = ({body, blocks, url, safeStoryUrl, getList, storeList}) => {
    const article = {
      title: document.querySelector(".article__title")?.textContent || document.title,
      author: [...document.querySelectorAll(".article__byline a")].map(a => a.textContent).join(" & ")
    };
    const saved = () => loadQuotes(getList, safeStoryUrl);
    // Store offsets into the article rather than wrapping text nodes. The
    // CSS Highlight API keeps links, line breaks and font changes intact.
    const point = (block, offset) => {
      if (!block || !Number.isSafeInteger(offset) || offset < 0) return null;
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (offset <= node.length) return [node, offset];
        offset -= node.length;
      }
      return null;
    };
    const paragraphs = () => {
      const ranges = [];
      const marked = new Set();
      for (const q of saved()) {
        if (q.url !== url) continue;
        const start = point(blocks[q.block], q.start);
        const end = point(blocks[q.last], q.end);
        if (!start || !end) continue;
        const range = new Range();
        range.setStart(...start);
        range.setEnd(...end);
        if (range.toString().replace(/\s/g, "") !== q.text.replace(/\s/g, "")) continue;
        marked.add(q.block);
        ranges.push(range);
      }
      blocks.forEach((block, i) => block.classList.toggle("has-passage", marked.has(i)));
      if (window.CSS?.highlights && window.Highlight) CSS.highlights.set("passages", new Highlight(...ranges));
    };
    paragraphs();
    window.addEventListener("storage", event => { if (!event.key || event.key === key) paragraphs(); });
    window.addEventListener("pageshow", event => { if (event.persisted) paragraphs(); });
    const jump = () => {
      const index = /^#passage-(\d+)$/.exec(location.hash)?.[1];
      if (!index || !blocks[index]) return;
      const target = blocks[index];
      document.fonts.ready.then(() => {
        target.tabIndex = -1;
        target.focus({preventScroll:true});
        target.scrollIntoView({block:"start", behavior:"instant"});
      });
    };
    jump();
    window.addEventListener("hashchange", jump);
    let current;
    const prompt = button(document.body, "Save or share quote", () => {
      if (!current) return;
      const item = current;
      prompt.hidden = true;
      quoteDialog(item, article, {
        saved: saved().some(q => same(q, item)),
        save() {
          const items = saved();
          if (items.some(q => same(q, item))) return true;
          if (!storeList(key, [item, ...items])) return false;
          paragraphs();
          return true;
        },
        closed() { document.getSelection()?.removeAllRanges(); }
      });
    }, "passage-prompt");
    prompt.hidden = true;
    prompt.addEventListener("mousedown", event => event.preventDefault());
    document.addEventListener("selectionchange", () => {
      const selection = document.getSelection();
      if (document.activeElement === prompt && selection?.isCollapsed) return;
      prompt.hidden = true;
      current = null;
      if (!selection?.rangeCount || selection.isCollapsed || document.querySelector("dialog[open]")) return;
      const range = selection.getRangeAt(0);
      if (!body.contains(range.commonAncestorContainer)) return;
      const card = body.querySelector(".article-recommendation");
      if (card && range.intersectsNode(card)) return;
      const block = blocks.findIndex(el => range.intersectsNode(el));
      const text = plain(selection.toString());
      if (block === -1 || text.length < 2) return;
      const last = blocks.findLastIndex(el => range.intersectsNode(el));
      const offsetIn = (el, node, offset, fallback) => {
        if (!el.contains(node)) return fallback;
        const prefix = new Range();
        prefix.selectNodeContents(el);
        prefix.setEnd(node, offset);
        return prefix.toString().length;
      };
      const start = offsetIn(blocks[block], range.startContainer, range.startOffset, 0);
      const end = offsetIn(blocks[last], range.endContainer, range.endOffset, blocks[last].textContent.length);
      current = { url, text, block, start, end, last };
      prompt.disabled = text.length > limit;
      prompt.textContent = prompt.disabled ? "Select up to " + limit + " characters" : "Save or share quote";
      prompt.hidden = false;
    });
  };

  const audioChunks = blocks => {
    const chunks = [];
    // Short, sentence-sized utterances avoid platform limits on long passages.
    const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("en", {granularity:"sentence"}) : null;
    for (const block of blocks) {
      if (!block.matches("p:not(.article__image), h2, h3, ul, ol, blockquote, h4")) continue;
      const text = plain(block.innerText);
      const sentences = segmenter ? [...segmenter.segment(text)].map(s => s.segment) : [text];
      for (const sentence of sentences) {
        for (const part of sentence.match(/.{1,180}(?:\s|$)|.{1,180}/gu) || []) {
          if (part.trim()) chunks.push({block, text:part.trim()});
        }
      }
    }
    return chunks;
  };

  const listen = ({blocks, articleIcon, readingEdge, announce}, commands) => {
    let chunks;
    let synth;
    let voice;
    const panel = make(document.body, "div", "speech-controls");
    panel.hidden = true;
    panel.role = "group";
    panel.setAttribute("aria-label", "Read aloud");
    let index = 0;
    let active = false;
    let current;
    let timeout;
    const cancelVoice = () => {
      clearTimeout(timeout);
      const speaking = current;
      current = null;
      if (speaking) {
        synth.cancel();
        if (synth.paused) synth.resume();
      }
      document.querySelector(".speaking-passage")?.classList.remove("speaking-passage");
    };
    const stop = () => {
      cancelVoice();
      active = false;
      panel.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
    };
    const unavailable = () => {
      stop();
      announce("No speech voice available. Enable an English voice on your device.");
    };
    const speak = () => {
      cancelVoice();
      if (index >= chunks.length) { stop(); return; }
      const chunk = chunks[index];
      counter.textContent = (index + 1) + " / " + chunks.length;
      toggle.textContent = active ? "Pause" : "Play";
      if (!active) return;
      try {
        const phrase = new SpeechSynthesisUtterance(chunk.text);
        current = phrase;
        phrase.lang = "en-US";
        voice ||= synth.getVoices().find(v => v.localService && /^en([-_]|$)/i.test(v.lang));
        if (voice) phrase.voice = voice;
        phrase.rate = Number(speed.value);
        phrase.onstart = () => {
          if (current !== phrase) return;
          clearTimeout(timeout);
          chunk.block.classList.add("speaking-passage");
        };
        phrase.onend = () => {
          if (current !== phrase) return;
          current = null;
          index++;
          speak();
        };
        phrase.onerror = () => { if (current === phrase) unavailable(); };
        timeout = setTimeout(() => { if (current === phrase) unavailable(); }, 12000);
        synth.speak(phrase);
      } catch { unavailable(); }
    };
    const trigger = button(commands, "", () => {
      if (!panel.hidden) return stop();
      synth = window.speechSynthesis;
      if (!synth || !window.SpeechSynthesisUtterance) return unavailable();
      chunks ||= audioChunks(blocks);
      if (!chunks.length) return announce("No readable text in this article");
      index = Math.max(0, chunks.findIndex(chunk => chunk.block.getBoundingClientRect().bottom > readingEdge()));
      panel.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      active = true;
      speak();
    }, "listen-toggle");
    commands.prepend(trigger);
    trigger.append(articleIcon("M3 16v-4a9 9 0 0 1 18 0v4M3 14h4v7H5a2 2 0 0 1-2-2zM21 14h-4v7h2a2 2 0 0 0 2-2z"));
    make(trigger, "span", "", "Listen");
    trigger.title = "Listen from this paragraph";
    trigger.setAttribute("aria-expanded", "false");
    panel.id = "article-speech";
    trigger.setAttribute("aria-controls", panel.id);
    button(panel, "‹", () => { index = Math.max(0, index - 1); speak(); }).setAttribute("aria-label","Previous sentence");
    const toggle = button(panel, "Pause", () => {
      if (active && current && synth.pause) {
        synth.pause();
        if (synth.paused) {
          clearTimeout(timeout);
          active = false;
          toggle.textContent = "Play";
          return;
        }
      } else if (current && synth.paused && synth.resume) {
        active = true;
        toggle.textContent = "Pause";
        synth.resume();
        return;
      }
      active = !active;
      speak();
    });
    button(panel, "›", () => { index = Math.min(chunks.length - 1, index + 1); speak(); }).setAttribute("aria-label","Next sentence");
    const counter = make(panel, "span");
    const speed = make(panel, "select");
    speed.setAttribute("aria-label", "Reading speed");
    for (const value of [.75, 1, 1.25, 1.5, 1.75, 2]) speed.add(new Option(value + "×", String(value), value === 1, value === 1));
    speed.addEventListener("change", speak);
    const close = () => { stop(); trigger.focus({preventScroll:true}); };
    button(panel, "×", close).setAttribute("aria-label","Stop listening");
    panel.addEventListener("keydown", event => { if (event.key === "Escape") close(); });
    window.addEventListener("pagehide", stop);
  };

  const start = options => {
    const {articleIcon, body, preserve, url, readStories, markRead, announce} = options;
    const bar = document.querySelector(".reading-progress");
    const commands = make(bar, "div", "reader-commands");
    const focus = button(commands, "", () => {
      preserve(() => {
        const on = document.documentElement.toggleAttribute("data-focus");
        focus.setAttribute("aria-pressed", String(on));
        focus.title = on ? "Exit focus mode" : "Focus mode";
      });
    }, "focus-toggle");
    focus.append(articleIcon("M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M8 10h8m-8 4h6"));
    focus.title = "Focus mode";
    focus.setAttribute("aria-label", "Focus mode");
    focus.setAttribute("aria-pressed", "false");
    const end = make(body.parentNode, "div", "article-end");
    body.after(end);
    const mark = button(end, "", () => {
      const complete = !readStories().has(url);
      if (!markRead(url, complete)) return announce("Couldn’t save reading status");
      document.body.toggleAttribute("data-keep-unread", !complete);
      update();
    });
    const update = () => {
      const done = readStories().has(url);
      mark.textContent = done ? "✓ Read · Mark unread" : "Mark as read";
    };
    update();
    window.addEventListener("storage", update);
    window.addEventListener("pageshow", update);
    window.addEventListener("presence-read", update);
    make(end, "a", "", "Saved stories →").href = "/saved/";
    selectPassage(options);
    listen(options, commands);
    bar.querySelector(".reading-size").before(commands);
  };

  return Object.freeze({ start, renderQuotes, loadQuotes });
})();
