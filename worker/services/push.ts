import type { RuntimeEnv } from "../types";
// Web Push sin dependencias: se manda un push vacío firmado con VAPID (ES256) y
// el service worker muestra el texto del recordatorio. Al no llevar contenido no
// hace falta cifrar el payload.

import { base64UrlDecode, base64UrlEncode } from "../lib/crypto";

const encoder = new TextEncoder();

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function vapidConfig(env: Pick<RuntimeEnv, "VAPID_PUBLIC_KEY" | "VAPID_PRIVATE_KEY" | "VAPID_SUBJECT">): VapidConfig | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  return {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject: env.VAPID_SUBJECT || "mailto:admin@example.com",
  };
}

async function importSigningKey(config: VapidConfig): Promise<CryptoKey> {
  const publicRaw = base64UrlDecode(config.publicKey); // 0x04 | X (32) | Y (32)
  if (publicRaw.length !== 65 || publicRaw[0] !== 4) throw new Error("VAPID_PUBLIC_KEY inválida");
  const jwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    x: base64UrlEncode(publicRaw.slice(1, 33)),
    y: base64UrlEncode(publicRaw.slice(33, 65)),
    d: config.privateKey,
    ext: true,
  };
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}

/** JWT VAPID (RFC 8292) para el origen del servicio de push. */
export async function createVapidJwt(config: VapidConfig, audience: string, now = Date.now()): Promise<string> {
  const header = base64UrlEncode(encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = base64UrlEncode(
    encoder.encode(JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: config.subject })),
  );
  const key = await importSigningKey(config);
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    encoder.encode(`${header}.${claims}`),
  );
  return `${header}.${claims}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export interface PushResult {
  ok: boolean;
  /** La suscripción ya no existe (hay que borrarla). */
  gone: boolean;
  status: number;
}

export async function sendEmptyPush(config: VapidConfig, endpoint: string): Promise<PushResult> {
  const jwt = await createVapidJwt(config, new URL(endpoint).origin);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `vapid t=${jwt}, k=${config.publicKey}`,
        TTL: String(6 * 3600),
        Urgency: "normal",
        "Content-Length": "0",
      },
      signal: AbortSignal.timeout(10_000),
    });
    return { ok: response.ok, gone: response.status === 404 || response.status === 410, status: response.status };
  } catch {
    return { ok: false, gone: false, status: 0 };
  }
}
