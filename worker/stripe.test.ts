import { describe, expect, it } from "vitest";
import { signupSchema } from "../shared/api";
import { CHECKOUT_ID_PATTERN, type CheckoutSession, isPaidCheckout, sameStripeMode } from "./services/stripe";

const paid: CheckoutSession = {
  id: "cs_test_a1B2c3D4e5F6g7H8",
  mode: "payment",
  status: "complete",
  payment_status: "paid",
  payment_link: "plink_123",
  amount_total: 879,
  currency: "usd",
  customer_details: { email: "alguien@mail.com" },
};

describe("compra con Stripe", () => {
  it("acepta un pago único completo y cobrado", () => {
    expect(isPaidCheckout(paid, undefined)).toBe(true);
    expect(isPaidCheckout(paid, "plink_123")).toBe(true);
  });

  it("rechaza pagos sin cobrar, abiertos, de suscripción o de otro link", () => {
    expect(isPaidCheckout({ ...paid, payment_status: "unpaid" }, undefined)).toBe(false);
    expect(isPaidCheckout({ ...paid, status: "open" }, undefined)).toBe(false);
    expect(isPaidCheckout({ ...paid, status: "expired" }, undefined)).toBe(false);
    expect(isPaidCheckout({ ...paid, mode: "subscription" }, undefined)).toBe(false);
    expect(isPaidCheckout(paid, "plink_otro")).toBe(false);
    expect(isPaidCheckout({ ...paid, payment_link: null }, "plink_123")).toBe(false);
  });

  it("no mezcla modo de prueba con modo real", () => {
    expect(sameStripeMode("sk_test_abc", "cs_test_abc")).toBe(true);
    expect(sameStripeMode("sk_live_abc", "cs_live_abc")).toBe(true);
    expect(sameStripeMode("sk_live_abc", "cs_test_abc")).toBe(false);
    expect(sameStripeMode("sk_test_abc", "cs_live_abc")).toBe(false);
  });

  it("solo acepta ids con forma de sesión de Checkout", () => {
    expect(CHECKOUT_ID_PATTERN.test(paid.id)).toBe(true);
    expect(CHECKOUT_ID_PATTERN.test("cs_test_../../v1/customers")).toBe(false);
    expect(CHECKOUT_ID_PATTERN.test("pi_123456789012")).toBe(false);
    expect(CHECKOUT_ID_PATTERN.test("")).toBe(false);
  });
});

describe("alta de cuenta", () => {
  const base = { email: "a@b.co", password: "una-clave-larga" };

  it("pide código de alta o una compra", () => {
    expect(signupSchema.safeParse({ ...base, signupCode: "x" }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, checkoutSession: paid.id }).success).toBe(true);
    expect(signupSchema.safeParse(base).success).toBe(false);
  });
});
