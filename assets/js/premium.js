// Fixed Base mainnet deployment. No approval or arbitrary contract input.
const receiver = "0x664fBa038B10Ab0b12Cc9ed3d73966707c585D8e";
const token = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const transfer = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const plans = {monthly:{amount:12,days:30},yearly:{amount:120,days:365}};
const passKey = "presence-pass-v1";
const pendingKey = "presence-pending-v1";
const hashPattern = /^0x[0-9a-f]{64}$/i;
const word = address => address.toLowerCase().slice(2).padStart(64,"0");
const units = amount => BigInt(amount)*1000000n;

export function payment(from, plan) {
  if (!/^0x[0-9a-f]{40}$/i.test(from) || from.toLowerCase() === receiver.toLowerCase() ||
      !Object.hasOwn(plans,plan)) throw Error("Invalid payment");
  const amount = units(plans[plan].amount).toString(16).padStart(64,"0");
  return {chainId:"0x2105",from,to:token,data:"0xa9059cbb"+word(receiver)+amount};
}

function client(url) {
  return async (method,params=[]) => {
    const res = await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),credentials:"omit",
      redirect:"error",signal:AbortSignal.timeout(10000)});
    if (!res.ok) throw Error("RPC unavailable");
    const result = await res.json();
    if (result.error || result.result === undefined) throw Error("RPC unavailable");
    return result.result;
  };
}

export async function verify(rpc, user, hash) {
  if (!hashPattern.test(hash)) return null;
  const [chain,receipt,height] = await Promise.all([
    rpc("eth_chainId"),rpc("eth_getTransactionReceipt",[hash]),rpc("eth_blockNumber")
  ]);
  if (chain !== "0x2105" || !Number.isSafeInteger(Number(height))) throw Error("Base unavailable");
  if (!receipt) return {pending:true};
  if (receipt.status !== "0x1" || receipt.transactionHash !== hash ||
      receipt.to?.toLowerCase() !== token || receipt.from?.toLowerCase() !== user ||
      user === receiver.toLowerCase()) return null;
  const n = Number(receipt.blockNumber);
  if (!Number.isSafeInteger(n) || !n) throw Error("Bad block");
  if (Number(height) - n < 12) return {pending:true};
  const block = await rpc("eth_getBlockByNumber",[receipt.blockNumber,false]);
  if (!block || block.hash !== receipt.blockHash) return {pending:true};
  const paid = Number(block.timestamp)*1000;
  if (!Number.isSafeInteger(paid) || paid > Date.now()+30000) return null;
  for (const {amount,days} of Object.values(plans)) {
    const match = receipt.logs.some(log => !log.removed && log.address.toLowerCase() === token &&
      log.topics[0] === transfer && log.topics[1] === "0x"+word(user) &&
      log.topics[2] === "0x"+word(receiver) && BigInt(log.data) === units(amount));
    if (match) return {user,hash,until:paid+days*86400000};
  }
  return null;
}

const nodes = ["https://mainnet.base.org","https://base-rpc.publicnode.com"].map(client);
async function onBase(action) {
  for (const rpc of nodes) {
    try { return await action(rpc); } catch { /* Try the other Base endpoint. */ }
  }
  throw Error("Base unavailable");
}

export function validPass(pass) {
  return /^0x[0-9a-f]{40}$/.test(pass?.user) && hashPattern.test(pass.hash) &&
    Number.isSafeInteger(pass.until) && pass.until > Date.now() &&
    pass.until <= Date.now() + 365*86400000 + 30000;
}

export function start() {
  const title = document.querySelector("#payment-title");
  const status = document.querySelector("[data-payment-status]");
  const controls = document.querySelector("[data-payment-controls]");
  const picker = document.querySelector(".plans");
  const detail = document.querySelector("[data-plan-detail]");
  const next = document.querySelector("[data-plan-action]");
  const selected = () => picker.querySelector(":checked").value;
  const read = key => JSON.parse(localStorage.getItem(key) || "null");
  let wallet, user, timer, busy=false, waiting=false;
  function add(tag, text, parent=controls) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function button(label, fn, parent) {
    const b = add("button",label,parent);
    b.type = "button";
    b.onclick = () => run(fn);
    return b;
  }
  async function run(fn) {
    if (busy) return;
    busy = picker.disabled = true;
    controls.setAttribute("aria-busy","true");
    try { await fn(); }
    catch (err) {
      status.textContent = err?.code === 4001 ? "Request canceled in your wallet." :
        "Couldn’t complete the check. Review your wallet before paying again. You can restore access with your transaction hash.";
      if (!controls.querySelector("button")) button("Retry",show);
    } finally {
      busy = false;
      picker.disabled = waiting;
      controls.removeAttribute("aria-busy");
    }
  }
  function changePlan() {
    const {amount,days} = plans[selected()];
    detail.textContent = amount + " USDC for " + days + " days. No automatic renewal.";
    if (user) connected();
  }
  function receipt(hash) {
    const link=add("a","View payment on BaseScan ↗");
    link.href="https://basescan.org/tx/"+hash;
    link.rel="noopener noreferrer";
    link.target="_blank";
  }
  function active(pass) {
    controls.replaceChildren();
    title.textContent = "Your Premium pass";
    status.textContent = "Access until " + new Date(pass.until).toLocaleString() + ". No automatic renewal.";
    document.querySelector("#membership").textContent = "Premium active";
    picker.hidden = true;
    detail.textContent = status.textContent;
    document.querySelector("[data-plan-note]").textContent = "Your notes and preferences stay in this browser.";
    next.href="/saved/#my-feed";
    next.textContent="Open my feed →";
    document.querySelector("[data-plan-restore]").textContent="View payment";
    receipt(pass.hash);
    button("Remove access from this browser",()=>{
      localStorage.removeItem(passKey);
      location.reload();
    });
  }
  async function check(hash, owner, attempts=0) {
    clearTimeout(timer);
    if (!hashPattern.test(hash)) {status.textContent="Enter the 66-character transaction hash, starting with 0x.";return;}
    hash=hash.toLowerCase();
    status.textContent="Checking the payment on Base…";
    const proof=await onBase(rpc=>verify(rpc,owner,hash));
    waiting = !!proof?.pending;
    if (!proof || proof.until <= Date.now()) {
      if (read(pendingKey)?.hash === hash) localStorage.removeItem(pendingKey);
      status.textContent=proof ? "This pass has expired. Connect your wallet to renew." :
        "This receipt does not match the connected wallet or plan. Check your transaction before paying again.";
      if (!controls.querySelector("button")) button("Back to payment",show);
      return;
    }
    if (proof.pending) {
      controls.replaceChildren();
      receipt(hash);
      status.textContent="Waiting for 12 confirmations on Base. Don’t send another payment.";
      if (attempts < 16) timer=setTimeout(()=>run(()=>check(hash,owner,attempts+1)),6000);
      else {
        button("Check again",()=>check(hash,owner));
        button("Clear pending check",()=>{
          if (window.confirm("Only clear if the transfer was dropped or replaced. Keep your hash to restore it later.")) {
            localStorage.removeItem(pendingKey);
            location.reload();
          }
        });
      }
      return;
    }
    localStorage.setItem(passKey,JSON.stringify(proof));
    localStorage.removeItem(pendingKey);
    active(proof);
  }
  async function send() {
    const plan=selected();
    const tx=payment(user,plan);
    const request=(method,params=[])=>wallet.request({method,params});
    if (await request("eth_chainId") !== tx.chainId) {
      await request("wallet_switchEthereumChain",[{chainId:tx.chainId}]);
    }
    if (await request("eth_chainId") !== tx.chainId ||
        (await request("eth_accounts"))[0]?.toLowerCase() !== user) throw Error("Reconnect wallet");
    if (read(pendingKey) || validPass(read(passKey))) return show();
    const [balance,code]=await onBase(async rpc=>{
      if (await rpc("eth_chainId") !== tx.chainId) throw Error();
      const [value,code]=await Promise.all([
        rpc("eth_call",[{to:token,data:"0x70a08231"+word(user)},"latest"]),
        rpc("eth_getCode",[user,"latest"])
      ]);
      return [BigInt(value),code];
    });
    if (code !== "0x" && !/^0xef0100[0-9a-f]{40}$/i.test(code)) {
      status.textContent="Use a personal wallet that can send a direct transfer. Contract wallets are unsupported.";
      return;
    }
    if (balance < units(plans[plan].amount)) {
      status.textContent="Insufficient native USDC on Base. Check your token and network.";
      return;
    }
    status.textContent="Review the recipient, amount and network fee in your wallet.";
    const hash=await request("eth_sendTransaction",[tx]);
    if (!hashPattern.test(hash)) throw Error("Unknown transaction");
    waiting=true;
    controls.replaceChildren();
    receipt(hash);
    localStorage.setItem(pendingKey,JSON.stringify({hash:hash.toLowerCase(),user}));
    await check(hash,user);
  }
  function connected() {
    controls.replaceChildren();
    const {amount,days}=plans[selected()];
    status.textContent="Wallet " + user.slice(0,6) + "…" + user.slice(-4) + " · " + days +
      " days. Confirm only a direct USDC transfer on Base. Payments are irreversible.";
    add("p","Recipient · "+receiver);
    button("Pay "+amount+" USDC on Base",()=>{
      if (!navigator.locks) return send();
      return navigator.locks.request(pendingKey,{ifAvailable:true},lock=>{
        if (lock) return send();
        status.textContent="Another tab is processing a payment. Check that tab before continuing.";
      });
    });
    const details=add("details","");
    add("summary","Restore access with a transaction hash",details);
    const input=add("input","",details);
    input.placeholder="0x…";
    input.setAttribute("aria-label","Base transaction hash");
    button("Verify transfer",()=>check(input.value.trim(),user),details);
  }
  async function connect() {
    wallet=window.ethereum;
    if (!wallet?.request) {
      status.textContent="Use a browser wallet extension or open presence.news/premium/ in the browser inside your wallet app.";
      return;
    }
    const [address]=await wallet.request({method:"eth_requestAccounts"});
    user=address.toLowerCase();
    if (user === receiver.toLowerCase()) {
      user=null;
      status.textContent="This is the receiving wallet. Choose a different wallet to purchase a pass.";
      return;
    }
    payment(user,selected());
    wallet.on?.("accountsChanged",()=>{ if (!busy && !read(pendingKey)) location.reload(); });
    connected();
  }
  function show() {
    controls.replaceChildren();
    const pass=read(passKey);
    if (validPass(pass)) return active(pass);
    const pending=read(pendingKey);
    if (pending && hashPattern.test(pending.hash)) return check(pending.hash,pending.user);
    user=null;
    button("Connect wallet",connect);
  }
  picker.onchange=changePlan;
  changePlan();
  try {
    localStorage.setItem("presence-storage-test","1");
    localStorage.removeItem("presence-storage-test");
    run(show);
  } catch {
    status.textContent="Enable browser storage before paying so this device can keep your receipt.";
  }
}
