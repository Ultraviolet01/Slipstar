// "Sign in with Google": the browser gets a signed ID token (a JWT) from Google, the server checks it here.
// Checked: Google's RSA signature, issuer, that it was issued for OUR client id, and that it has not expired.
// Only the account's opaque id (`sub`) is used. The email address is never read or stored.
import crypto from "node:crypto";

const CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export function googleVerifier({ clientId, fetchJwks, now = Date.now }) {
  let cache = { keys: null, at: 0 };
  async function keys(force) {
    if (!force && cache.keys && now() - cache.at < 3_600_000) return cache.keys;
    const jwks = fetchJwks ? await fetchJwks() : await (await fetch(CERTS_URL)).json();
    cache = { keys: jwks.keys || [], at: now() };
    return cache.keys;
  }
  const fail = (m) => Object.assign(new Error(m), { status: 401 });

  return async function verify(credential) {
    if (!clientId) throw Object.assign(new Error("Google sign-in is not set up on this site"), { status: 503 });
    const parts = typeof credential === "string" ? credential.split(".") : [];
    if (parts.length !== 3) throw fail("That sign-in was not valid");
    let header, payload;
    try { header = JSON.parse(Buffer.from(parts[0], "base64url")); payload = JSON.parse(Buffer.from(parts[1], "base64url")); }
    catch { throw fail("That sign-in was not valid"); }
    if (header.alg !== "RS256") throw fail("That sign-in was not valid");
    let jwk = (await keys(false)).find((k) => k.kid === header.kid) || (await keys(true)).find((k) => k.kid === header.kid);
    if (!jwk) throw fail("That sign-in was not valid");
    const good = crypto.verify("RSA-SHA256", Buffer.from(parts[0] + "." + parts[1]), crypto.createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(parts[2], "base64url"));
    if (!good) throw fail("That sign-in was not valid");
    if (!ISSUERS.includes(payload.iss) || payload.aud !== clientId) throw fail("That sign-in was not made for this game");
    if (!(payload.exp * 1000 > now())) throw fail("That sign-in has expired, try again");
    if (typeof payload.sub !== "string" || !payload.sub) throw fail("That sign-in was not valid");
    return { sub: payload.sub };
  };
}
