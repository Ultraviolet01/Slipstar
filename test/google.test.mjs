import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { googleVerifier } from "../server/google.mjs";

const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const other = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function jwt(payload, key = privateKey, kid = "k1") {
  const head = b64({ alg: "RS256", kid, typ: "JWT" }), body = b64(payload);
  return head + "." + body + "." + crypto.sign("RSA-SHA256", Buffer.from(head + "." + body), key).toString("base64url");
}
const NOW = 1_800_000_000_000;
const good = { iss: "https://accounts.google.com", aud: "client-123", sub: "1099", exp: NOW / 1000 + 600, email: "someone@gmail.com" };
const verify = googleVerifier({ clientId: "client-123", fetchJwks: async () => ({ keys: [jwk] }), now: () => NOW });

test("a genuine Google token is accepted and only the account id comes out", async () => {
  const r = await verify(jwt(good));
  assert.deepEqual(r, { sub: "1099" });
});
test("wrong audience, expired, wrong issuer and forged signatures are refused", async () => {
  await assert.rejects(verify(jwt({ ...good, aud: "someone-elses-app" })), /not made for this game/);
  await assert.rejects(verify(jwt({ ...good, exp: NOW / 1000 - 5 })), /expired/);
  await assert.rejects(verify(jwt({ ...good, iss: "https://evil.example" })), /not made for this game/);
  await assert.rejects(verify(jwt(good, other.privateKey)), /not valid/);
  await assert.rejects(verify(jwt(good, privateKey, "unknown-kid")), /not valid/);
  await assert.rejects(verify("a.b"), /not valid/);
  await assert.rejects(verify(undefined), /not valid/);
});
test("without a client id configured, sign-in says it is not set up", async () => {
  await assert.rejects(googleVerifier({ clientId: undefined })(jwt(good)), /not set up/);
});
