// The site persists a revocable sign-in token only. The Worker owns orders and membership.
const key="presence-reader-session-v2";
const coins={
  USDC:["Base","0x664fBa038B10Ab0b12Cc9ed3d73966707c585D8e","https://basescan.org/tx/"],
  BTC:["Bitcoin","bc1q4v0ucy7yqg9t682yudnt9asqga4r5kg9z260p3","https://mempool.space/tx/"],
  SOL:["Solana","MYVC3Lm69BQ7dptHtPM3kAcYAoVCvPkRUm68DjYQatK","https://solscan.io/tx/"]
};
const plans={monthly:[12,30],yearly:[120,365]};
const unavailable="New payments are temporarily paused. If you already paid, keep your transaction ID and contact support. Do not send funds again.";
let endpoint;
async function origin(){
  if(endpoint) return endpoint;
  const r=await fetch("/assets/data/premium-api.json",{cache:"no-store",redirect:"error"});
  const url=(await r.json()).origin;
  if(!r.ok || !/^https:\/\/presence-premium\.[a-z0-9-]+\.workers\.dev$/.test(url)) throw Error(unavailable);
  return endpoint=url;
}

async function request(path,body={}) {
  const token=localStorage.getItem(key);
  const headers={"Content-Type":"application/json"};
  if(token) headers.Authorization="Bearer "+token;
  const r=await fetch(await origin()+path,{method:"POST",headers,body:JSON.stringify(body),credentials:"omit",
    cache:"no-store",redirect:"error",signal:AbortSignal.timeout(30000)});
  if(r.status===401 && path!=="/finish" && token===localStorage.getItem(key)) localStorage.removeItem(key);
  const result=await r.json();
  if(!r.ok) throw Error(result.error||"Couldn’t check your account. Please retry.");
  return result;
}
export async function useEmailAccount(accessToken){
  const login=await request("/email-session",{accessToken});
  localStorage.setItem(key,login.token);
}
export async function currentReader(){
  if(!localStorage.getItem(key)) return null;
  try { return await request("/me"); }
  catch(e) { if(localStorage.getItem(key)) throw e; return null; }
}

const decode=s=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0));
function encode(buffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}
async function authenticate(kind){
  if(!window.PublicKeyCredential) throw Error("Use a browser that supports passkeys.");
  const {id,options}=await request("/challenge",{kind});
  options.challenge=decode(options.challenge);
  if(options.user) options.user.id=decode(options.user.id);
  const op=kind==="register"?"create":"get";
  const credential=await navigator.credentials[op]({publicKey:options});
  const response={id:credential.id,rawId:encode(credential.rawId),type:credential.type,
    clientExtensionResults:credential.getClientExtensionResults(),response:{}};
  for(const name of ["clientDataJSON","attestationObject","authenticatorData","signature","userHandle"]){
    if(credential.response[name]) response.response[name]=encode(credential.response[name]);
  }
  const login=await request("/finish",{id,response});
  localStorage.setItem(key,login.token);
  return login.reader;
}

export async function start(){
  const controls=document.querySelector("[data-payment-controls]");
  const status=document.querySelector("[data-payment-status]");
  const title=document.querySelector("#payment-title");
  const picker=document.querySelector(".plans");
  const next=document.querySelector("[data-plan-action]");
  const note=document.querySelector("[data-plan-note]");
  const detail=document.querySelector("[data-plan-detail]");
  const restore=document.querySelector("[data-plan-restore]");
  const selected=()=>picker.querySelector(":checked").value;
  let timer,clock,busy=false,reader;
  function text(tag,label,parent=controls){
    const elem=document.createElement(tag);
    elem.textContent=label;
    parent.append(elem);
    return elem;
  }
  function button(label,fn,parent=controls){
    const b=text("button",label,parent);
    b.type="button";
    b.className="reader-secondary";
    b.onclick=()=>run(fn);
    return b;
  }
  function reset(){
    controls.replaceChildren();
    clearTimeout(timer);
    clearInterval(clock);
  }
  async function run(fn){
    if(busy) return;
    busy=true;
    controls.setAttribute("aria-busy","true");
    if(picker) picker.disabled=true;
    try{await fn();}
    catch(error){
      if(reader && !localStorage.getItem(key)) return show(null);
      status.textContent=error.name==="NotAllowedError"?"Passkey request cancelled or unavailable.":
        error.name==="Error"?error.message:"Couldn’t reach the service. Retry without sending another payment.";
      if(!controls.childElementCount) button("Try again",load);
    }finally{
      controls.removeAttribute("aria-busy");
      if(picker) picker.disabled=!endpoint || !!reader?.order;
      busy=false;
    }
  }
  function description(){
    const [price,days]=plans[selected()];
    detail.textContent="$"+price+" for "+days+" days. No automatic renewal.";
  }
  function auth(){
    if(title) title.textContent="Your Presence account";
    status.textContent="Use a passkey to sign in on this device or another device where it’s synced.";
    button("Sign in with passkey",async()=>show(await authenticate("login")));
    button("Create account",async()=>show(await authenticate("register")));
    if(picker) text("a","Use an existing email account →").href="/account/#email";
  }
  function history(){
    if(!reader.history.length) return;
    const block=text("details","");
    text("summary","Payment history",block);
    for(const entry of reader.history){
      const a=text("a",new Date(entry.paid).toLocaleDateString()+" · "+entry.coin+" · "+plans[entry.plan][1]+" days ↗",block);
      a.href=coins[entry.coin][2]+encodeURIComponent(entry.hash);
      a.rel="noreferrer";
      a.target="_blank";
      text("br","",block);
    }
  }
  function show(state){
    reset();
    reader=state;
    if(picker){
      picker.hidden=false;
      picker.disabled=!!state?.order;
      document.querySelector("#membership").textContent="Choose a plan";
      note.textContent="Pay by QR code. Access follows your Presence account.";
      next.href="#payment";
      next.textContent="Continue →";
      restore.hidden=!!state;
      description();
    }
    const email=document.querySelector("[data-email-account]");
    if(email) email.hidden=!!state;
    if(!state) return auth();
    const expiry="Premium until "+new Date(state.until).toLocaleDateString();
    if(!picker) {
      status.textContent="Presence "+state.id.replace("email-","").slice(0,8)+" · "+(state.active?expiry:state.order?"Payment pending":"Free account");
    } else if(state.active){
      title.textContent="Premium active";
      status.textContent=expiry+". Your access follows this account.";
      picker.hidden=true;
      detail.textContent=expiry;
      note.textContent="No automatic renewal.";
      document.querySelector("#membership").textContent="Your subscription";
      next.href="/saved/#my-feed";
      next.textContent="Open my feed →";
      text("a","Open my feed →").href=next.href;
    } else if(state.order) {
      renderOrder(state.order);
    } else {
      title.textContent="Choose a currency";
      status.textContent="Signed in as Presence "+state.id.replace("email-","").slice(0,8)+". Choose a network to reserve a 30-minute quote.";
      const choices=text("div","");
      choices.className="qr-choices";
      for(const coin of Object.keys(coins)){
        const b=button(coin,async()=>{
          status.textContent="Reserving your payment amount…";
          show(await request("/create",{coin,plan:selected()}));
        },choices);
        text("small",coins[coin][0]+" · QR code",b);
      }
    }
    history();
    button("Sign out",async()=>{
      try {
        await request("/logout");
        if (state.id.startsWith("email-")) document.querySelector("[data-account-signout]")?.click();
      }
      finally {localStorage.removeItem(key);show(null);}
    });
  }
  function renderOrder(q){
    const [network,address]=coins[q.coin];
    if(q.address!==address) throw Error("Receiver mismatch. Do not transfer funds. Contact support.");
    picker.querySelector('[value="'+q.plan+'"]').checked=true;
    description();
    next.textContent="View order →";
    note.textContent="Order "+q.id.slice(0,8)+" · Presence "+reader.id.replace("email-","").slice(0,8);
    title.textContent="Pay with "+q.coin+" on "+network;
    const box=text("div","");
    box.className="qr-invoice";
    const picture=text("img","",box);
    picture.alt=network+" recipient address";
    picture.src="/assets/img/pay/"+q.coin.toLowerCase()+".svg";
    picture.width=picture.height=270;
    const info=text("div","",box);
    text("small",plans[q.plan][1]+" days · "+network+" network",info);
    function copy(value,label,css){
      const line=text("div","",info);
      line.className="qr-value "+css;
      const field=text("span",value,line);
      if(css==="qr-total") text("span",q.coin,line);
      const b=button(label,async()=>{
        try{await navigator.clipboard.writeText(value);b.textContent="Copied";}
        catch{window.getSelection().selectAllChildren(field);b.textContent="Copy manually";}
        setTimeout(()=>b.textContent=label,1800);
      },line);
    }
    copy(q.amount,"Copy amount","qr-total");
    copy(address,"Copy address","qr-address");
    text("p","The QR code contains the address only. Send the exact amount, excluding fees. A small discount identifies this order."+
      (q.coin==="USDC"?" Use native USDC on Base only. Do not send ETH.":""),info);
    const time=text("small","",info);
    const pending=q.state==="pending";
    status.textContent=pending?"Transfer detected. Waiting for confirmation. Don’t pay again.":
      "Your payment is checked automatically, even if you leave this page.";
    const tick=()=>{
      const left=Math.ceil((q.expires-Date.now())/1000);
      if(left<=0 || pending){
        box.hidden=true;
        if(!pending) status.textContent="Quote expired. Do not send funds. If you already paid, check the transfer below.";
        clearInterval(clock);
      }else time.textContent="Send within "+Math.floor(left/60)+":"+String(left%60).padStart(2,"0");
    };
    clock=setInterval(tick,1000);
    tick();
    const check=async(hash="")=>{
      const state=await request("/check",{id:q.id,hash});
      if(!state.order || state.order.state!==q.state || state.active) show(state);
      else if(!pending && q.expires>Date.now()) status.textContent="Waiting for your transfer. Only pay once.";
    };
    button("Check payment",()=>check());
    if(!pending) button("Cancel order",async()=>{
      if(confirm("Only cancel if you have not sent funds. Payment matching will stop.")) show(await request("/cancel",{id:q.id}));
    });
    const details=text("details","");
    text("summary","Check a transaction ID",details);
    const input=text("input","",details);
    input.placeholder="Transaction ID";
    input.setAttribute("aria-label","Transaction ID");
    input.maxLength=100;
    button("Check transaction",()=>check(input.value.trim()),details);
    const refresh=async()=>{
      if(!busy && !document.hidden) await run(async()=>{
        const state=await request("/me");
        if(!state.order || state.order.state!==q.state || state.order.id!==q.id || state.active) show(state);
      });
      if(box.isConnected) timer=setTimeout(refresh,15000);
    };
    timer=setTimeout(refresh,15000);
  }
  async function load(){
    reset();
    try {await origin();}
    catch{
      if(title) title.textContent="Checkout unavailable";
      status.textContent=unavailable;
      if(next){
        next.textContent="Get payment help →";
        next.href="/contact/?reason=premium#contact-form";
        restore.hidden=true;
        note.textContent="New subscriptions are temporarily paused.";
        picker.disabled=true;
        detail.textContent="No payment is required.";
      }
      return;
    }
    show(await currentReader());
  }
  if(location.hash==="#email" && !picker) document.querySelector("[data-email-account]").open=true;
  if(picker) picker.onchange=description;
  await run(load);
}
