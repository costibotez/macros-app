import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import type { AuthConfigResponse, CheckoutStatusResponse, MeResponse } from "../../shared/api";
import { isLang } from "../../shared/i18n";
import { Button, Field, Segmented } from "../components/ui";
import { ApiError, api, errorMessage } from "../lib/api";
import { LANGUAGE_OPTIONS, setLang, tr, useLang } from "../lib/i18n";
import { keys } from "../lib/queries";

// Al volver del pago, Stripe manda a /?checkout=cs_…  Se guarda en el dispositivo
// por si la persona cierra la pestaña antes de crear la cuenta.
const CHECKOUT_KEY = "macros.checkout";

function takeCheckoutId(): string | null {
  let id: string | null = null;
  try {
    const url = new URL(window.location.href);
    id = url.searchParams.get("checkout");
    if (id) {
      localStorage.setItem(CHECKOUT_KEY, id);
      url.searchParams.delete("checkout");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    } else {
      id = localStorage.getItem(CHECKOUT_KEY);
    }
  } catch {
    // Sin almacenamiento local: se usa solo lo que venga en la URL.
  }
  return id;
}

function forgetCheckoutId() {
  try {
    localStorage.removeItem(CHECKOUT_KEY);
  } catch {
    // nada que borrar
  }
}

export function AuthScreen() {
  const qc = useQueryClient();
  const lang = useLang();
  const [checkoutId, setCheckoutId] = useState<string | null>(takeCheckoutId);
  // La presentación manda a /crear o /entrar según el botón.
  const [mode, setMode] = useState<"login" | "signup">(checkoutId || window.location.pathname.startsWith("/crear") ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signupCode, setSignupCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const config = useQuery({
    queryKey: ["auth-config"],
    queryFn: ({ signal }) => api.get<AuthConfigResponse>("/auth/config", signal),
    staleTime: Infinity,
    retry: false,
  });
  const checkout = useQuery({
    queryKey: ["auth-checkout", checkoutId],
    queryFn: ({ signal }) => api.get<CheckoutStatusResponse>(`/auth/checkout/${encodeURIComponent(checkoutId ?? "")}`, signal),
    enabled: checkoutId != null,
    staleTime: Infinity,
    retry: 1,
  });
  const paid = checkout.data?.state === "paid";
  const paidEmail = paid ? checkout.data?.email : null;

  useEffect(() => {
    if (paidEmail) setEmail((current) => current || paidEmail);
  }, [paidEmail]);

  // Una compra ya usada o inválida no sirve para crear cuenta: se descarta.
  const checkoutState = checkout.data?.state;
  useEffect(() => {
    if (checkoutState === "used" || checkoutState === "invalid") {
      forgetCheckoutId();
      if (checkoutState === "used") setMode("login");
    }
  }, [checkoutState]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const me =
        mode === "login"
          ? await api.post<MeResponse>("/auth/login", { email, password })
          : await api.post<MeResponse>("/auth/signup", {
              email,
              password,
              ...(paid && checkoutId ? { checkoutSession: checkoutId } : { signupCode }),
              name: name || null,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            });
      if (mode === "signup") {
        forgetCheckoutId();
        setCheckoutId(null);
      }
      // Se descarta lo que hubiera en caché de otra sesión, pero no la consulta "me":
      // la app la está observando, y al cargarle los datos pasa sola a la pantalla principal.
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== keys.me[0] });
      qc.setQueryData(keys.me, me);
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError && err.fields) setFields(err.fields);
    } finally {
      setBusy(false);
    }
  }

  const buyUrl = config.data?.buyUrl ?? null;

  return (
    <div className="stagger relative mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <select
        aria-label={tr("Idioma", "Language", "Limbă")}
        value={lang}
        onChange={(event) => {
          const next = event.target.value;
          if (isLang(next)) {
            setLang(next);
            setError(null);
            setFields({});
          }
        }}
        className="press glass absolute top-[max(env(safe-area-inset-top),0.75rem)] right-4 min-h-10 rounded-full px-4 text-sm font-semibold text-ink-2"
      >
        {LANGUAGE_OPTIONS.map(({ value, label }) => (
          <option value={value} lang={value} key={value}>{label}</option>
        ))}
      </select>
      <div className="mb-9">
        <img src="/favicon.svg" alt="" className="size-16 rounded-[1.25rem] shadow-float" />
        <h1 className="mt-5 font-display text-5xl font-extrabold tracking-tight">Macros</h1>
        <p className="mt-1.5 text-lg text-ink-2">{tr("Comidas, macros y peso.", "Meals, macros and weight.", "Mese, macronutrienți și greutate.")}</p>
      </div>

      {checkoutId && checkout.isPending && (
        <p role="status" className="mb-4 rounded-2xl bg-raised px-4 py-3 text-sm text-ink-2">
          {tr("Confirmando tu pago…", "Confirming your payment…", "Se confirmă plata…")}
        </p>
      )}
      {paid && (
        <p role="status" className="mb-4 rounded-2xl bg-accent-soft px-4 py-3 text-sm font-semibold text-accent-text">
          {tr("Pago confirmado. Creá tu cuenta para empezar.", "Payment confirmed. Create your account to get started.", "Plata a fost confirmată. Creează-ți un cont pentru a începe.")}
        </p>
      )}
      {checkoutState === "used" && (
        <p role="status" className="mb-4 rounded-2xl bg-raised px-4 py-3 text-sm text-ink-2">
          {tr("Esa compra ya tiene una cuenta. Entrá con tu email y contraseña.", "That purchase already has an account. Log in with your email and password.", "Această achiziție este deja asociată unui cont. Autentifică-te cu adresa de e-mail și parola.")}
        </p>
      )}
      {(checkoutState === "invalid" || checkout.isError) && (
        <p role="alert" className="mb-4 rounded-2xl bg-raised px-4 py-3 text-sm text-critical">
          {checkout.isError
            ? tr("No pudimos confirmar tu pago. Recargá la página para reintentar.", "We couldn't confirm your payment. Reload the page to try again.", "Plata nu a putut fi confirmată. Reîncarcă pagina pentru a încerca din nou.")
            : tr("No encontramos un pago válido. Si ya pagaste, escribinos.", "We couldn't find a valid payment. If you already paid, get in touch.", "Nu am găsit o plată validă. Dacă ai plătit deja, contactează-ne.")}
        </p>
      )}

      <Segmented
        label={tr("Modo", "Mode", "Mod")}
        value={mode}
        onChange={(m) => {
          setMode(m);
          setError(null);
        }}
        options={[
          { value: "login", label: tr("Entrar", "Log in", "Autentificare") },
          { value: "signup", label: tr("Crear cuenta", "Sign up", "Creează cont") },
        ]}
      />

      <form onSubmit={submit} className="mt-6 space-y-4">
        {mode === "signup" && !paid && buyUrl && (
          <div className="space-y-2 rounded-2xl bg-raised p-4">
            <p className="text-sm text-ink-2">
              {tr("Para crear una cuenta hace falta un pago único. Después de pagar volvés acá y elegís tu contraseña.", "Creating an account takes a one-time payment. After paying you come back here and choose your password.", "Crearea unui cont necesită o plată unică. După plată, revii aici și îți alegi parola.")}
            </p>
            <a href={buyUrl} className="press inline-flex min-h-13 w-full items-center justify-center rounded-2xl bg-primary px-5 text-base font-semibold text-on-primary">
              {tr("Comprar acceso", "Buy access", "Cumpără acces")}
            </a>
          </div>
        )}
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fields.email}
        />
        <Field
          label={tr("Contraseña", "Password", "Parolă")}
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          required
          minLength={mode === "signup" ? 8 : undefined}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={mode === "signup" ? tr("Mínimo 8 caracteres.", "At least 8 characters.", "Cel puțin 8 caractere.") : undefined}
          error={fields.password}
        />
        {mode === "signup" && (
          <>
            <Field label={tr("Nombre (opcional)", "Name (optional)", "Nume (opțional)")} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
            {!paid && (
              <Field
                label={buyUrl ? tr("Código de alta (si te dieron uno)", "Signup code (if you were given one)", "Cod de înscriere (dacă ai primit unul)") : tr("Código de alta", "Signup code", "Cod de înscriere")}
                autoComplete="off"
                required
                value={signupCode}
                onChange={(e) => setSignupCode(e.target.value)}
                hint={buyUrl ? undefined : tr("Es el SIGNUP_CODE que configuraste en el servidor.", "The SIGNUP_CODE you set on the server.", "Codul SIGNUP_CODE configurat pe server.")}
                error={fields.signupCode}
              />
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-critical">
            {error}
          </p>
        )}
        <Button type="submit" loading={busy} className="w-full">
          {mode === "login" ? tr("Entrar", "Log in", "Autentificare") : tr("Crear cuenta", "Sign up", "Creează cont")}
        </Button>
      </form>
    </div>
  );
}
