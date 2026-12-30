// Deploy as "premium". Authenticate against Supabase Auth even when gateway JWT checks are off.
const SITE = "https://presence.news";
const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const plans = { monthly: { usd: 12, days: 30 }, yearly: { usd: 120, days: 365 } };
const headers = {
  "Access-Control-Allow-Origin": SITE, "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS", "Cache-Control": "no-store"
};
const reply = (value, status = 200) => Response.json(value, { status, headers });

async function json(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(9000), redirect: "error" });
  if (!res.ok) throw new Error("Upstream unavailable");
  return res.json();
}

async function transactionInput(userId, recipient, usd) {
  // A non-identifying, account-specific reference after the ABI arguments prevents
  // a public transaction hash from being claimed by another reader.
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SITE + "/premium/" + userId));
  const tag = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  return "0xa9059cbb" + recipient.slice(2).padStart(64, "0") + (usd * 1e6).toString(16).padStart(64, "0") + tag;
}

export async function verifyTransfer(rpc, hash, recipient, userId) {
  const [chain, tx, receipt, height] = await Promise.all([
    rpc("eth_chainId", []), rpc("eth_getTransactionByHash", [hash]),
    rpc("eth_getTransactionReceipt", [hash]), rpc("eth_blockNumber", [])
  ]);
  if (chain !== "0x2105") throw new Error("Wrong RPC");
  if (!tx || !receipt) return { pending: true };
  const n = Number(receipt.blockNumber);
  if (!Number.isSafeInteger(n) || !n || !Number.isSafeInteger(Number(height))) throw new Error("Bad block");
  if (receipt.status !== "0x1" || tx.to?.toLowerCase() !== USDC || tx.hash !== hash ||
      receipt.transactionHash !== hash || tx.blockHash !== receipt.blockHash ||
      !/^0x[0-9a-f]{40}$/i.test(tx.from) || tx.from.toLowerCase() === recipient) return null;
  const block = await rpc("eth_getBlockByNumber", [receipt.blockNumber, false]);
  if (!block || block.hash !== receipt.blockHash || Number(height) - n < 12) return { pending: true };
  for (const [plan, {usd, days}] of Object.entries(plans)) {
    if (tx.input !== await transactionInput(userId, recipient, usd)) continue;
    const paid = receipt.logs.some(log => !log.removed && log.address.toLowerCase() === USDC &&
      log.topics[0] === TRANSFER && log.topics[1] === "0x" + tx.from.toLowerCase().slice(2).padStart(64,"0") &&
      log.topics[2] === "0x" + recipient.slice(2).padStart(64,"0") && BigInt(log.data) === BigInt(usd * 1e6));
    if (paid && Number(block.timestamp) > 0 && Number(block.timestamp) * 1000 <= Date.now() + 30000) {
      return { plan, until: (Number(block.timestamp) + days * 86400) * 1000, hash };
    }
  }
  return null;
}

export async function handle(request, env) {
  if (request.method === "OPTIONS") return new Response(null, {headers});
  if (request.method !== "POST") return reply({}, 405);
  const authorization = request.headers.get("authorization") || "";
  if (!/^Bearer \S+$/i.test(authorization)) return reply({}, 401);
  const url = env("SUPABASE_URL") + "/auth/v1";
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const user = await json(url + "/user", {headers: {apikey: key, authorization}}).catch(() => null);
  if (!user?.id || !user.email_confirmed_at || user.is_anonymous) return reply({}, 401);
  const { action, plan, hash } = await request.json();
  if (!["status","transfer","confirm"].includes(action)) return reply({}, 400);
  const change = app_metadata => json(url + "/admin/users/" + user.id, {
    method: "PUT", headers: {apikey:key, authorization:"Bearer " + key, "Content-Type":"application/json"},
    body: JSON.stringify({ app_metadata })
  });
  const receiver = (env("BASE_USDC_RECEIVER") || "").toLowerCase();
  const base = /^0x[0-9a-f]{40}$/.test(receiver) && !/^0x0{36}/.test(receiver) && receiver !== USDC;
  const pass = user.app_metadata?.presence_usdc;
  const active = Number.isSafeInteger(pass?.until) && pass.until > Date.now();
  if (action === "status") {
    return reply({ base, until:active ? pass.until : 0, plan:active ? pass.plan : "" });
  }
  if (active) {
    if (action === "confirm" && hash === pass.hash) return reply({method:"usdc",plan:pass.plan,until:pass.until});
    return reply({error:"existing"},409);
  }
  if (action === "confirm" && base && /^0x[a-f0-9]{64}$/.test(hash)) {
    const rpc = async (method, params) => {
      const result = await json(env("BASE_RPC_URL") || "https://mainnet.base.org", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({jsonrpc:"2.0",method,params,id:1})
      });
      if (result.error) throw new Error("Base unavailable");
      return result.result;
    };
    const proof = await verifyTransfer(rpc, hash, receiver, user.id);
    if (!proof || proof.until <= Date.now()) return reply({error:"invalid"},422);
    if (proof.pending) return reply(proof,202);
    await change({presence_usdc:proof});
    return reply({method:"usdc", plan:proof.plan, until:proof.until});
  }
  if (!Object.hasOwn(plans,plan)) return reply({},400);
  const { usd } = plans[plan];
  if (action === "transfer" && base) {
    return reply({receiver, token:USDC, usd, input:await transactionInput(user.id, receiver, usd)});
  }
  return reply({},400);
}

if (typeof Deno !== "undefined") {
  Deno.serve(request => handle(request, name => Deno.env.get(name)).catch(() => reply({error:"unavailable"},503)));
}
