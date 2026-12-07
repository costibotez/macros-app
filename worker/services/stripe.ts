import type { RuntimeEnv } from "../types";
// Compra única con Stripe. El pago se hace en un Payment Link; al volver, la app
// trae el id de la sesión de Checkout y acá se confirma contra Stripe antes de
// dejar crear la cuenta. La clave secreta vive solo en el Worker.

import { ApiError } from "../lib/errors";
import { L } from "../../shared/i18n";

/** Lo que usamos de una sesión de Checkout de Stripe. */
export interface CheckoutSession {
  id: string;
  mode?: string | null;
  status?: string | null;
  payment_status?: string | null;
  payment_link?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  customer_details?: { email?: string | null } | null;
}

export const CHECKOUT_ID_PATTERN = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

/** true si la sesión es un pago único completo y cobrado, del link esperado. */
export function isPaidCheckout(session: CheckoutSession, expectedPaymentLink: string | undefined): boolean {
  if (session.mode !== "payment") return false;
  if (session.status !== "complete" || session.payment_status !== "paid") return false;
  // Si hay un link configurado, no vale un pago de otro producto de la misma cuenta.
  if (expectedPaymentLink && session.payment_link !== expectedPaymentLink) return false;
  return true;
}

/** La clave de prueba solo acepta sesiones de prueba, y la real solo reales. */
export function sameStripeMode(secretKey: string, sessionId: string): boolean {
  const keyIsTest = secretKey.startsWith("sk_test_") || secretKey.startsWith("rk_test_");
  return keyIsTest === sessionId.startsWith("cs_test_");
}

/** Trae la sesión de Stripe y devuelve los datos si el pago es válido; si no, null. */
export async function fetchPaidCheckout(
  env: Pick<RuntimeEnv, "STRIPE_SECRET_KEY" | "STRIPE_PAYMENT_LINK_ID">,
  sessionId: string,
): Promise<CheckoutSession | null> {
  const secret = env.STRIPE_SECRET_KEY;
  if (!secret) {
    throw new ApiError(503, "purchase_disabled", L("La compra no está configurada en este servidor.", "Purchases aren't set up on this server.", "Achizițiile nu sunt configurate pe acest server."));
  }
  if (!CHECKOUT_ID_PATTERN.test(sessionId) || !sameStripeMode(secret, sessionId)) return null;

  let res: Response;
  try {
    res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${sessionId}`, {
      headers: { authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiError(504, "purchase_timeout", L("No pudimos confirmar el pago. Probá de nuevo en un momento.", "We couldn't confirm the payment. Try again in a moment.", "Plata nu a putut fi confirmată. Încearcă din nou peste câteva clipe."));
  }
  if (res.status === 404) return null;
  if (res.status === 401 || res.status === 403) {
    throw new ApiError(503, "purchase_misconfigured", L("La compra no está bien configurada (clave de Stripe).", "Purchases are misconfigured (Stripe key).", "Achizițiile sunt configurate incorect (cheia Stripe)."));
  }
  if (!res.ok) {
    throw new ApiError(502, "purchase_failed", L("No pudimos confirmar el pago. Probá de nuevo en un momento.", "We couldn't confirm the payment. Try again in a moment.", "Plata nu a putut fi confirmată. Încearcă din nou peste câteva clipe."));
  }
  const session = (await res.json()) as CheckoutSession;
  return isPaidCheckout(session, env.STRIPE_PAYMENT_LINK_ID || undefined) ? session : null;
}
