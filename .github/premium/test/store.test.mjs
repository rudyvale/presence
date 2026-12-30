import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {Store,day} from "../ledger.mjs";

const hash="0x"+"da".repeat(32);
const offer={coin:"USDC",plan:"monthly"};
function setup(){
  const db=new DatabaseSync(":memory:");
  const storage={
    sql:{exec(text,...args){
      if(text.startsWith("CREATE TABLE")){db.exec(text);return [];}
      return db.prepare(text).all(...args);
    }},
    transactionSync(fn){
      db.exec("BEGIN IMMEDIATE");
      try {const result=fn(); db.exec("COMMIT"); return result;}
      catch(e){db.exec("ROLLBACK");throw e;}
    }
  };
  const time=Date.now();
  const chain={
    async quote(coin,plan,price){
      assert.equal(price,12);
      return {start:time,expires:time+1800000,units:11999999,span:100000,floor:11900000,height:9};
    },
    async checkChain(){return {hash,paid:time};}
  };
  const store=new Store(storage,chain);
  store.sql("INSERT INTO readers(id) VALUES ('alice'),('bob')");
  return {store,chain,time};
}
test("creation ignores client fields and reserves different amounts atomically",async()=>{
  const {store}=setup();
  const [a,b,a2]=await Promise.all(["alice","bob","alice"].map(owner=>
    store.create(owner,{...offer,price:0,owner:"mallory",units:1,height:0,days:999})));
  assert.equal(a.order.id,a2.order.id);
  assert.notEqual(a.order.amount,b.order.amount);
  assert.equal(a.order.amount,"11.999999");
  await assert.rejects(store.create("eve",{...offer,plan:"toString"}),{status:400});
  await assert.rejects(store.check("bob",a.order.id,hash),{status:404});
  assert.throws(()=>store.cancel("bob",a.order.id),{status:404});
});
test("parallel credit on the same invoice is idempotent and replay cannot extend expiry",async()=>{
  const {store,time}=setup();
  const {order}=await store.create("alice",offer);
  const responses=await Promise.all(Array.from({length:8},()=>store.check("alice",order.id,hash)));
  for(const s of responses) assert.equal(s.until,time+30*day);
  assert.equal((await store.check("alice",order.id,hash)).history.length,1);
  assert.equal(store.account("bob").active,false);
});
test("one transaction racing against two orders can credit only one user",async()=>{
  const {store,chain,time}=setup();
  const a=await store.create("alice",offer),b=await store.create("bob",offer);
  // Even if a chain provider reports the same transfer for two orders, storage must reject it.
  chain.checkChain=async q=>({hash:q.owner==="alice"?hash:"0x"+hash.slice(2).toUpperCase(),paid:time});
  const result=await Promise.allSettled([store.check("alice",a.order.id),store.check("bob",b.order.id)]);
  assert.equal(result.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(result.find(x=>x.status==="rejected").reason.status,409);
  assert.equal(store.sql("SELECT * FROM receipts").length,1);
  assert.equal(store.sql("SELECT * FROM readers WHERE until>0").length,1);
});
test("late RPC cannot grant after cancellation; a pending payment is not membership",async()=>{
  const {store,chain}=setup();
  const a=await store.create("alice",offer);
  const response=store.check("alice",a.order.id);
  store.cancel("alice",a.order.id);
  await assert.rejects(response,{status:409});
  const b=await store.create("bob",offer);
  chain.checkChain=async()=>({pending:true,hash});
  const state=await store.check("bob",b.order.id);
  assert.equal(state.active,false);
  assert.equal(state.order.state,"pending");
  assert.throws(()=>store.cancel("bob",b.order.id),{status:409});
});
test("failed account update rolls back payment and permits a retry",async()=>{
  const {store}=setup();
  const a=await store.create("alice",offer);
  store.sql("CREATE TRIGGER fail BEFORE UPDATE ON readers BEGIN SELECT RAISE(ABORT,'write failure'); END");
  await assert.rejects(store.check("alice",a.order.id,hash),/write failure/);
  assert.equal(store.account("alice").history.length,0);
  assert.equal(store.account("alice").order.state,"open");
  store.sql("DROP TRIGGER fail");
  assert.ok((await store.check("alice",a.order.id,hash)).active);
});
