(() => {
  const account = document.querySelector("[data-reader-account]");
  if (!account) return;

  const { authUrl, authKey, authProviders = "" } = account.dataset;
  const find = (name) => account.querySelector("[data-account-" + name + "]");
  if (!authUrl || !authKey || !window.PresenceReaderAuth || !window.crypto?.subtle) {
    find("unavailable").hidden = false;
    return;
  }
  const emailForm = find("email");
  const signIn = find("signin");
  const pending = find("pending");
  const sessionPanel = find("session");
  const unavailable = find("unavailable");
  const status = find("status");
  const address = find("address");
  const providers = new Set(authProviders.split(" ").filter(Boolean));
  const oauthButtons = account.querySelectorAll("[data-account-provider]");
  const controls = account.querySelectorAll("input,button");
  const callback = window.location.origin + "/account/";
  const url = new URL(window.location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const code = url.searchParams.get("code");
  const callbackFailed = url.searchParams.has("error") || fragment.has("error")
    || fragment.has("access_token") || fragment.has("refresh_token");
  if (code || callbackFailed) window.history.replaceState(window.history.state, "", callback);

  const auth = new window.PresenceReaderAuth.AuthClient({
    url: authUrl + "/auth/v1",
    headers: { apikey: authKey, Authorization: "Bearer " + authKey },
    storageKey: "presence-reader-" + new URL(authUrl).host,
    flowType: "pkce",
    detectSessionInUrl: false,
    autoRefreshToken: true,
    persistSession: true
  });

  let verifiedUserId = null;
  let revision = 0;

  function show(panel, message = "") {
    for (const section of [unavailable, signIn, pending, sessionPanel]) {
      section.hidden = section !== panel;
    }
    status.textContent = message;
  }

  function busy(value) {
    for (const control of controls) {
      const provider = control.dataset.accountProvider;
      control.disabled = value || (Boolean(provider) && !providers.has(provider));
    }
  }

  async function checkSession() {
    const current = ++revision;
    const { data: { session }, error } = await auth.getSession();
    if (error) throw error;
    if (current !== revision) return;
    if (!session) {
      verifiedUserId = null;
      address.textContent = "";
      show(signIn);
      return;
    }
    const result = await auth.getUser();
    if (result.error) throw result.error;
    if (current !== revision) return;
    verifiedUserId = result.data.user.id;
    address.textContent = result.data.user.email || "";
    show(sessionPanel);
  }

  function sessionError() {
    verifiedUserId = null;
    address.textContent = "";
    show(signIn, "We couldn’t verify your session. Check your connection and try again.");
  }

  for (const button of oauthButtons) {
    const provider = button.dataset.accountProvider;
    button.hidden = !providers.has(provider);
    button.addEventListener("click", async () => {
      if (!providers.has(provider)) return;
      busy(true);
      status.textContent = "";
      try {
        const { data, error } = await auth.signInWithOAuth({
          provider,
          options: { redirectTo: callback, skipBrowserRedirect: true }
        });
        if (error) throw error;
        window.location.assign(data.url);
      } catch {
        busy(false);
        show(signIn, "Couldn’t open sign-in. Please try again or use email.");
      }
    });
  }

  emailForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!emailForm.reportValidity()) return;
    const email = emailForm.elements.email.value.trim();
    busy(true);
    status.textContent = "";
    try {
      const { error } = await auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true, emailRedirectTo: callback }
      });
      if (error) throw error;
      show(pending);
    } catch (error) {
      const reason = error.status === 429
        ? "Too many requests. Wait a minute before trying again."
        : "Couldn’t send the email. Check the address and try again.";
      show(signIn, reason);
    } finally {
      busy(false);
    }
  });

  find("back").addEventListener("click", () => {
    show(signIn);
    emailForm.elements.email.focus();
  });

  find("premium").addEventListener("click", async () => {
    busy(true);
    try {
      const {data:{session}}=await auth.getSession();
      if (!session || session.user.id!==verifiedUserId) throw Error();
      const billing=await import("/assets/js/premium.js?v=4");
      await billing.useEmailAccount(session.access_token);
      window.location.assign("/premium/#payment");
    } catch {
      status.textContent="Couldn’t verify Premium for this email account. Try again later.";
      busy(false);
    }
  });

  find("signout").addEventListener("click", async () => {
    busy(true);
    try {
      const { error } = await auth.signOut({ scope: "local" });
      if (error) throw error;
      ++revision;
      verifiedUserId = null;
      address.textContent = "";
      emailForm.reset();
      show(signIn, "You’re signed out.");
    } catch {
      status.textContent = "Couldn’t sign out. Check your connection and try again.";
    } finally {
      busy(false);
    }
  });

  async function start() {
    busy(true);
    show(null, "Checking your account…");
    try {
      if (code && !callbackFailed) {
        const { error } = await auth.exchangeCodeForSession(code);
        if (error) throw error;
      }
      await checkSession();
      if (callbackFailed) status.textContent = "Sign-in didn’t finish. You can try again.";
    } catch {
      if (code) {
        show(signIn, "This link couldn’t be verified. Request a new link and open it in this browser.");
      } else {
        sessionError();
      }
    } finally {
      busy(false);
    }

    auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        ++revision;
        verifiedUserId = null;
        address.textContent = "";
        show(signIn);
      } else if (event === "SIGNED_IN" && verifiedUserId !== session?.user?.id) {
        window.setTimeout(() => checkSession().catch(sessionError), 0);
      }
    });
  }

  start().catch(sessionError);
})();
