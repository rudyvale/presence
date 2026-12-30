export const assets = {
  USDC: {address:"0x664fBa038B10Ab0b12Cc9ed3d73966707c585D8e", network:"Base", decimals:6, explorer:"https://basescan.org/tx/", id:/^0x[0-9a-f]{64}$/i},
  BTC: {address:"bc1q4v0ucy7yqg9t682yudnt9asqga4r5kg9z260p3", network:"Bitcoin", decimals:8, explorer:"https://mempool.space/tx/", id:/^[0-9a-f]{64}$/i},
  SOL: {address:"MYVC3Lm69BQ7dptHtPM3kAcYAoVCvPkRUm68DjYQatK", network:"Solana", decimals:9, explorer:"https://solscan.io/tx/", id:/^[1-9A-HJ-NP-Za-km-z]{85,88}$/}
};
export const usdc="0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
export const transferEvent="0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const bank = assets.USDC.address.toLowerCase();
const receiverTopic="0x"+bank.slice(2).padStart(64,"0");
const minute=60000;
async function get(url,options={}) {
  const r=await fetch(url,{cache:"no-store",credentials:"omit",redirect:"manual",referrerPolicy:"no-referrer",
    signal:AbortSignal.timeout(10000),...options});
  if (!r.ok) throw Error("Provider unavailable");
  return r.json();
}
export async function btc(path) {
  try {return await get("https://mempool.space/api/"+path);}
  catch {return get("https://blockstream.info/api/"+path);}
}
export async function sol(method,params=[]) {
  const response=await get("https://solana-rpc.publicnode.com",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})
  });
  if (response.error || response.result===undefined) throw Error("Solana unavailable");
  return response.result;
}
export async function quote(coin,plan,price) {
  const {decimals}=assets[coin];
  let rate=1, height;
  if (coin==="USDC") {
    height=await onBase(async rpc=>{
      if(await rpc("eth_chainId")!=="0x2105") throw Error("Wrong chain");
      return Number(await rpc("eth_blockNumber"));
    });
  } else {
    const {data}=await get("https://api.coinbase.com/v2/prices/"+coin+"-USD/spot");
    if (data.base!==coin || data.currency!=="USD" || !Number.isFinite(+data.amount) || +data.amount<=0) throw Error("Invalid rate");
    rate=Number(data.amount);
    height=coin==="BTC" ? await btc("blocks/tip/height") : await sol("getSlot",[{commitment:"confirmed"}]);
  }
  if (!Number.isSafeInteger(height) || height<1) throw Error("Missing chain tip");
  // Vary the low digits to distinguish concurrent payments. Always round down, by at most $0.10.
  const scale=10**decimals;
  const maxDiscount=Math.floor(0.10*scale/rate);
  const units=Math.floor(price*scale/rate) - 1 - crypto.getRandomValues(new Uint32Array(1))[0] % Math.max(1,maxDiscount);
  if (!Number.isSafeInteger(units) || units<1) throw Error("Invalid amount");
  const start=Date.now();
  const ceiling=Math.floor(price*scale/rate);
  if (!Number.isSafeInteger(ceiling) || maxDiscount<1 || ceiling<=maxDiscount) throw Error("Rate unavailable");
  return {coin,plan,units,height,start,expires:start+30*minute,floor:ceiling-maxDiscount,span:maxDiscount};
}
export function displayAmount(q) {
  const digits=assets[q.coin].decimals;
  const text=String(q.units).padStart(digits+1,"0");
  return (text.slice(0,-digits)+"."+text.slice(-digits)).replace(/\.?0+$/,"");
}
export function accepts(q,seconds) {
  const ms=seconds*1000;
  return Number.isSafeInteger(ms) && ms>=q.start-(q.coin==="BTC" ? 2*minute : 30000) && ms<=Date.now()+(q.coin==="BTC" ? 120*minute : 30000) &&
    ms<=q.expires+(q.coin==="BTC" ? 120*minute : 0);
}
export function bitcoinPayment(q,tx) {
  if (!tx || !assets.BTC.id.test(tx.txid) || !tx.vout?.some(out=>
    out.scriptpubkey_address===assets.BTC.address && out.value===q.units)) return null;
  const payer=tx.vin?.[0]?.prevout?.scriptpubkey_address;
  if (!/^[a-zA-Z0-9]{24,90}$/.test(payer) || tx.vin.some(i=>i.prevout?.scriptpubkey_address===assets.BTC.address)) return null;
  if (!tx.status?.confirmed) return Date.now()<=q.expires ? {pending:true,hash:tx.txid} : null;
  if (!(tx.status.block_height>q.height) || !accepts(q,tx.status.block_time)) return null;
  if (tx.status.block_time*1000>q.expires+10*minute && q.pending!==tx.txid) return null;
  return {hash:tx.txid,user:"BTC:"+payer,paid:Math.min(Date.now(),tx.status.block_time*1000)};
}
export function solanaPayment(q,tx,id) {
  if (!tx || !tx.meta || tx.meta.err!==null || tx.slot<=q.height || !accepts(q,tx.blockTime) ||
      tx.transaction.signatures[0]!==id || !assets.SOL.id.test(id)) return null;
  const {accountKeys,instructions}=tx.transaction.message;
  const index=accountKeys.findIndex(k=>k.pubkey===assets.SOL.address);
  if (index<0 || tx.meta.postBalances[index]-tx.meta.preBalances[index]!==q.units) return null;
  for (const i of instructions) {
    const info=i.parsed?.info;
    if (i.programId==="11111111111111111111111111111111" && i.parsed?.type==="transfer" &&
        info?.lamports===q.units && info.destination===assets.SOL.address && info.source!==info.destination &&
        accountKeys.some(k=>k.signer && k.pubkey===info.source)) {
      return {hash:id,user:"SOL:"+info.source,paid:tx.blockTime*1000};
    }
  }
  return null;
}
async function scanSol(q,id) {
  const recent=id?[{signature:id}]:await sol("getSignaturesForAddress",[assets.SOL.address,{limit:15,commitment:"finalized"}]);
  for(const entry of recent) {
    if(entry.err || entry.slot<=q.height) continue;
    const tx=await sol("getTransaction",[entry.signature,{encoding:"jsonParsed",commitment:"finalized",maxSupportedTransactionVersion:0}]);
    if (!tx) continue;
    const result=solanaPayment(q,tx,entry.signature);
    if(result) return result;
  }
  return null;
}
export async function scanBase(q,id,rpc,verify) {
  const tip=Number(await rpc("eth_blockNumber"));
  const end=Math.min(tip,q.height+1000);
  if(end<=q.height) return null;
  const hex=n=>"0x"+n.toString(16);
  const logs=id ? (await rpc("eth_getTransactionReceipt",[id]))?.logs || [] :
    await rpc("eth_getLogs",[{address:usdc,fromBlock:hex(q.height+1),toBlock:hex(end),topics:[transferEvent,null,receiverTopic]}]);
  for(const log of logs) {
    if (log.removed || log.address.toLowerCase()!==usdc || log.topics[0]!==transferEvent ||
        log.topics[2]!==receiverTopic || BigInt(log.data)!==BigInt(q.units) ||
        Number(log.blockNumber)<=q.height || (id && log.transactionHash!==id)) continue;
    const user="0x"+log.topics[1].slice(-40);
    const result=await verify(rpc,user,log.transactionHash,q.units);
    if (result?.pending) return {pending:true,hash:log.transactionHash};
    if (result && accepts(q,result.paid/1000)) return result;
  }
  return null;
}
export async function checkChain(q,id="") {
  if (id && !assets[q.coin].id.test(id)) throw Error("Invalid transaction ID");
  if (q.coin==="USDC") return onBase(rpc=>scanBase(q,id.toLowerCase(),rpc,verify));
  if (q.coin==="SOL") return scanSol(q,id);
  const txs=id ? [await btc("tx/"+id.toLowerCase())] : await btc("address/"+assets.BTC.address+"/txs");
  for (const tx of txs) {
    if (id && tx.txid!==id.toLowerCase()) continue;
    const proof=bitcoinPayment(q,tx);
    if (proof) return proof;
  }
  return null;
}

export async function onBase(action) {
  for (const host of ["base-rpc.publicnode.com","mainnet.base.org"]) {
    const rpc=async(method,params=[])=>{
      const response=await get("https://"+host,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});
      if(response.error || response.result===undefined) throw Error("RPC unavailable");
      return response.result;
    };
    try { return await action(rpc); } catch { /* Retry using the independent fallback. */ }
  }
  throw Error("Base unavailable");
}
export async function verify(rpc,user,hash,units) {
  if (!assets.USDC.id.test(hash) || user===bank || !/^0x[0-9a-f]{40}$/.test(user)) return null;
  const [chain,receipt,height]=await Promise.all([
    rpc("eth_chainId"),rpc("eth_getTransactionReceipt",[hash]),rpc("eth_blockNumber")
  ]);
  if (chain!=="0x2105" || !Number.isSafeInteger(Number(height))) throw Error("Wrong chain");
  if (!receipt || receipt.status!=="0x1" || receipt.transactionHash!==hash ||
      receipt.to?.toLowerCase()!==usdc || receipt.from?.toLowerCase()!==user) return null;
  if(!receipt.logs.some(l=>!l.removed && l.transactionHash===hash && l.blockNumber===receipt.blockNumber &&
      l.address.toLowerCase()===usdc && l.topics[0]===transferEvent &&
      l.topics[1]==="0x"+user.slice(2).padStart(64,"0") && l.topics[2]===receiverTopic &&
      BigInt(l.data)===BigInt(units))) return null;
  const n=Number(receipt.blockNumber);
  if(!Number.isSafeInteger(n) || n<=0) return null;
  if(Number(height)-n<12) return {pending:true};
  const block=await rpc("eth_getBlockByNumber",[receipt.blockNumber,false]);
  if(!block || !block.hash || block.hash!==receipt.blockHash) return null;
  return {hash,user,paid:Number(block.timestamp)*1000};
}
