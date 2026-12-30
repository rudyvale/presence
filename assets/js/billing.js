window.PresenceBilling = (account, auth) => {
  const panel = account.querySelector("[data-membership]");
  const message = panel.querySelector("[data-pass-status]");
  const controls = panel.querySelector("[data-pass-controls]");
  const key = "presence-pass-v1";
  const query = new URLSearchParams(location.search);
  const endpoint = account.dataset.authUrl + "/functions/v1/premium";
  let revision = 0;
  let reader;
  let timer;
  let selected = query.get("plan");
  try {
    selected ||= localStorage.getItem("presence-plan");
    if (selected) localStorage.setItem("presence-plan", selected);
  } catch {}
  if (selected !== "monthly") selected = "yearly";
  const node = (tag, text, parent = controls) => {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  };
  const button = (label, action, parent) => {
    const btn = node("button", label, parent);
    btn.type = "button";
    btn.className = "reader-secondary";
    btn.onclick = () => run(action);
  };
  function cache(until) {
    try { localStorage.setItem(key, JSON.stringify({user:reader.id, until})); } catch {}
  }
  function clear() {
    revision++;
    clearTimeout(timer);
    controls.replaceChildren();
    reader = null;
    try { localStorage.removeItem(key); } catch {}
  }
  async function api(action, hash) {
    const { data:{session} } = await auth.getSession();
    if (!reader || session?.user.id !== reader.id) throw Error();
    const res = await fetch(endpoint, {
      method:"POST", headers:{apikey:account.dataset.authKey, "Content-Type":"application/json",
        Authorization:"Bearer " + session.access_token},
      body:JSON.stringify({action, plan:selected, hash}), signal:AbortSignal.timeout(25000)
    });
    if (res.status === 404) return {offline:true};
    if (res.status === 422) return {invalid:true};
    if (!res.ok) throw Error();
    return res.json();
  }
  async function run(action) {
    const turn = revision;
    const elements = controls.querySelectorAll("input,button,select");
    elements.forEach(el => el.disabled = true);
    try { await action(turn); }
    catch (err) {
      if (turn !== revision) return;
      message.textContent = err?.code === 4001 ? "Wallet request canceled." :
        "Couldn’t complete the request. Check your account and wallet before trying again.";
      if (!controls.querySelector("[data-retry]")) {
        button("Refresh membership", () => load(reader));
        controls.lastChild.dataset.retry = "";
      }
    } finally { elements.forEach(el => el.disabled = false); }
  }
  function remember(hash) {
    try { localStorage.setItem("presence-payment-" + reader.id, hash); } catch {}
  }
  async function confirm(hash, turn, attempts = 0) {
    if (!/^0x[0-9a-f]{64}$/i.test(hash)) {
      message.textContent = "Enter the 66-character transaction hash from your wallet.";
      return;
    }
    const result = await api("confirm",hash.toLowerCase());
    if (turn !== revision) return;
    if (result.invalid) {
      remember("");
      button("Refresh membership", () => load(reader));
      message.textContent = "Transfer didn’t match this account or has expired. Contact support before paying again.";
    } else if (result.pending) {
      remember(hash);
      message.textContent = "Waiting for Base confirmations. Do not send another payment.";
      controls.replaceChildren();
      node("a","View transaction on BaseScan").href = "https://basescan.org/tx/" + hash;
      if (attempts < 16) timer = setTimeout(() => run(t => confirm(hash,t,attempts+1)),6000);
      else {
        button("Check payment", t => confirm(hash,t));
        node("a","Contact support").href = "/contact/?reason=premium#contact-form";
      }
    } else if (result.method === "usdc") {
      remember("");
      await load(reader);
    } else throw Error();
  }
  async function pay(turn) {
    const wallet = window.ethereum;
    if (!wallet?.request) {
      message.textContent = "Open this page in a Base-compatible wallet browser or use a browser wallet extension.";
      return;
    }
    const [from] = await wallet.request({method:"eth_requestAccounts"});
    const tx = await api("transfer");
    const amount = selected === "monthly" ? 12 : 120;
    const expected = "0xa9059cbb" + tx.receiver.slice(2).padStart(64,"0") + (amount*1e6).toString(16).padStart(64,"0");
    if (turn !== revision || tx.token !== "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" ||
        tx.usd !== amount || !/^0x[0-9a-f]{40}$/.test(tx.receiver) || !tx.input.startsWith(expected) ||
        !/^[0-9a-f]{64}$/.test(tx.input.slice(expected.length))) throw Error();
    if (await wallet.request({method:"eth_chainId"}) !== "0x2105") {
      await wallet.request({method:"wallet_switchEthereumChain",params:[{chainId:"0x2105"}]});
    }
    if (await wallet.request({method:"eth_chainId"}) !== "0x2105" || turn !== revision) throw Error();
    if (!window.confirm("Send " + amount + " USDC on Base to " + tx.receiver +
      "? Your wallet will show the network fee. This payment is irreversible.")) return;
    const hash = await wallet.request({method:"eth_sendTransaction",params:[{from,to:tx.token,data:tx.input,chainId:"0x2105"}]});
    if (turn !== revision) return;
    remember(hash);
    controls.replaceChildren();
    node("p","Transaction " + hash);
    await confirm(hash,turn);
  }
  async function load(user) {
    reader = user;
    clearTimeout(timer);
    revision++;
    controls.replaceChildren();
    message.textContent = "Checking membership…";
    await run(async turn => {
      const config = await fetch("/assets/data/premium.json", {cache:"no-cache"}).then(r => r.json());
      const state = config.enabled === true ? await api("status") : {offline:true};
      if (turn !== revision) return;
      const active = Number.isSafeInteger(state.until) && state.until > Date.now();
      cache(active ? state.until : 0);
      if (state.offline || (!state.base && !active)) {
        message.textContent = "Payments aren’t open yet. Your free account is ready.";
        node("a","Ask about the launch").href = "/contact/?reason=premium#contact-form";
        return;
      }
      if (active) {
        remember("");
        message.textContent = "Premium ends on " + new Date(state.until).toLocaleDateString("en-US",{dateStyle:"long"}) +
          ". You can renew once this period ends.";
        node("a","Open my feed and notes").href = "/saved/#my-feed";
        return;
      }
      let pending;
      try { pending = localStorage.getItem("presence-payment-" + user.id); } catch {}
      if (pending) return confirm(pending,turn);
      message.textContent = "Choose your membership.";
      const label = node("label","Plan");
      const select = node("select","");
      select.id = label.htmlFor = "reader-plan";
      select.add(new Option("365 days · 120 USDC","yearly"));
      select.add(new Option("30 days · 12 USDC","monthly"));
      select.value = selected;
      select.onchange = () => { selected = select.value; load(user); };
      if (state.base) {
        node("p","One payment for " + (selected === "yearly" ? 365 : 30) +
          " days. No auto-renewal. Use a Base wallet with ETH for fees. Only payments started here count.");
        button("Pay " + (selected === "yearly" ? 120 : 12) + " USDC on Base", pay);
        const details = node("details","");
        node("summary","Already sent a payment?",details);
        const input = node("input","",details);
        input.placeholder = "Transaction hash (0x…)";
        input.setAttribute("aria-label","Transaction hash");
        button("Verify transfer", t => confirm(input.value.trim(),t),details);
      }
    });
  }
  return {load,clear};
};
