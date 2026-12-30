import test from "node:test";
import assert from "node:assert/strict";
import {assets,bitcoinPayment,solanaPayment,displayAmount,scanBase,verify} from "./premium/chains.mjs";
const receiver="0x664fba038b10ab0b12cc9ed3d73966707c585d8e";
const user="0x"+"01".repeat(20);
const token="0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const hash="0x"+"ab".repeat(32);
const timestamp=Math.floor(Date.now()/1000);
function chain(amount){
  return {
    eth_chainId:"0x2105",
    eth_blockNumber:"0x1c",
    eth_getBlockByNumber:{hash:"block",timestamp:"0x"+timestamp.toString(16)},
    eth_getTransactionReceipt:{
      transactionHash:hash,status:"0x1",from:user,to:token,blockNumber:"0x10",blockHash:"block",
      logs:[{transactionHash:hash,blockNumber:"0x10",address:token,topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
        "0x"+"0".repeat(24)+user.slice(2),"0x"+"0".repeat(24)+receiver.slice(2)],data:"0x"+(amount*1e6).toString(16)}]
    }
  };
}
test("wrong network or payment cannot activate a pass",async()=>{
  for(const mutate of [
    r=>r.status="0x0",r=>r.from=receiver,r=>r.transactionHash="other",r=>r.to=receiver,
    r=>r.logs[0].topics[2]=r.logs[0].topics[1],r=>r.logs[0].address=user,
    r=>r.logs[0].removed=true,r=>r.logs[0].topics[0]="wrong",r=>r.logs[0].data="0x01"
  ]){
    const c=chain(12);
    mutate(c.eth_getTransactionReceipt);
    assert.equal(await verify(async m=>c[m],user,hash,12000000),null);
  }
  const c=chain(12);
  c.eth_chainId="0x1";
  await assert.rejects(verify(async m=>c[m],user,hash,12000000));
});
test("wait for a canonical block and 12 confirmations",async()=>{
  const c=chain(12);
  c.eth_blockNumber="0x1b";
  assert.deepEqual(await verify(async m=>c[m],user,hash,12000000),{pending:true});
  c.eth_blockNumber="0x1c";
  c.eth_getBlockByNumber.hash="other";
  assert.equal(await verify(async m=>c[m],user,hash,12000000),null);
  c.eth_getTransactionReceipt=null;
  assert.equal(await verify(async m=>c[m],user,hash,12000000),null);
});
function order(coin,units) {
  return {coin,units,plan:"monthly",height:15,start:timestamp*1000-1000,expires:timestamp*1000+1800000};
}
test("Base QR requires the quoted units and a later block, without rounding",async()=>{
  const q=order("USDC",11999001);
  const c=chain(12);
  const log=c.eth_getTransactionReceipt.logs[0];
  Object.assign(log,{transactionHash:hash,blockNumber:"0x10"});
  c.eth_getLogs=[log];
  const check=()=>scanBase(q,"",async m=>c[m],verify);
  assert.equal(displayAmount(q),"11.999001");
  assert.equal(await check(),null);
  log.data="0x"+q.units.toString(16);
  assert.deepEqual(await check(),{user,hash,paid:timestamp*1000});
  q.height=16;
  assert.equal(await check(),null);
  q.height=15;
  q.units=11899000;
  assert.equal(await check(),null);
});
test("Bitcoin QR checks output, sender, amount, height, time and confirmation",()=>{
  const q=order("BTC",19050);
  const tx={txid:"1".repeat(64),vin:[{prevout:{scriptpubkey_address:"bc1q"+"a".repeat(38)}}],
    vout:[{value:q.units,scriptpubkey_address:assets.BTC.address}],
    status:{confirmed:true,block_height:16,block_time:timestamp}};
  assert.equal(displayAmount(q),"0.0001905");
  const proof=bitcoinPayment(q,tx);
  assert.equal(proof.paid,timestamp*1000);
  for(const mutate of [t=>t.vout[0].value++,t=>t.vout[0].scriptpubkey_address="elsewhere",
    t=>t.status.block_height=15,t=>t.status.block_time-=86400,t=>t.vin[0].prevout.scriptpubkey_address=assets.BTC.address]){
    const bad=structuredClone(tx);
    mutate(bad);
    assert.equal(bitcoinPayment(q,bad),null);
  }
  tx.status.confirmed=false;
  assert.deepEqual(bitcoinPayment(q,tx),{pending:true,hash:tx.txid});
});
test("Solana QR requires successful signed native transfer and matching balance change",()=>{
  const q=order("SOL",200000001);
  const signature="4".repeat(88), source="B".repeat(44);
  const tx={slot:16,blockTime:timestamp,meta:{err:null,preBalances:[0],postBalances:[q.units]},
    transaction:{signatures:[signature],message:{accountKeys:[{pubkey:assets.SOL.address},{signer:true,pubkey:source}],
      instructions:[{programId:"1".repeat(32),parsed:{type:"transfer",info:{lamports:q.units,source,destination:assets.SOL.address}}}]}}};
  assert.equal(displayAmount(q),"0.200000001");
  const proof=solanaPayment(q,tx,signature);
  assert.equal(proof.paid,timestamp*1000);
  for(const mutate of [t=>t.meta.err={},t=>t.meta.postBalances[0]--,t=>t.slot=15,t=>t.transaction.message.accountKeys[1].signer=false,
    t=>t.transaction.message.instructions[0].programId="wrong",t=>t.transaction.message.instructions[0].parsed.info.lamports--,
    t=>t.transaction.signatures[0]="wrong"]){
    const bad=structuredClone(tx);
    mutate(bad);
    assert.equal(solanaPayment(q,bad,signature),null);
  }
});
