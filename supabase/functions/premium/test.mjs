import test from "node:test";
import assert from "node:assert/strict";
import {handle, verifyTransfer} from "./index.ts";

const address = "0x" + "ac".repeat(20);
const sender = "0x" + "01".repeat(20);
const token = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const hash = "0x" + "be".repeat(32);
const user = {id:"reader",email_confirmed_at:"2026-01-01",email:"sample@example.org",app_metadata:{}};
const config = {SUPABASE_URL:"https://project.example.org", SUPABASE_SERVICE_ROLE_KEY:"test", BASE_USDC_RECEIVER:address};
const api = (body, options=config) => handle(new Request('https://project.example.org/functions/v1/premium',{
  method:"POST",headers:{authorization:"Bearer abc"},body:JSON.stringify(body)
}), key => options[key]);
const mock = (t,route) => t.mock.method(globalThis,"fetch",async (url,options) => Response.json(
  url.endsWith("/auth/v1/user") ? user : await route(url,options)
));

test("require sign-in and hide unconfigured methods",async t=>{
  assert.equal((await handle(new Request("https://example.org",{method:"POST"}),()=>null)).status,401);
  mock(t,()=>assert.fail());
  const state = await (await api({action:"status"},{})).json();
  assert.equal(state.base,false);
  assert.equal((await api({action:"transfer",plan:"fake"})).status,400);
  assert.equal((await api({action:"transfer",plan:"monthly"},{})).status,400);
});

test("USDC amount, target, receipt, account, network and term are bound to the transaction", async t=>{
  mock(t,()=>assert.fail());
  for(const [plan,amount,days] of [["yearly",120,365],["monthly",12,30]]) {
    const {input,usd}=await (await api({action:"transfer",plan,usd:0})).json();
    assert.equal(usd,amount);
    const now=Math.floor(Date.now()/1000);
    const rpc={
      eth_chainId:"0x2105",eth_blockNumber:"0x10",
      eth_getBlockByNumber:{hash:"block",timestamp:now},
      eth_getTransactionByHash:{hash,blockHash:"block",to:token,input,from:sender},
      eth_getTransactionReceipt:{transactionHash:hash,blockNumber:"0x1",status:"0x1",blockHash:"block",
        logs:[{address:token,topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
          "0x"+"0".repeat(24)+sender.slice(2),"0x"+"0".repeat(24)+address.slice(2)],data:"0x"+(usd*1e6).toString(16)}]}
    };
    const check = (uid=user.id,receiver=address) => verifyTransfer(async name=>rpc[name],hash,receiver,uid);
    assert.deepEqual(await check(),{hash,plan,until:(now+86400*days)*1000});
    assert.equal(await check("other reader"),null);
    assert.equal(await check(user.id,sender),null);
    rpc.eth_blockNumber="0x4";
    assert.deepEqual(await check(),{pending:true});
    rpc.eth_blockNumber="0x10";
    rpc.eth_getTransactionReceipt.logs[0].data="0x01";
    assert.equal(await check(),null);
    rpc.eth_getTransactionReceipt.status="0x0";
    assert.equal(await check(),null);
    rpc.eth_chainId="0x1";
    await assert.rejects(check(),/Wrong RPC/);
  }
});

test("repeat submission keeps the original expiry and blocks new payments", async t=>{
  const until=Date.now()+86400000;
  const account={...user,app_metadata:{presence_usdc:{hash,plan:"monthly",until}}};
  t.mock.method(globalThis,"fetch",async url=>{
    assert(url.endsWith("/auth/v1/user"));
    return Response.json(account);
  });
  const result=await api({action:"confirm",hash});
  assert.equal((await result.json()).until,until);
  assert.equal((await api({action:"transfer",plan:"yearly"})).status,409);
  assert.equal((await api({action:"confirm",hash:"0x"+"cd".repeat(32)})).status,409);
});

test("ignore user-editable metadata and reject unconfirmed accounts",async t=>{
  const account={...user,user_metadata:{presence_usdc:{until:Date.now()+10000}}};
  t.mock.method(globalThis,"fetch",async ()=>Response.json(account));
  assert.equal((await (await api({action:"status"})).json()).until,0);
  account.email_confirmed_at=null;
  assert.equal((await api({action:"status"})).status,401);
});
