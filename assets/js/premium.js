import {assets,usdc as token,transferEvent as transfer,quote,displayAmount,scan} from "./qr-payment.js?v=3";
const receiver = assets.USDC.address;
const qrKey = "presence-qr-v1";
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

export async function verify(rpc, user, hash, qrUnits) {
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
      log.topics[2] === "0x"+word(receiver) &&
      BigInt(log.data) <= units(amount) && BigInt(log.data) >= units(amount)-100000n &&
      (qrUnits===undefined || BigInt(log.data)===BigInt(qrUnits)));
    if (match) return qrUnits===undefined ? {user,hash,until:paid+days*86400000} : {user,hash,paid,days};
  }
  return null;
}

const nodes = ["https://mainnet.base.org","https://base-rpc.publicnode.com"].map(client);
async function onBase(action, endpoints=nodes) {
  for (const rpc of endpoints) {
    try { return await action(rpc); } catch { /* Try the other Base endpoint. */ }
  }
  throw Error("Base unavailable");
}

// The public Base gateway rate-limits log queries. Use the other node first for QR polling.
const qrBase = action => onBase(action,[nodes[1],nodes[0]]);

export function validPass(pass) {
  const qr = ["BTC","SOL"].includes(pass?.coin);
  const identity = qr ? pass.user?.startsWith(pass.coin+":") && /^(BTC|SOL):[a-zA-Z0-9]{24,90}$/.test(pass.user) &&
    assets[pass.coin].id.test(pass.hash) : /^0x[0-9a-f]{40}$/.test(pass?.user) && hashPattern.test(pass.hash);
  return identity &&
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
    detail.textContent = "$" + amount + " for " + days + " days. No automatic renewal.";
    if (user) connected();
  }
  function receipt(hash, coin="USDC") {
    const link=add("a","View "+coin+" transaction ↗");
    link.href=assets[coin].explorer+hash;
    link.rel="noopener noreferrer";
    link.target="_blank";
    return link;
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
    receipt(pass.hash,pass.coin);
    button("Remove access from this browser",()=>{
      if (["BTC","SOL"].includes(pass.coin) && !confirm("Removing this local pass will require help from support to restore. Keep your transaction ID.")) return;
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
    if (read(qrKey) || read(pendingKey) || validPass(read(passKey))) return show();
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
      status.textContent="No browser wallet detected. Choose a QR code to pay from your phone.";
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
  function choices() {
    title.textContent="Choose a currency";
    status.textContent="Choose a QR code to pay from your phone. Keep this page open for automatic confirmation.";
    const group=add("div","");
    group.className="qr-choices";
    for(const [coin,asset] of Object.entries(assets)) {
      const b=button(coin,async()=>{
        status.textContent="Checking the network and preparing your payment…";
        try {
          const plan=selected();
          const q=await quote(coin,plan,plans[plan].amount,qrBase);
          if(read(qrKey) || read(pendingKey) || validPass(read(passKey))) return show();
          localStorage.setItem(qrKey,JSON.stringify(q));
          openQR(q);
        } catch {
          status.textContent="Couldn’t open a "+coin+" payment. Try again shortly or choose another network.";
        }
      },group);
      add("small",asset.network+" · QR code",b);
    }
    button("Connect wallet",connect);
    add("small","USDC on Base only",controls);
  }
  function openQR(q) {
    const asset=assets[q.coin], amount=displayAmount(q);
    let checking=false;
    waiting=true;
    picker.disabled=true;
    picker.querySelector('[value="'+q.plan+'"]').checked=true;
    user=null;
    changePlan();
    controls.replaceChildren();
    title.textContent="Pay with "+q.coin+" on "+asset.network;
    status.textContent="Waiting for your transfer. You can reopen this page in the same browser.";
    const box=add("div","");
    box.className="qr-invoice";
    const picture=add("img","",box);
    picture.alt=asset.network+" recipient address";
    picture.src="/assets/img/pay/"+q.coin.toLowerCase()+".svg";
    picture.width=picture.height=270;
    const info=add("div","",box);
    add("small",plans[q.plan].days+" days · "+asset.network+" network",info);
    function copyRow(value,label,css) {
      const line=add("div","",info);
      line.className="qr-value "+css;
      const field=add("span",value+(css==="qr-total"?" "+q.coin:""),line);
      const copy=add("button",label,line);
      copy.type="button";
      copy.onclick=async()=>{
        try {
          await navigator.clipboard.writeText(value);
          copy.textContent="Copied";
          setTimeout(()=>copy.textContent=label,1800);
        } catch {
          window.getSelection().selectAllChildren(field);
          copy.textContent="Copy manually";
        }
      };
    }
    copyRow(amount,"Copy amount","qr-total");
    copyRow(asset.address,"Copy address","qr-address");
    add("p","The QR code contains the address only. Send the exact amount, excluding fees. A small discount identifies this order."+
      (q.coin==="USDC"?" Use native USDC on Base only. Do not send ETH or use Ethereum mainnet.":" Use a personal wallet on "+asset.network+"."),info);
    if(q.coin!=="USDC") add("p","Access stays in this browser. Keep your transaction ID for support.",info);
    const clock=add("small","",info);
    const actions=add("div","");
    actions.className="qr-actions";
    const retry=button("Check payment",()=>poll(),actions);
    const cancel=button("Change payment method",()=>{
      if (!confirm("Only change payment method if you haven’t sent funds. This will stop checking this payment.")) return;
      clearTimeout(timer);
      clearInterval(countdown);
      localStorage.removeItem(qrKey);
      waiting=false;
      show();
    },actions);
    const pendingLink=q.pending && asset.id.test(q.pending) ? receipt(q.pending,q.coin) : null;
    const manual=add("details","");
    add("summary","Check a transaction ID",manual);
    const input=add("input","",manual);
    input.placeholder=q.coin==="SOL"?"Transaction signature":"Transaction ID";
    input.setAttribute("aria-label",input.placeholder);
    input.autocomplete="off";
    input.spellcheck=false;
    button("Verify transaction",()=>poll(input.value.trim()),manual);
    function tick() {
      const left=Math.ceil((q.expires-Date.now())/1000);
      if(left<=0 || q.pending) {
        box.hidden=true;
        clearInterval(countdown);
        if (!q.pending) status.textContent="Quote expired. Don’t send funds. If already sent, check your payment below.";
      } else {
        clock.textContent="Send within "+Math.floor(left/60)+":"+String(left%60).padStart(2,"0")+
          (q.coin==="USDC"?"":" · Coinbase spot rate at checkout");
      }
    }
    async function poll(id="") {
      if (checking || !box.isConnected || read(qrKey)?.start!==q.start) return;
      if (id && !asset.id.test(id)) {
        status.textContent="Check the "+q.coin+" transaction ID and try again.";
        return;
      }
      clearTimeout(timer);
      checking=retry.disabled=cancel.disabled=true;
      try {
        const proof=await scan(q,qrBase,verify,id);
        if (!box.isConnected || read(qrKey)?.start!==q.start) return;
        if (proof?.pending) {
          if (!q.pending) {
            q.pending=proof.hash;
            localStorage.setItem(qrKey,JSON.stringify(q));
            if (!pendingLink) receipt(q.pending,q.coin);
            tick();
          }
          status.textContent="Transfer found. Waiting for "+(q.coin==="BTC"?"one Bitcoin confirmation":"12 Base confirmations")+". Don’t pay again.";
        } else if (proof) {
          const days=plans[q.plan].days;
          if (proof.days && proof.days!==days) throw Error("Plan mismatch");
          const pass={user:proof.user,hash:proof.hash,coin:q.coin,until:proof.paid+days*86400000};
          if(!validPass(pass)) throw Error("Invalid pass");
          localStorage.setItem(passKey,JSON.stringify(pass));
          localStorage.removeItem(qrKey);
          clearInterval(countdown);
          active(pass);
          return;
        } else if(id) {
          status.textContent="No confirmed match yet. Check the ID, amount and network. Don’t send a second payment.";
        } else if(q.pending) {
          status.textContent="Waiting for network confirmation. Don’t send a second payment.";
        } else if(Date.now()<q.expires) {
          status.textContent="Waiting for "+q.coin+". This page checks automatically. Only pay once.";
        } else {
          status.textContent="Quote expired. Don’t send funds. If already sent, check your payment below.";
        }
      } catch {
        status.textContent="The network check failed. Keep your receipt and retry. Don’t send another payment.";
      } finally {
        checking=retry.disabled=cancel.disabled=false;
        if(box.isConnected && Date.now()<q.expires+(q.coin==="BTC"?7200000:180000)) {
          timer=setTimeout(()=>poll(),q.coin==="BTC"?30000:15000);
        }
      }
    }
    const countdown=setInterval(tick,1000);
    tick();
    poll();
  }
  function show() {
    controls.replaceChildren();
    const pass=read(passKey);
    if (validPass(pass)) return active(pass);
    const pending=read(pendingKey);
    if (pending && hashPattern.test(pending.hash)) return check(pending.hash,pending.user);
    user=null;
    const q=read(qrKey);
    if (q && Object.hasOwn(assets,q.coin) && Object.hasOwn(plans,q.plan) &&
        [q.start,q.expires,q.height,q.units].every(n=>Number.isSafeInteger(n) && n>0) &&
        q.expires-q.start===1800000) return openQR(q);
    choices();
  }
  window.addEventListener("storage",e=>{ if (e.key===qrKey && !validPass(read(passKey))) location.reload(); });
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
