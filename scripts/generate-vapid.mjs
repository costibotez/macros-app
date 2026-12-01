// Genera un par de claves VAPID (P-256) para Web Push.
// Uso: npm run vapid
//   VAPID_PUBLIC_KEY  -> va en wrangler.jsonc (vars), es pública.
//   VAPID_PRIVATE_KEY -> es secreta: `npx wrangler secret put VAPID_PRIVATE_KEY`.

const { subtle } = globalThis.crypto;

const pair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const publicRaw = new Uint8Array(await subtle.exportKey("raw", pair.publicKey));
const privateJwk = await subtle.exportKey("jwk", pair.privateKey);

console.log(`VAPID_PUBLIC_KEY=${Buffer.from(publicRaw).toString("base64url")}`);
console.log(`VAPID_PRIVATE_KEY=${privateJwk.d}`);
