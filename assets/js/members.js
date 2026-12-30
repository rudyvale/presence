export function openLibrary({user, until, library, readingArticle, stories, safeStoryUrl, bookmarks, appendText, currentEntry}) {
  const active = until > Date.now();
  const noteKey = "presence-notes-" + user;
  const feedKey = "presence-feed-" + user;
  const read = key => {
    try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
  };
  const notes = () => Object.entries(read(noteKey)).filter(([url,note]) => safeStoryUrl(url)
    && typeof note?.text === "string" && typeof note.title === "string");
  const add = (parent, tag, text) => appendText(parent, tag, "", text);
  const link = (parent, title, url) => { add(parent, "a", title).href = url; };
  const disclosure = (title, parent) => {
    const box = document.createElement("details");
    box.className = "member-tool";
    add(box, "summary", title);
    parent.append(box);
    return box;
  };
  if (readingArticle) {
    const url = location.pathname;
    if (!safeStoryUrl(url)) return;
    const existing = notes().find(([path]) => currentEntry(path) === url);
    if (!active && !existing) return;
    const box = disclosure("My note",readingArticle);
    readingArticle.querySelector(".article__body").before(box);
    box.id = "my-note";
    box.open = location.hash === "#my-note";
    if (!active) {
      add(box,"p",existing[1].text);
      return;
    }
    const input = add(box,"textarea","");
    input.value = existing?.[1].text || "";
    input.maxLength = 10000;
    input.rows = 4;
    input.placeholder = "What do you want to remember?";
    input.setAttribute("aria-label","Personal note");
    const status = add(box,"small","Notes stay in this browser. Clear the text to delete a note.");
    status.setAttribute("role","status");
    input.oninput = () => {
      if (Date.now() >= until) { status.textContent = "Renew Premium to edit this note."; return; }
      const updated = Object.fromEntries(notes().filter(([path]) => currentEntry(path) !== url));
      if (input.value.trim()) updated[url] = {title:readingArticle.querySelector("h1").textContent, text:input.value};
      try {
        localStorage.setItem(noteKey, JSON.stringify(updated));
        status.textContent = updated[url] ? "Saved in this browser" : "Note deleted";
      } catch { status.textContent = "Couldn’t save. Copy your note before leaving."; }
    };
    return;
  }
  if (!library || (!active && !notes().length)) return;
  const tools = document.createElement("section");
  library.querySelector(".digest-header").after(tools);
  if (active) {
    const feed = disclosure("My feed", tools);
    feed.id = "my-feed";
    feed.open = location.hash === "#my-feed";
    const preferences = read(feedKey);
    const filters = add(feed,"div","");
    filters.className = "member-filters";
    const checks = ["Crypto","Technology","Companies"].map(section => {
      const label = add(filters,"label",section);
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = section.toLowerCase();
      input.checked = !Array.isArray(preferences.sections) || preferences.sections.includes(input.value);
      label.prepend(input);
      return input;
    });
    const search = add(feed,"input","");
    search.type = "search";
    search.maxLength = 100;
    search.value = preferences.term || "";
    search.placeholder = "Filter by keyword or project";
    search.setAttribute("aria-label","Filter my feed");
    const results = add(feed,"div","");
    const storage = add(feed,"small","");
    const entries = stories.filter(s => !s.editionOf).sort((a,b) => b.publishedAt-a.publishedAt);
    const refresh = () => {
      const sections = checks.filter(c => c.checked).map(c => c.value);
      const term = search.value.toLowerCase().trim();
      try { localStorage.setItem(feedKey, JSON.stringify({sections,term})); }
      catch { storage.textContent = "Couldn’t save feed settings."; }
      results.replaceChildren();
      for (const story of entries) {
        if (!sections.includes(story.category) ||
            ![story.title, story.summary, story.searchTopics, ...(story.projects || [])].some(v => v.toLowerCase().includes(term))) continue;
        const row = add(results,"div","");
        add(row,"small",story.date + " · " + story.readingTime);
        link(row,story.title,story.url);
        if (results.childElementCount === 15) break;
      }
      if (!results.childElementCount) add(results,"p",sections.length ? "No matches. Try a different keyword." : "Choose a section.");
    };
    filters.onchange = search.oninput = refresh;
    refresh();
  }
  const pad = disclosure(active ? "Notes & export" : "My notes",tools);
  const output = add(pad,"div","");
  const render = () => {
    output.replaceChildren();
    for (const [url, note] of notes()) {
      link(output,note.title,currentEntry(url)+"#my-note");
      add(output,"p",note.text);
    }
    if (!output.childElementCount) add(output,"p","Open an article and select My note to start writing.");
  };
  pad.ontoggle = render;
  const download = add(pad,"button",active ? "Export bookmarks and notes" : "Download my notes");
  download.onclick = () => {
    const lines = ["# Presence",""];
    if (active && Date.now() < until) {
      const titles = new Map(stories.map(s => [s.url,s.title]));
      lines.push("## Bookmarks","");
      for (const url of bookmarks()) lines.push("- " + (titles.get(url) || url) + " <https://presence.news" + url + ">");
    }
    lines.push("","## Notes","");
    for (const [url,note] of notes()) lines.push("### "+note.title,"https://presence.news"+url,"",note.text,"");
    const file = URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/markdown;charset=utf-8"}));
    const a = document.createElement("a");
    a.href = file;
    a.download = "presence-library.md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(file),30000);
  };
}
