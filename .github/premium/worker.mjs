import accounts from "../../assets/data/reader-account.json";
import {DurableObject} from "cloudflare:workers";
import {generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse,verifyRegistrationResponse} from "@simplewebauthn/server";
import {Store, Rejection, requireThat, day} from "./ledger.mjs";

const encode=data=>Buffer.from(data).toString("base64url");
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
async function digest(text) {
  return encode(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)));
}
const ttl=300000;
export class Ledger extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.db=new Store(ctx.storage);
    this.origin=env.ORIGIN;
    this.rpID=new URL(this.origin).hostname;
  }

  async issue(owner) {
    const token=random();
    this.db.sql("INSERT INTO sessions VALUES (?,?,?)",await digest(token),owner,Date.now()+30*day);
    return {token,reader:this.db.account(owner)};
  }
  async challenge(kind) {
    requireThat(kind==="register" || kind==="login",400,"Invalid request.");
    const id=random(),owner=crypto.randomUUID();
    const options=kind==="register" ? await generateRegistrationOptions({
      rpName:"Presence",rpID:this.rpID,userID:new TextEncoder().encode(owner),
      userName:"Presence "+owner.slice(0,8),attestationType:"none",
      authenticatorSelection:{residentKey:"required",userVerification:"required"},
      supportedAlgorithmIDs:[-7,-257]
    }) : await generateAuthenticationOptions({rpID:this.rpID,userVerification:"required"});
    this.db.sql("INSERT INTO challenges VALUES(?,?,?,?,?)",id,options.challenge,kind,owner,Date.now()+ttl);
    return {id,options};
  }
  async finish({id,response}) {
    const {sql,one}=this.db;
    requireThat(typeof id==="string" && typeof response?.id==="string",400,"Invalid response.");
    const c=one("DELETE FROM challenges WHERE id=? AND expires>? RETURNING *",id,Date.now());
    requireThat(c,401,"Sign-in expired. Please try again.");
    const opts={response,expectedChallenge:c.challenge,expectedOrigin:this.origin,
      expectedRPID:this.rpID,requireUserVerification:true};
    try {
      if(c.kind==="register"){
        const {verified,registrationInfo:info}=await verifyRegistrationResponse(opts);
        if(!verified || !info) throw Error();
        const key=info.credential;
        this.ctx.storage.transactionSync(()=>{
          sql("INSERT INTO readers(id) VALUES(?)",c.owner);
          sql("INSERT INTO credentials VALUES(?,?,?,?)",key.id,c.owner,encode(key.publicKey),key.counter);
        });
        return this.issue(c.owner);
      }
      const key=one("SELECT * FROM credentials WHERE id=?",response.id);
      if(!key) throw Error();
      const {verified,authenticationInfo:info}=await verifyAuthenticationResponse({...opts,
        credential:{id:key.id,publicKey:new Uint8Array(Buffer.from(key.publicKey,"base64url")),counter:key.counter}});
      if(!verified || !one("UPDATE credentials SET counter=? WHERE id=? AND counter=? RETURNING id",
        info.newCounter,key.id,key.counter)) throw Error();
      return this.issue(key.owner);
    } catch {throw new Rejection(401,"Passkey verification failed. Please sign in again.");}
  }

  async handle(path,body,token,ip) {
    const db=this.db;
    if(path==="/email-session"){
      db.limit("email/"+ip,20,ttl);
      const {supabase}=accounts;
      requireThat(supabase && typeof body.accessToken==="string" && body.accessToken.length<8192,401,"Sign in again.");
      const r=await fetch(supabase.url+"/auth/v1/user",{
        headers:{apikey:supabase.publishableKey,Authorization:"Bearer "+body.accessToken},
        redirect:"manual",signal:AbortSignal.timeout(7000)
      });
      requireThat(r.ok,401,"Could not verify your email session.");
      const user=await r.json();
      requireThat(user.email_confirmed_at && /^[0-9a-f-]{36}$/.test(user.id) && !user.is_anonymous,401,"Verify your email first.");
      const owner="email-"+user.id;
      db.sql("INSERT OR IGNORE INTO readers(id) VALUES(?)",owner);
      return this.issue(owner);
    }
    if(path==="/challenge" || path==="/finish"){
      db.limit("auth/"+ip,25,ttl);
      if(path==="/challenge") {
        db.cleanup();
        return this.challenge(body.kind);
      }
      return this.finish(body);
    }
    requireThat(/^[a-zA-Z0-9_-]{43}$/.test(token),401,"Please sign in.");
    const session=await digest(token);
    const owner=db.one("SELECT owner FROM sessions WHERE digest=? AND expires>?",session,Date.now())?.owner;
    requireThat(owner,401,"Please sign in.");
    if(path==="/logout"){
      db.sql("DELETE FROM sessions WHERE digest=?",session);
      return {};
    }
    if(path==="/me") return db.account(owner);
    if(path==="/create"){
      const result=await db.create(owner,body);
      if(result.order) await this.ensureAlarm();
      return result;
    }
    requireThat(typeof body.id==="string" && body.id.length===36,400,"Missing order ID.");
    if(path==="/cancel") return db.cancel(owner,body.id);
    if(path==="/check"){
      db.limit("checks/"+owner,12,60000);
      return db.check(owner,body.id,body.hash);
    }
    throw new Rejection(404,"Not found.");
  }
  async fetch(req) {
    try {
      const body=await req.json().catch(()=>null);
      requireThat(body && typeof body==="object" && !Array.isArray(body),400,"Invalid request.");
      const token=(req.headers.get("authorization")||"").replace(/^Bearer /,"");
      const data=await this.handle(new URL(req.url).pathname,body,token,req.headers.get("cf-connecting-ip")||"local");
      return Response.json(data);
    } catch(error) {
      if(error instanceof Rejection) return Response.json({error:error.message},{status:error.status});
      console.error("Service error",error.name);
      return Response.json({error:"Service unavailable. Try again shortly. If you already paid, don’t send another transfer."},{status:503});
    }
  }
  async ensureAlarm() {
    if(await this.ctx.storage.getAlarm()===null) await this.ctx.storage.setAlarm(Date.now()+20000);
  }
  async alarm() {
    this.db.cleanup();
    const due=this.db.sql(`SELECT owner,id FROM invoices WHERE state IN ('open','pending') AND next<=?
      ORDER BY next LIMIT 3`,Date.now());
    for(const q of due) {
      try {await this.db.check(q.owner,q.id);}
      catch(e) {console.warn("Invoice recheck deferred",e.name);}
    }
    if(this.db.one("SELECT 1 FROM invoices WHERE state IN ('open','pending') LIMIT 1")) {
      await this.ctx.storage.setAlarm(Date.now()+(due.length===3?5000:30000));
    }
  }
}

export default {
  async fetch(req,env) {
    const path=new URL(req.url).pathname;
    const origin=req.headers.get("origin");
    if (origin && origin!==env.ORIGIN) return new Response(null,{status:403});
    const headers={"Access-Control-Allow-Origin":env.ORIGIN,"Access-Control-Allow-Methods":"POST, OPTIONS",
      "Access-Control-Allow-Headers":"Authorization, Content-Type","Cache-Control":"no-store","Vary":"Origin",
      "X-Content-Type-Options":"nosniff","Content-Type":"application/json"};
    if(req.method==="OPTIONS") return new Response(null,{status:204,headers});
    if(path==="/health" && req.method==="GET") return Response.json({service:"presence-premium",version:1,origin:env.ORIGIN},{headers});
    if(origin!==env.ORIGIN || req.method!=="POST" || !req.headers.get("content-type")?.startsWith("application/json"))
      return new Response(null,{status:403,headers});
    if(Number(req.headers.get("content-length")||Infinity)>32768) return new Response(null,{status:413,headers});
    const ledger=env.LEDGER.get(env.LEDGER.idFromName("presence-mainnet-v1"));
    const result=await ledger.fetch(req);
    return new Response(result.body,{headers,status:result.status});
  }
};
