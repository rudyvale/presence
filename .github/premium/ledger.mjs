import {assets, quote, checkChain, displayAmount} from "./chains.mjs";

export const plans = {monthly:{price:12,days:30}, yearly:{price:120,days:365}};
export const day = 86400000;
export class Rejection extends Error {
  constructor(status,reason) { super(reason); this.status=status; }
}
export function requireThat(ok,status,message) {
  if (!ok) throw new Rejection(status,message);
}

// The only writer is one named Durable Object. No await inside a SQLite transaction.
export class Store {
  constructor(storage,chain={quote,checkChain}) {
    this.storage=storage;
    this.chain=chain;
    this.sql=(...args)=>[...storage.sql.exec(...args)];
    this.one=(...args)=>this.sql(...args)[0];
    this.sql(`CREATE TABLE IF NOT EXISTS readers(id TEXT PRIMARY KEY, until INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS invoices(
        id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES readers(id), coin TEXT NOT NULL,
        plan TEXT NOT NULL, units INTEGER NOT NULL, height INTEGER NOT NULL,
        start INTEGER NOT NULL, expires INTEGER NOT NULL, deadline INTEGER NOT NULL,
        state TEXT NOT NULL DEFAULT 'open', pending TEXT, next INTEGER NOT NULL, checked INTEGER NOT NULL DEFAULT 0);
      CREATE UNIQUE INDEX IF NOT EXISTS active_amount ON invoices(coin,units) WHERE state IN ('open','pending');
      CREATE UNIQUE INDEX IF NOT EXISTS active_owner ON invoices(owner) WHERE state IN ('open','pending');
      CREATE INDEX IF NOT EXISTS due ON invoices(state,next);
      CREATE TABLE IF NOT EXISTS receipts(
        coin TEXT NOT NULL, hash TEXT NOT NULL, invoice TEXT NOT NULL UNIQUE REFERENCES invoices(id),
        paid INTEGER NOT NULL, until INTEGER NOT NULL, PRIMARY KEY(coin,hash));
      CREATE TABLE IF NOT EXISTS challenges(id TEXT PRIMARY KEY,challenge TEXT,kind TEXT,owner TEXT,expires INTEGER);
      CREATE TABLE IF NOT EXISTS credentials(id TEXT PRIMARY KEY,owner TEXT NOT NULL UNIQUE REFERENCES readers(id), publicKey TEXT, counter INTEGER);
      CREATE TABLE IF NOT EXISTS sessions(digest TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES readers(id),expires INTEGER);
      CREATE TABLE IF NOT EXISTS limits(scope TEXT PRIMARY KEY, count INTEGER, expires INTEGER);`);
  }
  limit(scope,count,ttl) {
    const now=Date.now();
    const row=this.one(`INSERT INTO limits VALUES(?,1,?) ON CONFLICT(scope) DO UPDATE SET
      count=CASE WHEN expires<=? THEN 1 ELSE count+1 END,
      expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING count`,scope,now+ttl,now,now);
    requireThat(row.count<=count,429,"Too many requests. Please wait a moment.");
  }
  cleanup(now=Date.now()) {
    for(const table of ["limits","sessions","challenges"]) this.sql("DELETE FROM "+table+" WHERE expires<=?",now);
    this.sql("UPDATE invoices SET state='expired' WHERE state IN ('open','pending') AND deadline<=?",now);
  }
  invoice(owner,id) {
    const q=this.one("SELECT * FROM invoices WHERE owner=? AND id=?",owner,id);
    requireThat(q,404,"Order not found.");
    return q;
  }
  account(owner) {
    const now=Date.now();
    const reader=this.one("SELECT id,until FROM readers WHERE id=?",owner);
    requireThat(reader,401,"Sign in again.");
    const q=this.one("SELECT * FROM invoices WHERE owner=? AND state IN ('open','pending') AND deadline>?",owner,now);
    const order=q ? {id:q.id,coin:q.coin,plan:q.plan,amount:displayAmount(q),address:assets[q.coin].address,
      expires:q.expires,deadline:q.deadline,state:q.state,pending:q.pending} : null;
    const history=this.sql(`SELECT i.id,i.coin,i.plan,r.hash,r.paid,r.until FROM receipts r
      JOIN invoices i ON r.invoice=i.id WHERE i.owner=? ORDER BY r.paid DESC LIMIT 10`,owner);
    return {...reader,active:reader.until>now,order,history};
  }
  async create(owner,{coin,plan}) {
    requireThat(typeof coin==="string" && Object.hasOwn(assets,coin) && typeof plan==="string" && Object.hasOwn(plans,plan),400,"Invalid plan or network.");
    const before=this.account(owner);
    if(before.order) return before;
    requireThat(!before.active,409,"Your subscription is already active.");
    this.limit("orders/"+owner,6,3600000);
    const q=await this.chain.quote(coin,plan,plans[plan].price);
    return this.storage.transactionSync(()=>{
      this.cleanup();
      const state=this.account(owner);
      if(state.order || state.active) return state;
      const id=crypto.randomUUID();
      const deadline=q.expires+(coin==="BTC"? 120:15)*60000;
      // Do not immediately recycle a quote even when the buyer cancels it.
      const taken=this.sql("SELECT units FROM invoices WHERE coin=? AND deadline>?",coin,Date.now()-3600000);
      const used=new Set(taken.map(x=>x.units));
      let units=q.units;
      for(let n=0; used.has(units) && n<q.span; n++) units=q.floor+((units-q.floor+1)%q.span);
      requireThat(!used.has(units),503,"Network busy. Try another currency.");
      this.sql(`INSERT INTO invoices(id,owner,coin,plan,units,height,start,expires,deadline,next)
        VALUES(?,?,?,?,?,?,?,?,?,?)`,id,owner,coin,plan,units,q.height,q.start,q.expires,deadline,q.start+15000);
      return this.account(owner);
    });
  }
  cancel(owner,id) {
    const q=this.invoice(owner,id);
    requireThat(q.state==="open",409,"Cannot cancel a detected or settled transfer.");
    this.sql("UPDATE invoices SET state='cancelled' WHERE id=? AND owner=? AND state='open'",id,owner);
    return this.account(owner);
  }
  async check(owner,id,hash="") {
    const q=this.invoice(owner,id);
    if(q.state==="paid") return this.account(owner);
    requireThat(["open","pending"].includes(q.state) && q.deadline>Date.now(),409,"This order is closed. Contact support if you already paid.");
    requireThat(typeof hash==="string" && (!hash || assets[q.coin].id.test(hash)),400,"Check the transaction ID.");
    if (!hash && q.checked>Date.now()-12000) return this.account(owner);
    this.sql("UPDATE invoices SET checked=?,next=? WHERE id=?",Date.now(),Date.now()+60000,q.id);
    // Only the trusted chain adapter can produce a proof. No client amounts, owners or dates.
    const proof=await this.chain.checkChain(q,hash);
    if(!proof) {
      if(this.invoice(owner,id).state==="paid") return this.account(owner);
      requireThat(!hash,422,"No matching confirmed transfer yet. Do not send another payment.");
      return this.account(owner);
    }
    return this.storage.transactionSync(()=>{
      const latest=this.invoice(owner,id);
      if(latest.state==="paid") return this.account(owner);
      requireThat(["open","pending"].includes(latest.state) && latest.deadline>Date.now(),409,"This order is closed.");
      const key=q.coin==="SOL"?proof.hash:proof.hash.toLowerCase();
      requireThat(assets[q.coin].id.test(key) && !this.one("SELECT 1 FROM receipts WHERE coin=? AND hash=?",q.coin,key),409,"This transfer has already been credited.");
      if(proof.pending) {
        this.sql("UPDATE invoices SET state='pending',pending=? WHERE id=?",key,id);
      } else {
        requireThat(Number.isSafeInteger(proof.paid) && proof.paid>0,422,"Missing confirmation.");
        const until=proof.paid+plans[q.plan].days*day;
        this.sql("INSERT INTO receipts VALUES(?,?,?,?,?)",q.coin,key,q.id,proof.paid,until);
        this.sql("UPDATE invoices SET state='paid',pending=NULL WHERE id=?",id);
        this.sql("UPDATE readers SET until=MAX(until,?) WHERE id=?",until,owner);
      }
      return this.account(owner);
    });
  }
}
