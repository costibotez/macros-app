import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import type { MeResponse } from "../../shared/api";
import { Button, Field, Segmented } from "../components/ui";
import { ApiError, api, errorMessage } from "../lib/api";
import { setLang, tr, useLang } from "../lib/i18n";
import { keys } from "../lib/queries";

export function AuthScreen() {
  const qc = useQueryClient();
  const lang = useLang();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signupCode, setSignupCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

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
              signupCode,
              name: name || null,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            });
      qc.clear();
      qc.setQueryData(keys.me, me);
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError && err.fields) setFields(err.fields);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stagger relative mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <button
        type="button"
        lang={lang === "es" ? "en" : "es"}
        onClick={() => setLang(lang === "es" ? "en" : "es")}
        className="press glass absolute top-[max(env(safe-area-inset-top),0.75rem)] right-4 min-h-10 rounded-full px-4 text-sm font-semibold text-ink-2"
      >
        {lang === "es" ? "English" : "Español"}
      </button>
      <div className="mb-9">
        <img src="/favicon.svg" alt="" className="size-16 rounded-[1.25rem] shadow-float" />
        <h1 className="mt-5 font-display text-5xl font-extrabold tracking-tight">Macros</h1>
        <p className="mt-1.5 text-lg text-ink-2">{tr("Comidas, macros y peso.", "Meals, macros and weight.")}</p>
      </div>

      <Segmented
        label={tr("Modo", "Mode")}
        value={mode}
        onChange={(m) => {
          setMode(m);
          setError(null);
        }}
        options={[
          { value: "login", label: tr("Entrar", "Log in") },
          { value: "signup", label: tr("Crear cuenta", "Sign up") },
        ]}
      />

      <form onSubmit={submit} className="mt-6 space-y-4">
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
          label={tr("Contraseña", "Password")}
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          required
          minLength={mode === "signup" ? 8 : undefined}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={mode === "signup" ? tr("Mínimo 8 caracteres.", "At least 8 characters.") : undefined}
          error={fields.password}
        />
        {mode === "signup" && (
          <>
            <Field label={tr("Nombre (opcional)", "Name (optional)")} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
            <Field
              label={tr("Código de alta", "Signup code")}
              autoComplete="off"
              required
              value={signupCode}
              onChange={(e) => setSignupCode(e.target.value)}
              hint={tr("Es el SIGNUP_CODE que configuraste en el servidor.", "The SIGNUP_CODE you set on the server.")}
              error={fields.signupCode}
            />
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-critical">
            {error}
          </p>
        )}
        <Button type="submit" loading={busy} className="w-full">
          {mode === "login" ? tr("Entrar", "Log in") : tr("Crear cuenta", "Sign up")}
        </Button>
      </form>
    </div>
  );
}
