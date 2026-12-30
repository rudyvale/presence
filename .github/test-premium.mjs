import test from "node:test";
import assert from "node:assert/strict";
import {payment,verify,validPass} from "../assets/js/premium.js";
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
      logs:[{address:token,topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
        "0x"+"0".repeat(24)+user.slice(2),"0x"+"0".repeat(24)+receiver.slice(2)],data:"0x"+(amount*1e6).toString(16)}]
    }
  };
}
for(const [plan,usd,days] of [["monthly",12,30],["yearly",120,365]]){
  test(plan+" builds a single direct transfer and verifies its original expiry",async()=>{
    const tx=payment(user,plan);
    assert.deepEqual(tx,{chainId:"0x2105",from:user,to:token,data:"0xa9059cbb"+"0".repeat(24)+receiver.slice(2)+(usd*1e6).toString(16).padStart(64,"0")});
    const rpc=chain(usd);
    for(let i=0;i<2;i++)assert.deepEqual(await verify(async m=>rpc[m],user,hash),{user,hash,until:(timestamp+days*86400)*1000});
  });
}
test("wrong network or payment cannot activate a pass",async()=>{
  for(const mutate of [
    r=>r.status="0x0",r=>r.from=receiver,r=>r.transactionHash="other",r=>r.to=receiver,
    r=>r.logs[0].topics[2]=r.logs[0].topics[1],r=>r.logs[0].address=user,
    r=>r.logs[0].removed=true,r=>r.logs[0].topics[0]="wrong",r=>r.logs[0].data="0x01"
  ]){
    const c=chain(12);
    mutate(c.eth_getTransactionReceipt);
    assert.equal(await verify(async m=>c[m],user,hash),null);
  }
  const c=chain(12);
  c.eth_chainId="0x1";
  await assert.rejects(verify(async m=>c[m],user,hash));
  assert.throws(()=>payment(receiver,"monthly"));
  assert.throws(()=>payment(user,"unknown"));
});
test("wait for a canonical block and 12 confirmations",async()=>{
  const c=chain(12);
  c.eth_blockNumber="0x1b";
  assert.deepEqual(await verify(async m=>c[m],user,hash),{pending:true});
  c.eth_blockNumber="0x1c";
  c.eth_getBlockByNumber.hash="other";
  assert.deepEqual(await verify(async m=>c[m],user,hash),{pending:true});
  c.eth_getTransactionReceipt=null;
  assert.deepEqual(await verify(async m=>c[m],user,hash),{pending:true});
});
test("ignore malformed, expired or unbounded local passes",()=>{
  const pass={user,hash,until:Date.now()+86400000};
  assert.ok(validPass(pass));
  for (const bad of [null,{}, {...pass,hash:""}, {...pass,user:"0x00"},
    {...pass,until:Date.now()-1}, {...pass,until:Date.now()+366*86400000}]) {
    assert.equal(validPass(bad),false);
  }
});
