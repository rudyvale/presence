(() => {
  "use strict";
  const get = id => document.getElementById(id);
  const gate = document.querySelector(".desk-gate");
  const field = get("access");
  const entry = get("main").dataset.edition;
  const library = get("desk-library");
  const reader = get("desk-reader");
  const results = get("desk-results");
  const query = get("desk-query");
  const full = get("deep-search");
  const filters = ["section", "kind", "editor", "year"].map(id => get("desk-" + id));
  const order = get("desk-order");
  const queues = get("desk-queues");
  const status = get("desk-status");
  const pageInput = get("desk-page");
  const title = get("library-title");
  const work = get("desk-work");
  const frame = get("desk-story");
  const filterToggle = get("desk-filter-toggle");
  const selectionFile = get("desk-selection-file");
  const importNote = get("desk-import-note");
  const fmt = new Intl.NumberFormat("en-US");
  const calendar = new Intl.DateTimeFormat("en-US", {month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
  const count = v => fmt.format(v);
  const date = v => v ? calendar.format(new Date(v + "T00:00:00Z")) : "Date unavailable";
  const sectionName = s => s[0].toUpperCase()+s.slice(1);
  const normal = s => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const labels = {all:"All articles", ready:"Edited", requires_review:"Needs review", blocking:"Blocked", selected:"Selected"};
  const stage = row => ["informational","warning"].includes(row.status) ? "ready" : row.status;
  const minutes = row => row.wc ? " · " + Math.ceil(row.wc/225) + " min read" : "";
  const owners = row => row.by.join(", ") || "Author not listed";
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const blocks = new Map();
  const photos = new Set();
  const chosen = new Set();
  let catalog, terms, termRequest, session, observer;
  let queue="all", page=1, active=-1, position=0, matches=[], textSize=1, revision=0, searchTimer;
  let previousState=null;
  const make = (name, cls, value) => {
    const node = document.createElement(name);
    if (cls) node.className = cls;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  const button = (text,cls,handler) => {
    const b=make("button",cls,text);
    b.type="button";
    b.addEventListener("click",handler);
    return b;
  };
  const bytes = s => Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const imageURL = buffer => {
    const url = URL.createObjectURL(new Blob([buffer],{type:"image/webp"}));
    photos.add(url);
    return url;
  };
  function freeImages() {
    observer?.disconnect();
    // Let pending decodes finish when a filter replaces a row during loading.
    const retired = [...photos];
    if (retired.length) setTimeout(()=>retired.forEach(url=>URL.revokeObjectURL(url)),1500);
    photos.clear();
  }

  // The key exists only in this page's memory. Only opaque file names leave the tab.
  async function load(handle, kind, current) {
    if (!/^[0-9a-f]{40}$/.test(handle)) throw new Error("Invalid edition");
    const path = `/assets/desk/${handle.slice(0,2)}/${handle}.bin`;
    const resp = await fetch(path,{credentials:"omit",referrerPolicy:"no-referrer",signal:current.signal,redirect:"error"});
    if (!resp.ok) throw new Error("Unavailable file");
    const packed = new Uint8Array(await resp.arrayBuffer());
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256",packed));
    if (Array.from(digest.subarray(0,20),x=>x.toString(16).padStart(2,"0")).join("")!==handle) throw new Error("Incomplete file");
    const opened = await crypto.subtle.decrypt({
      name:"AES-GCM", iv:packed.subarray(0,12), additionalData:encoder.encode("presence-desk-v1/" + kind)
    },current.key,packed.subarray(12));
    if (current.signal.aborted) throw new DOMException("Locked","AbortError");
    if (kind==="image") return opened;
    const stream = new Blob([opened]).stream().pipeThrough(new DecompressionStream("gzip"));
    return JSON.parse(decoder.decode(await new Response(stream).arrayBuffer()));
  }
  async function blockFor(index) {
    const n=Math.floor(index/catalog.size), slot=index%catalog.size;
    let request=blocks.get(n);
    if (!request) {
      request=load(catalog.blocks[n],"stories",session);
      blocks.set(n,request);
      request.catch(()=>{if (blocks.get(n)===request) blocks.delete(n);});
      if(blocks.size>16)blocks.delete(blocks.keys().next().value);
    }
    return (await request)[slot];
  }
  function lock(focus=true) {
    ++revision;
    clearTimeout(searchTimer);
    session?.controller.abort();
    freeImages();
    catalog=terms=termRequest=session=null;
    blocks.clear();
    chosen.clear();
    matches=[];
    previousState=null;
    queue="all"; page=1; active=-1; position=0; textSize=1;
    frame.replaceChildren();
    results.replaceChildren();
    queues.replaceChildren();
    importNote.hidden=true;
    importNote.textContent="";
    pageInput.value="1";
    pageInput.max="1";
    get("desk-total").textContent="";
    get("desk-import").hidden=get("desk-download").hidden=true;
    work.hidden=true;
    gate.hidden=false;
    reader.hidden=true;
    library.hidden=false;
    filters.forEach(select=>{select.options.length=1;select.selectedIndex=0;});
    field.value=query.value=order.value="";
    order.selectedIndex=0;
    full.checked=false;
    filterToggle.setAttribute("aria-expanded","false");
    field.removeAttribute("aria-invalid");
    get("unlock-msg").textContent="Your key stays in this tab.";
    get("desk-range").textContent=status.textContent="";
    if (history.state?.desk) history.replaceState(null,"",location.pathname);
    if (focus) {
      window.scrollTo({top:0,behavior:"instant"});
      field.focus({preventScroll:true});
    }
  }
  get("lock").addEventListener("click",()=>lock());
  window.addEventListener("pagehide",()=>lock(false));
  const fileInput = get("access-file");
  get("choose-key").addEventListener("click",()=>fileInput.click());
  fileInput.addEventListener("change",async()=>{
    const file=fileInput.files[0];
    fileInput.value="";
    if(!file)return;
    try {
      if(file.size>128)throw new Error();
      const code=(await file.text()).trim();
      if(!/^[a-zA-Z0-9_-]{43}$/.test(code))throw new Error();
      field.value=code;
      get("unlock").requestSubmit();
    } catch {
      get("unlock-msg").textContent="Choose the text file containing your access key.";
      field.setAttribute("aria-invalid","true");
    }
  });
  field.addEventListener("input",()=>{
    if (field.hasAttribute("aria-invalid")) {
      field.removeAttribute("aria-invalid");
      get("unlock-msg").textContent="Your key stays in this tab.";
    }
  });
  get("unlock").addEventListener("submit",async e=>{
    e.preventDefault();
    const submit=e.currentTarget.querySelector("button[type=submit]");
    if(submit.disabled)return;
    const msg=get("unlock-msg");
    const token=field.value.trim();
    const attempt=++revision;
    field.value="";
    field.removeAttribute("aria-invalid");
    submit.disabled=true;
    msg.textContent="Opening archive…";
    try {
      if(!window.crypto?.subtle||!window.DecompressionStream)throw new Error("Browser");
      if(!/^[a-zA-Z0-9_-]{43}$/.test(token))throw new Error("Key");
      const raw=bytes(token.replace(/-/g,"+").replace(/_/g,"/")+"=");
      if(btoa(String.fromCharCode(...raw)).replace(/\+/g,"-").replace(/\//g,"_").slice(0,43)!==token)throw new Error("Key");
      const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);
      raw.fill(0);
      if(attempt!==revision)return;
      const controller=new AbortController();
      session={key,controller,signal:controller.signal};
      const data=await load(entry,"catalog",session);
      if(attempt!==revision)return;
      if(data.version!==1||!data.items?.length)throw new Error("Catalog");
      catalog=data;
      setup();
      gate.hidden=true;
      work.hidden=false;
      title.focus({preventScroll:true});
      window.scrollTo({top:0,behavior:"instant"});
      if(history.state?.desk)history.replaceState(null,"",location.pathname);
      refresh();
    } catch (error) {
      if(attempt!==revision)return;
      lock(false);
      if(error.name==="OperationError"||error.message==="Key"){
        msg.textContent="This key didn’t work. Check it and try again.";
        field.setAttribute("aria-invalid","true");
      } else if (error.message==="Browser") {
        msg.textContent="Use a current browser over HTTPS to open this edition.";
      } else {
        msg.textContent="The archive couldn’t load. Check your connection and try again.";
      }
      field.focus();
    } finally {submit.disabled=false;}
  });
  function values(row) {
    return [row.section,row.kind,row.editor||"Unassigned",row.date?.slice(0,4)||"Undated"];
  }
  function setup() {
    const options=filters.map(()=>new Set());
    const totals={all:catalog.items.length,ready:0,requires_review:0,blocking:0,selected:0};
    for (const item of catalog.items) {
      values(item).forEach((value,i)=>options[i].add(value));
      item.heading=normal(item.title);
      item.find=normal([item.title,...item.by,item.editor,item.kind,item.section,item.keywords].join(" "));
      totals[stage(item)]++;
    }
    options.forEach((set,i)=>{
      const list=Array.from(set).sort();
      if(i===3)list.reverse();
      for (const x of list) filters[i].add(new Option(i===0?sectionName(x):x,x));
    });
    const dates=Array.from(options[3]).filter(d=>/^\d{4}$/.test(d)).sort();
    get("desk-range").textContent=`${count(totals.all)} articles · ${dates.at(0)}–${dates.at(-1)}`;
    for (const [value,name] of Object.entries(labels)) {
      const b=button(name,null,()=>{queue=value;refresh();});
      b.dataset.queue=value;
      b.append(make("span",null,count(totals[value])));
      queues.append(b);
    }
  }
  function select(index,button) {
    const selected=!chosen.has(index);
    if(selected)chosen.add(index);else chosen.delete(index);
    button.setAttribute("aria-pressed",String(selected));
    if(button.classList.contains("desk-check-text"))button.textContent=selected?"Remove from selection":"Add to selection";
    get("desk-download").hidden=!chosen.size;
    queues.querySelector('[data-queue="selected"] span').textContent=count(chosen.size);
    if(queue==="selected"&&active<0)refresh(false);
  }
  function checkButton(index,asText) {
    const b=button("",asText?"desk-check-text":"desk-check",()=>select(index,b));
    b.setAttribute("aria-pressed",String(chosen.has(index)));
    if(asText)b.textContent=chosen.has(index)?"Remove from selection":"Add to selection";
    else {
      b.setAttribute("aria-label","Select " + catalog.items[index].title);
      b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18"/><path d="m7 12 3 3 7-7"/></svg>';
    }
    return b;
  }
  get("desk-download").addEventListener("click",()=>{
    const rows=[...chosen].map(n=>{
      const a=catalog.items[n];
      return {slug:a.slug,title:a.title,originalDate:a.date,authors:a.by,editor:a.editor,status:a.status};
    });
    const blob=new Blob([JSON.stringify({edition:entry,articles:rows},null,2)],{type:"application/json"});
    const link=make("a");
    link.href=URL.createObjectURL(blob);
    link.download="Presence-selection.json";
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),3000);
  });
  get("desk-import").addEventListener("click",()=>selectionFile.click());
  selectionFile.addEventListener("change",async()=>{
    const file=selectionFile.files[0], current=session;
    selectionFile.value="";
    if(!file||!current)return;
    try {
      if(file.size>8*1024*1024)throw new Error();
      const data=JSON.parse(await file.text());
      if(session!==current||active!==-1||queue!=="selected")return;
      if(data?.edition!==entry||!Array.isArray(data.articles)||!data.articles.length||data.articles.length>catalog.items.length)throw new Error();
      const lookup=new Map(catalog.items.map((row,index)=>[row.slug,index]));
      const ids=data.articles.map(row=>lookup.get(row?.slug));
      if(ids.includes(undefined))throw new Error();
      const before=chosen.size;
      for(const index of ids)chosen.add(index);
      queues.querySelector('[data-queue="selected"] span').textContent=count(chosen.size);
      reset("selected");
      importNote.textContent=chosen.size===before?"All articles in this file are already selected.":"Added to selection: "+count(chosen.size-before)+".";
    }catch{
      if(session!==current||active!==-1||queue!=="selected")return;
      importNote.textContent="Choose a selection JSON file exported from this edition.";
    }
    importNote.hidden=false;
  });

  async function termMatches(words, current) {
    if(!terms) {
      if(!termRequest)termRequest=load(catalog.terms,"terms",current);
      const data=await termRequest;
      if(session!==current)return [];
      terms=data;
    }
    return words.map(w=>{
      const ids=new Set();
      let n=0;
      if(Object.hasOwn(terms,w))for (const diff of terms[w]){n+=diff;ids.add(n);}
      return ids;
    });
  }
  async function refresh(first=true,scroll=false) {
    if(!catalog||active!==-1)return;
    const seq=++revision;
    if(first)page=1;
    importNote.hidden=true;
    get("desk-import").hidden=queue!=="selected";
    const q=normal(query.value);
    const words=q.split(" ").filter(Boolean);
    const selectedFilters=filters.map(f=>f.value);
    for(const b of queues.children)b.setAttribute("aria-pressed",String(b.dataset.queue===queue));
    get("desk-clear").hidden=!(q||full.checked||queue!=="all"||selectedFilters.some(Boolean)||order.value!=="latest");
    get("desk-download").hidden=!chosen.size;
    let extra=[];
    if(words.length&&full.checked){
      if(!terms)status.textContent="Loading text index…";
      try{extra=await termMatches(words,session);}
      catch{
        if(seq!==revision)return;
        termRequest=null;
        status.textContent="Couldn’t load the text index. ";
        status.append(button("Try again","desk-link",()=>refresh()));
        return;
      }
    }
    if(seq!==revision)return;
    matches=[];
    const ranking=[];
    catalog.items.forEach((row,n)=>{
      if(queue==="selected"?!chosen.has(n):queue!=="all"&&stage(row)!==queue)return;
      if(values(row).some((v,i)=>selectedFilters[i]&&selectedFilters[i]!==v))return;
      if(words.some((w,j)=>!row.find.includes(w)&&!extra[j]?.has(n)))return;
      ranking[n]=q&&row.heading.includes(q)?2:q&&words.every(w=>row.heading.includes(w))?1:0;
      matches.push(n);
    });
    if(order.value==="early")matches.reverse();
    if(order.value==="name")matches.sort((a,b)=>catalog.items[a].title.localeCompare(catalog.items[b].title,"en"));
    if(q&&order.value==="latest")matches.sort((a,b)=>ranking[b]-ranking[a]);
    if(seq===revision)display(scroll);
  }
  function reset(target) {
    clearTimeout(searchTimer);
    filters.forEach(f=>f.selectedIndex=0);
    queue=target==="selected"?"selected":"all";
    order.selectedIndex=0;query.value="";full.checked=false;
    refresh();
  }
  filterToggle.addEventListener("click",()=>{
    filterToggle.setAttribute("aria-expanded",String(filterToggle.getAttribute("aria-expanded")!=="true"));
  });
  function move(n){
    if(!Number.isInteger(n)||n<1||n>Math.ceil(matches.length/catalog.size)) {pageInput.value=String(page);return;}
    page=n;
    display(true);
  }
  get("desk-clear").addEventListener("click",reset);
  for(const el of [...filters,order,full])el.addEventListener("change",()=>refresh());
  query.addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>refresh(),130);});
  get("desk-back").addEventListener("click",()=>move(page-1));
  get("desk-next").addEventListener("click",()=>move(page+1));
  pageInput.addEventListener("change",()=>move(Number(pageInput.value)));
  pageInput.addEventListener("keydown",ev=>{
    if(ev.key==="Enter"){ ev.preventDefault(); pageInput.blur(); }
  });
  const alignTop=()=>document.querySelector(".desk-result-bar").scrollIntoView({block:"start",behavior:"instant"});
  function display(scroll=false) {
    freeImages();
    results.replaceChildren();
    const pages=Math.max(1,Math.ceil(matches.length/catalog.size));
    page=Math.min(page,pages);
    const first=(page-1)*catalog.size, end=Math.min(matches.length,first+catalog.size);
    pageInput.value=String(page);pageInput.max=String(pages);
    get("desk-back").disabled=page===1;get("desk-next").disabled=page===pages;
    get("desk-total").textContent="of "+count(pages);
    document.querySelector(".desk-pagination").hidden=pages===1;
    status.textContent=matches.length?`${count(first+1)}–${count(end)} of ${count(matches.length)}`:"No results";
    if(!matches.length){
      const empty=make("div","desk-empty");
      empty.append(make("h2",null,queue==="selected"&&!chosen.size?"Your selection is empty":"No articles match these filters"),
        make("p",null,queue==="selected"&&!chosen.size?"Use the checkbox beside a title to collect articles for export.":"Try a different search or clear the filters."),
        button("Show all articles","desk-link",reset));
      results.append(empty);
      return;
    }
    observer=new IntersectionObserver((events,watcher)=>events.forEach(e=>{
      if(!e.isIntersecting||!e.target.isConnected||watcher!==observer)return;
      watcher.unobserve(e.target);
      thumbnail(e.target);
    }),{rootMargin:"450px 0px"});
    for(const index of matches.slice(first,end)) {
      const item=catalog.items[index];
      const row=make("article","desk-row");
      const text=make("div","desk-copy");
      const meta=make("p","desk-meta");
      meta.append(make("span",null,sectionName(item.section)),make("span",null,item.kind),make("span",null,date(item.date)));
      const h=make("h2");
      const link=button(item.title,"desk-headline",()=>openStory(index));
      h.append(link);
      text.append(meta,h,make("p","desk-snippet",item.intro||"Text unavailable in this edition."));
      const side=make("div","desk-side");
      const state=stage(item);
      side.append(make("span","desk-stage is-"+state,labels[state]),make("span","desk-assignee",item.editor||"Unassigned"));
      const art=make("div","desk-thumb");
      if(item.has){
        art.dataset.index=index;
        observer.observe(art);
      }else art.append(make("span",null,"No cover"));
      row.append(art,text,side,checkButton(index,false));
      results.append(row);
    }
    if(scroll) {alignTop();results.querySelector("button")?.focus({preventScroll:true});}
  }
  async function thumbnail(el) {
    const current=session;
    try{
      const data=await blockFor(Number(el.dataset.index));
      if(!el.isConnected||session!==current||!data.thumb)return;
      const image=make("img");
      image.alt="";image.decoding="async";image.src=imageURL(bytes(data.thumb));
      el.replaceChildren(image);
    }catch{if(el.isConnected&&session===current)el.textContent="Preview unavailable";}
  }

  function sizeStory() {
    frame.dataset.size=String(textSize);
    get("desk-smaller").disabled=textSize===0;
    get("desk-larger").disabled=textSize===3;
  }
  get("desk-smaller").addEventListener("click",()=>{textSize=Math.max(0,textSize-1);sizeStory();});
  get("desk-larger").addEventListener("click",()=>{textSize=Math.min(3,textSize+1);sizeStory();});

  function formatTables(root) {
    // The source sometimes puts price labels and values in adjacent tables.
    for (const table of root.querySelectorAll("table")) {
      if(table.tHead&&!table.tHead.textContent.trim())table.tHead.remove();
      const rows=Array.from(table.rows);
      if(!rows.length)continue;
      for(let i=rows[0].cells.length-1;i>=0;i--){
        if(rows.every(row=>row.cells[i]&&!row.cells[i].textContent.trim())&&rows[0].cells.length>1){
          for(const row of rows)row.deleteCell(i);
        }
      }
    }
    for(const box of root.querySelectorAll(".table-scroll")){
      const labels=box.querySelector("table");
      if(labels.rows.length!==1||labels.tHead)continue;
      const cells=Array.from(labels.rows[0].cells);
      if(cells.length!==3||!/^24/.test(cells[1].textContent.trim())||!/^7/.test(cells[2].textContent.trim()))continue;
      const next=box.nextElementSibling;
      const data=next?.matches(".table-scroll")&&next.querySelector("table");
      if(!data||data.tHead||!data.rows.length||!Array.from(data.rows).every(row=>row.cells.length===3))continue;
      const header=data.createTHead().insertRow();
      for(const cell of cells){
        const label=make("th");
        label.scope="col";
        label.append(...cell.childNodes);
        header.append(label);
      }
      data.classList.add("desk-prices");
      box.remove();
    }
  }

  // Only article markup sanitized at export can reach the reading column.
  function fragment(html) {
    const t=make("template");
    t.innerHTML=html;
    for(const node of t.content.querySelectorAll("*")){
      if(!/^(P|BR|H[2-6]|STRONG|B|I|EM|DEL|S|HR|UL|OL|LI|A|CODE|PRE|BLOCKQUOTE|TABLE|THEAD|TH|TR|TD|TBODY|SUP|SUB|FOOTER|DIV)$/.test(node.tagName))throw new Error("Unsupported markup");
      for(const attr of [...node.attributes]){
        if(!["class","lang","data-footer-id","tabindex","role","aria-label","start","target","rel","href"].includes(attr.name))node.removeAttribute(attr.name);
      }
      if(node.tagName==="A"){
        const href=node.getAttribute("href")||"";
        if(!/^https?:\/\//i.test(href))node.removeAttribute("href");
        node.target="_blank";
        node.rel="noopener noreferrer";
      }
    }
    if(t.content.querySelector("table"))formatTables(t.content);
    return t.content;
  }
  const goToMatch = (by)=>{
    const target=matches[matches.indexOf(active)+by];
    if(target!==undefined)openStory(target,false);
  };
  get("desk-prev-story").addEventListener("click",()=>goToMatch(-1));
  get("desk-next-story").addEventListener("click",()=>goToMatch(1));
  function listing() {
    if(!session||active===-1)return;
    ++revision;
    const where=active;
    active=-1;
    frame.replaceChildren();
    reader.hidden=true;
    library.hidden=false;
    const found=matches.indexOf(where);
    const saved=previousState;
    if(saved&&found>=0)page=Math.floor(found/catalog.size)+1;
    const after=()=>{
      if(!session||active!==-1)return;
      if(!saved){
        alignTop();
        (results.querySelector(".desk-headline")||title).focus({preventScroll:true});
        return;
      }
      const link=results.querySelectorAll(".desk-headline")[matches.indexOf(where)%catalog.size];
      if(saved&&saved.index===where)window.scrollTo({top:saved.y,behavior:"instant"});
      else if(link)link.scrollIntoView({block:"center",behavior:"instant"});
      else alignTop();
      (link||title).focus({preventScroll:true});
    };
    refresh(false).then(after);
  }
  const back=()=>{
    if(history.state?.desk)history.back();
    else listing();
  };
  get("desk-return").addEventListener("click",back);
  window.addEventListener("popstate",e=>{
    if(!session)return;
    if(e.state?.desk===entry&&Number.isInteger(e.state.index)&&matches.includes(e.state.index)){
      openStory(e.state.index,false);
    }else listing();
  });
  document.addEventListener("keydown",ev=>{
    if(!catalog||ev.defaultPrevented||ev.altKey||ev.ctrlKey||ev.metaKey)return;
    if(ev.key==="Escape"&&active!==-1&&!document.querySelector(".nav__links.is-open"))back();
    if(ev.key==="/"&&active===-1&&!["INPUT","SELECT","TEXTAREA"].includes(ev.target.tagName)){
      ev.preventDefault();query.focus();
    }
  });
  async function showHero(where,content,articleNumber) {
    if(!content.cover)return;
    const current=session;
    const tag=make("img");
    tag.alt="";
    tag.decoding="async";
    if(content.thumb)tag.src=imageURL(bytes(content.thumb));
    where.replaceChildren(tag);
    try{
      const data=await load(content.cover,"image",current);
      if(!where.isConnected||session!==current||articleNumber!==active)return;
      tag.src=imageURL(data);
    }catch{
      if(!where.isConnected||session!==current||articleNumber!==active)return;
      const retry=button("Retry full image","desk-link",()=>showHero(where,content,articleNumber));
      where.append(retry);
    }
  }
  const sourceLink=(url,name)=>{
    const a=make("a","desk-link",name);
    if(/^https:\/\/(?:www\.)?bankless\.com\//.test(url))a.href=url;
    a.target="_blank";a.rel="noopener noreferrer";
    return a;
  };
  async function openStory(index,push=true) {
    if(!catalog||!catalog.items[index])return;
    clearTimeout(searchTimer);
    const seq=++revision, at=matches.indexOf(index);
    if(active===-1)previousState={index,y:window.scrollY};
    active=index;
    freeImages();
    if("scrollRestoration" in history)history.scrollRestoration="manual";
    if(push)history.pushState({desk:entry,index},"",location.pathname);
    else history.replaceState({desk:entry,index},"",location.pathname);
    results.replaceChildren();
    library.hidden=true;
    reader.hidden=false;
    const item=catalog.items[index];
    const main=make("article","desk-main");
    const top=make("div","desk-meta");
    top.append(make("span",null,sectionName(item.section)),make("span",null,item.kind));
    const h=make("h1",null,item.title);
    h.tabIndex=-1;
    const meta=make("div","desk-by");
    meta.append(make("strong",null,owners(item)),make("span",null,date(item.date)+minutes(item)));
    const mobileCredit=make("span","desk-mobile-credit");
    mobileCredit.append(make("span","desk-stage is-"+stage(item),labels[stage(item)]),
      make("span",null,item.editor?"Editor · "+item.editor:"Unassigned"));
    meta.append(mobileCredit);
    const pane=make("aside","desk-details");
    const stageLabel=stage(item);
    const box=make("div","desk-review");
    box.append(make("span","desk-stage is-"+stageLabel,labels[stageLabel]),
      make("p",null,stageLabel==="blocking"?"The draft is incomplete or has a critical issue.":stageLabel==="requires_review"?"Review the text against the source.":"Edited copy. Publication rights are unconfirmed."),
      make("h3",null,"Presence editor"),make("p",null,item.editor||"Unassigned"),checkButton(index,true));
    pane.append(box);
    const loader=make("p","desk-loading","Loading article…");
    loader.setAttribute("role","status");
    main.append(top,h,meta,loader);
    frame.replaceChildren(main,pane);
    get("desk-prev-story").disabled=at===0;
    get("desk-next-story").disabled=at===matches.length-1;
    sizeStory();
    window.scrollTo({top:0,behavior:"instant"});
    h.focus({preventScroll:true});
    try{
      const data=await blockFor(index);
      if(seq!==revision)return;
      const body=make("div","article__body");
      if(data.body)body.append(fragment(data.body));
      else body.append(make("p","desk-incomplete","This record has a headline but no article text. "),sourceLink(data.source,"Read the original on Bankless"));
      const credit=make("span","desk-credit");
      credit.append(sourceLink(data.source,"Bankless")," · Original publication");
      meta.append(credit);
      const source=make("div","desk-source");
      source.append(make("h3",null,"Original article"),sourceLink(data.source,data.original||"Read on Bankless"));
      if(data.disclosure)source.append(sourceLink("https://www.bankless.com/disclosures","Publisher disclosures"));
      pane.append(source);
      if(data.tags?.length) {
        const topics=make("div","desk-topics");
        topics.append(make("h3",null,"Topics"));
        for(const term of data.tags.slice(0,12)){
          topics.append(button(term,"desk-link",()=>{
            query.value=term;
            filters.forEach(f=>f.selectedIndex=0);
            queue="all";full.checked=false;page=1;order.selectedIndex=0;
            previousState=null;
            back();
          }));
        }
        pane.append(topics);
      }
      const foot=data.footer?fragment(data.footer):null;
      loader.remove();
      if(data.cover){
        const hero=make("figure","desk-hero");
        main.append(hero);
        showHero(hero,data,index);
      }
      main.append(body);
      if(foot)main.append(foot);
    }catch{
      if(seq!==revision)return;
      loader.textContent="Couldn’t load the article. ";
      loader.append(button("Try again","desk-link",()=>openStory(index,false)));
    }
  }
})();
