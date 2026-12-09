// Ajustes: perfiles de objetivo (por % o por gramos), modo de pesaje y
// recordatorio, semana, tema, alimentos guardados, exportar y cerrar sesión.

import { Bell, Check, ChevronRight, Download, LogOut, Plus, Star, Target, UtensilsCrossed } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import type { FoodDTO, GoalProfileDTO } from "../../shared/api";
import type { Lang } from "../../shared/i18n";
import {
  gramsFromPercents,
  KCAL_PER_GRAM,
  type MacroKey,
  type MacroPercents,
  percentsFromGrams,
  roundPercents,
} from "../../shared/nutrition";
import { MacroDot } from "../charts/MacroMeter";
import { ScreenHeader, ScreenTitle } from "../components/ScreenHeader";
import { Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import { Button, Card, EmptyState, Field, IconTile, SearchField, Segmented, Spinner, Toggle } from "../components/ui";
import { FoodEditorSheet, Notice } from "../features/FoodEditor";
import type { AiProvider } from "../../shared/api";
import { setOwnAiKey, useOwnAiKey } from "../lib/aiKey";
import { api, errorMessage } from "../lib/api";
import { clearLocalData } from "../lib/cache";
import { setSessionFlag } from "../lib/sessionFlag";
import { fmtG, fmtKcal, normalizeText, parseDecimal, toInputValue } from "../lib/format";
import { useActivateGoal, useDeleteGoal, useFoods, useSaveGoal, useUpdateSettings } from "../lib/queries";
import { useSession } from "../lib/session";
import { LANGUAGE_OPTIONS, locale, setLang, tr, useLang } from "../lib/i18n";
import { getThemePref, setThemePref, type ThemePref } from "../lib/theme";
import { useDesktop } from "../lib/useDesktop";
import { hasPendingWrites, useOnline } from "../lib/offline";

export function SettingsScreen() {
  const desktop = useDesktop();
  const { user, settings, goalProfiles } = useSession();
  const online = useOnline();
  const update = useUpdateSettings();
  const toast = useToast();
  const [goal, setGoal] = useState<GoalProfileDTO | "new" | null>(null);
  const [foodsOpen, setFoodsOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePref>(getThemePref);

  const lang = useLang();
  const patch = (p: Parameters<typeof update.mutate>[0]) =>
    update.mutate(p, { onError: (e) => toast({ message: errorMessage(e), tone: "error" }) });

  return (
    <>
      <ScreenHeader eyebrow={tr("Tu cuenta", "Your account", "Contul tău")} title={<ScreenTitle>{tr("Ajustes", "Settings", "Setări")}</ScreenTitle>} />
      <div className={desktop ? "stagger columns-2 gap-6 px-4 pb-4 [&>*]:mb-6 [&>*]:break-inside-avoid" : "stagger space-y-6 px-4 pb-4"}>
        <Card className="hero-glow flex items-center gap-3.5 overflow-hidden p-4">
          <span
            aria-hidden
            className="grid size-14 shrink-0 place-items-center rounded-full bg-primary font-display text-2xl font-extrabold text-on-primary shadow-[0_8px_22px_-8px_var(--primary-glow)]"
          >
            {(user.name ?? user.email).charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-display text-xl font-bold">{user.name ?? tr("Mi cuenta", "My account", "Contul meu")}</span>
            <span className="block truncate text-sm text-ink-2">{user.email}</span>
          </span>
        </Card>

        <Section title={tr("Objetivos", "Goals", "Obiective")}>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line">
              {goalProfiles.map((p) => {
                const active = p.id === settings.activeGoalProfileId;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setGoal(p)}
                      className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors active:bg-raised/60"
                    >
                      <IconTile color={active ? "var(--accent-text)" : "var(--ink-2)"}>
                        <Target size={19} />
                      </IconTile>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 font-semibold">
                          <span className="truncate">{p.name}</span>
                          {active && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-on-accent">
                              <Check size={11} strokeWidth={3.5} /> {tr("En uso", "Active", "Activ")}
                            </span>
                          )}
                        </span>
                        <span className="block text-sm text-ink-2 tabular">
                          {fmtKcal(p.kcal)} kcal · P {fmtG(p.proteinG)} · {tr("G", "F", "G")} {fmtG(p.fatG)} · C {fmtG(p.carbsG)}
                        </span>
                      </span>
                      <ChevronRight size={20} className="text-muted" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={() => setGoal("new")}
              className="flex min-h-14 w-full items-center gap-3 border-t border-line px-3.5 text-left font-semibold text-accent-text transition-colors active:bg-raised/60"
            >
              <span className="grid size-9 place-items-center rounded-xl bg-accent-soft" aria-hidden>
                <Plus size={20} strokeWidth={2.5} />
              </span>
              {tr("Nuevo perfil", "New profile", "Profil nou")}
            </button>
          </Card>
        </Section>

        <Section title={tr("Peso", "Weight", "Greutate")}>
          <Card className="space-y-3 p-4">
            <Segmented
              label={tr("Modo de pesaje", "Weigh-in mode", "Cât de des te cântărești")}
              value={settings.weighMode}
              onChange={(weighMode) => patch({ weighMode })}
              options={[
                { value: "free", label: tr("Cuando quiera", "Whenever", "Oricând") },
                { value: "daily", label: tr("Todos los días", "Every day", "Zilnic") },
              ]}
            />
            <p className="text-sm text-ink-2">
              {settings.weighMode === "daily"
                ? tr(
                    "Se marcan los días en que no te pesaste y podés recibir un recordatorio.",
                    "Days you didn't weigh in are flagged, and you can get a reminder.",
                    "Zilele în care nu te-ai cântărit sunt marcate și poți primi un memento.",
                  )
                : tr(
                    "Registrás cuando quieras; la media semanal usa los pesajes que haya.",
                    "Log whenever you like; the weekly average uses whatever weigh-ins there are.",
                    "Înregistrează greutatea oricând. Media săptămânală se calculează din măsurătorile disponibile.",
                  )}
            </p>
            {settings.weighMode === "daily" && <ReminderSettings />}
          </Card>
        </Section>

        <Section title={tr("General", "General", "General")}>
          <Card className="space-y-4 p-4">
            <div>
              <p className="mb-2 text-[13px] font-semibold text-ink-2">{tr("Idioma", "Language", "Limbă")}</p>
              <Segmented
                label={tr("Idioma", "Language", "Limbă")}
                value={lang}
                onChange={(language: Lang) => {
                  // Se guarda en la cuenta y la pantalla cambia ya, sin esperar al servidor.
                  patch({ language });
                  setLang(language);
                }}
                options={LANGUAGE_OPTIONS}
              />
            </div>
            <div>
              <p className="mb-2 text-[13px] font-semibold text-ink-2">{tr("La semana empieza el", "Week starts on", "Săptămâna începe")}</p>
              <Segmented
                label={tr("Inicio de semana", "Week start", "Începutul săptămânii")}
                value={settings.weekStartsOn}
                onChange={(weekStartsOn) => patch({ weekStartsOn })}
                options={[
                  { value: 1, label: tr("Lunes", "Monday", "Luni") },
                  { value: 0, label: tr("Domingo", "Sunday", "Duminică") },
                ]}
              />
            </div>
            <div>
              <p className="mb-2 text-[13px] font-semibold text-ink-2">{tr("Tema (este dispositivo)", "Theme (this device)", "Temă (pe acest dispozitiv)")}</p>
              <Segmented
                label={tr("Tema", "Theme", "Temă")}
                value={theme}
                onChange={(t) => {
                  setTheme(t);
                  setThemePref(t);
                }}
                options={[
                  { value: "system", label: tr("Sistema", "System", "Sistem") },
                  { value: "light", label: tr("Claro", "Light", "Luminoasă") },
                  { value: "dark", label: tr("Oscuro", "Dark", "Întunecată") },
                ]}
              />
            </div>
            <p className="text-sm text-ink-2">
              {tr("Zona horaria", "Time zone", "Fus orar")}: {settings.timezone.replace(/_/g, " ")}{" "}
              {tr("(se toma del teléfono).", "(taken from the phone).", "(preluat de pe dispozitiv).")}
            </p>
          </Card>
        </Section>

        <Section title={tr("Lectura de etiquetas", "Label reading", "Citirea etichetelor")}>
          <AiKeySettings />
        </Section>

        <Section title={tr("Datos", "Data", "Date")}>
          <Card className="overflow-hidden">
            <RowButton icon={<UtensilsCrossed size={19} />} color="var(--carbs)" onClick={() => setFoodsOpen(true)}>
              {tr("Mis alimentos", "My foods", "Alimentele mele")}
            </RowButton>
            <a
              href="/api/export"
              download
              className="flex min-h-14 items-center gap-3 border-t border-line px-3.5 font-semibold transition-colors active:bg-raised/60"
            >
              <IconTile color="var(--protein)">
                <Download size={19} />
              </IconTile>
              {tr("Exportar todo (JSON)", "Export everything (JSON)", "Exportă toate datele (JSON)")}
            </a>
          </Card>
        </Section>

        <Section title={tr("Cuenta", "Account", "Cont")}>
          <Card className="overflow-hidden">
            <RowButton
              icon={<LogOut size={19} />}
              color="var(--critical)"
              onClick={async () => {
                if (!online || hasPendingWrites(user.id)) {
                  toast({ tone: "error", message: tr(
                    "Conectate y sincronizá los cambios antes de cerrar sesión.",
                    "Connect and sync your changes before logging out.",
                    "Conectează-te și sincronizează modificările înainte de deconectare.",
                  ) });
                  return;
                }
                try {
                  await api.post("/auth/logout");
                } catch (error) {
                  toast({ tone: "error", message: errorMessage(error) });
                  return;
                }
                setSessionFlag(false);
                await clearLocalData();
                window.location.replace("/");
              }}
            >
              {tr("Cerrar sesión", "Log out", "Deconectare")}
            </RowButton>
          </Card>
        </Section>
      </div>

      <GoalSheet goal={goal} onClose={() => setGoal(null)} />
      <FoodsSheet open={foodsOpen} onClose={() => setFoodsOpen(false)} />
    </>
  );
}

/** Cupo de lecturas incluidas y API key propia (se guarda solo en este dispositivo). */
function AiKeySettings() {
  const toast = useToast();
  const { labelScanEnabled, labelFree } = useSession();
  const own = useOwnAiKey();
  const [provider, setProvider] = useState<AiProvider>(own?.provider ?? "anthropic");
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState<string | null>(null);

  const included = !labelScanEnabled
    ? tr("Este servidor no incluye lecturas: hace falta tu propia API key.", "This server includes no reads: you need your own API key.", "Serverul nu oferă scanări incluse. Ai nevoie de propria cheie API.")
    : labelFree.limit == null
      ? tr("Lecturas incluidas sin tope mensual en tu cuenta.", "Included reads with no monthly cap on your account.", "Contul tău are scanări incluse fără limită lunară.")
      : labelFree.limit === 0
        ? tr("Tu cuenta no incluye lecturas con IA: hace falta tu propia API key.", "Your account doesn't include AI reads: you need your own API key.", "Contul tău nu include scanări cu AI. Ai nevoie de propria cheie API.")
      : tr(
          `Usaste ${Math.min(labelFree.used, labelFree.limit)} de ${labelFree.limit} lecturas incluidas este mes.`,
          `You used ${Math.min(labelFree.used, labelFree.limit)} of ${labelFree.limit} included reads this month.`,
          `Ai folosit ${Math.min(labelFree.used, labelFree.limit)} din cele ${labelFree.limit} de scanări incluse luna aceasta.`,
        );

  function save() {
    const value = apiKey.trim();
    if (value.length < 20) {
      setError(tr("Pegá la API key completa.", "Paste the full API key.", "Lipește cheia API completă."));
      return;
    }
    if (!setOwnAiKey({ provider, apiKey: value })) {
      setError(tr("Este dispositivo no permite guardar la key.", "This device won't let the key be saved.", "Cheia nu poate fi salvată pe acest dispozitiv."));
      return;
    }
    setApiKey("");
    setError(null);
    toast({ message: tr("API key guardada en este dispositivo", "API key saved on this device", "Cheia API a fost salvată pe acest dispozitiv") });
  }

  return (
    <Card className="space-y-3 p-4">
      <p className="text-sm text-ink-2">{included}</p>
      {own ? (
        <>
          <p className="font-semibold">
            {tr("Usando tu API key de", "Using your API key from", "Se folosește cheia ta API de la")} {own.provider === "openai" ? "OpenAI" : "Claude"} ···{own.apiKey.slice(-4)}
          </p>
          <p className="text-sm text-ink-2">
            {tr(
              "Lecturas sin tope: el costo va a tu cuenta del proveedor. La key está guardada solo en este dispositivo.",
              "Unlimited reads: the cost goes to your provider account. The key is stored only on this device.",
              "Scanările sunt nelimitate și se taxează în contul tău de la furnizor. Cheia se păstrează doar pe acest dispozitiv.",
            )}
          </p>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              setOwnAiKey(null);
              toast({ message: tr("API key quitada", "API key removed", "Cheia API a fost eliminată") });
            }}
          >
            {tr("Quitar mi API key", "Remove my API key", "Elimină cheia mea API")}
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-2">
            {tr(
              "Con tu propia API key leés todas las etiquetas que quieras. Se guarda solo en este dispositivo y se usa únicamente para leer tus fotos.",
              "With your own API key you can read as many labels as you like. It's stored only on this device and used only to read your photos.",
              "Cu propria cheie API poți citi oricâte etichete. Cheia se păstrează doar pe acest dispozitiv și se folosește doar la citirea fotografiilor tale.",
            )}
          </p>
          <Segmented
            label={tr("Proveedor", "Provider", "Furnizor")}
            value={provider}
            onChange={setProvider}
            options={[
              { value: "anthropic", label: "Claude" },
              { value: "openai", label: "OpenAI" },
            ]}
          />
          <Field
            label="API key"
            type="password"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={provider === "openai" ? "sk-…" : "sk-ant-…"}
            value={apiKey}
            error={error}
            onChange={(e) => {
              setApiKey(e.target.value);
              setError(null);
            }}
          />
          <Button className="w-full" onClick={save} disabled={!apiKey.trim()}>
            {tr("Guardar API key", "Save API key", "Salvează cheia API")}
          </Button>
        </>
      )}
    </Card>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 px-1.5 text-[11px] font-bold tracking-[0.14em] text-ink-2 uppercase">{title}</h2>
      {children}
    </section>
  );
}

function RowButton({ icon, color, children, onClick }: { icon: ReactNode; color?: string; children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 px-3.5 text-left font-semibold transition-colors active:bg-raised/60"
    >
      <IconTile color={color}>{icon}</IconTile>
      <span className="flex-1">{children}</span>
      <ChevronRight size={20} className="text-muted" />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Recordatorio (Web Push)
// ---------------------------------------------------------------------------

type PushState = "checking" | "unsupported" | "needs-install" | "dev" | "denied" | "off" | "on";

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob((value + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function isIosBrowserTab(): boolean {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

function ReminderSettings() {
  const { settings, pushPublicKey } = useSession();
  const update = useUpdateSettings();
  const toast = useToast();
  const [push, setPush] = useState<PushState>("checking");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      if (isIosBrowserTab()) return setPush("needs-install");
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
        return setPush("unsupported");
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return setPush("dev");
      if (Notification.permission === "denied") return setPush("denied");
      const sub = await reg.pushManager.getSubscription();
      setPush(sub ? "on" : "off");
    })().catch(() => setPush("unsupported"));
  }, []);

  async function enable() {
    if (!pushPublicKey) {
      toast({ message: tr("Falta configurar las claves VAPID en el servidor.", "VAPID keys aren't configured on the server.", "Cheile VAPID nu sunt configurate pe server."), tone: "error" });
      return;
    }
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPush(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(pushPublicKey) });
      await api.post("/push/subscribe", sub.toJSON());
      if (!settings.reminderEnabled) update.mutate({ reminderEnabled: true });
      setPush("on");
      toast({ message: tr("Listo: este dispositivo recibe el recordatorio.", "Done: this device will get the reminder.", "Acest dispozitiv va primi mementoul.") });
    } catch (e) {
      toast({ message: errorMessage(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await api.post("/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
        await sub.unsubscribe();
      }
      setPush("off");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-line pt-3">
      <Toggle
        label={tr("Recordatorio diario", "Daily reminder", "Memento zilnic")}
        description={tr("Solo si ese día todavía no te pesaste.", "Only if you haven't weighed in that day yet.", "Doar dacă nu te-ai cântărit încă în acea zi.")}
        checked={settings.reminderEnabled}
        onChange={(reminderEnabled) => update.mutate({ reminderEnabled })}
      />
      {settings.reminderEnabled && (
        <>
          <Field
            label={tr("Hora", "Time", "Oră")}
            type="time"
            value={settings.reminderTime}
            onChange={(e) => e.target.value && update.mutate({ reminderTime: e.target.value })}
          />
          {push === "needs-install" && (
            <Notice icon={<Bell size={18} />}>
              {tr(
                "En iPhone las notificaciones llegan solo con la app instalada: Compartir → “Agregar a inicio”, y activalas desde ahí.",
                "On iPhone, notifications only work with the app installed: Share → “Add to Home Screen”, then turn them on from there.",
                "Pe iPhone, notificările funcționează după ce instalezi aplicația. Alege Partajează → „Adaugă pe ecranul principal”, apoi activează-le din aplicație.",
              )}
            </Notice>
          )}
          {push === "unsupported" && <Notice>{tr("Este navegador no soporta notificaciones.", "This browser doesn't support notifications.", "Acest browser nu permite notificări.")}</Notice>}
          {push === "dev" && <Notice>
              {tr(
                "Las notificaciones funcionan en la app publicada (no en el modo desarrollo).",
                "Notifications work in the published app (not in development mode).",
                "Notificările funcționează în aplicația publicată.",
              )}
            </Notice>}
          {push === "denied" && (
            <Notice>
              {tr(
                "Bloqueaste las notificaciones para esta app. Habilitalas en los ajustes del sistema.",
                "You blocked notifications for this app. Enable them in system settings.",
                "Ai blocat notificările pentru această aplicație. Activează-le în setările sistemului.",
              )}
            </Notice>
          )}
          {push === "off" && (
            <Button variant="secondary" className="w-full" loading={busy} onClick={enable}>
              <Bell size={18} /> {tr("Activar notificaciones en este dispositivo", "Turn on notifications on this device", "Activează notificările pe acest dispozitiv")}
            </Button>
          )}
          {push === "on" && (
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() =>
                  api
                    .post<{ sent: number }>("/push/test")
                    .then(() => toast({ message: tr("Te mandé una notificación de prueba.", "Sent you a test notification.", "Ți-am trimis o notificare de test.") }))
                    .catch((e) => toast({ message: errorMessage(e), tone: "error" }))
                }
              >
                {tr("Probar", "Test", "Testează")}
              </Button>
              <Button variant="ghost" className="flex-1" loading={busy} onClick={disable}>
                {tr("Desactivar aquí", "Turn off here", "Dezactivează pe acest dispozitiv")}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Perfiles de objetivo
// ---------------------------------------------------------------------------

const MACROS: { key: MacroKey; pct: keyof MacroPercents; label: () => string }[] = [
  { key: "proteinG", pct: "protein", label: () => tr("Proteína", "Protein", "Proteine") },
  { key: "fatG", pct: "fat", label: () => tr("Grasa", "Fat", "Grăsimi") },
  { key: "carbsG", pct: "carbs", label: () => tr("Carbos", "Carbs", "Carbohidrați") },
];

function GoalSheet({ goal, onClose }: { goal: GoalProfileDTO | "new" | null; onClose: () => void }) {
  return (
    <Sheet open={goal != null} onClose={onClose} title={goal === "new" ? tr("Nuevo perfil", "New profile", "Profil nou") : (goal?.name ?? "")}>
      {goal && <GoalForm key={goal === "new" ? "new" : goal.id} goal={goal === "new" ? null : goal} onDone={onClose} />}
    </Sheet>
  );
}

function GoalForm({ goal, onDone }: { goal: GoalProfileDTO | null; onDone: () => void }) {
  const { settings } = useSession();
  const toast = useToast();
  const save = useSaveGoal();
  const activate = useActivateGoal();
  const remove = useDeleteGoal();
  const start = goal ?? { name: "", kcal: 2200, proteinG: 165, fatG: 73, carbsG: 220 };
  const startPct = roundPercents(percentsFromGrams(start));

  const [name, setName] = useState(start.name);
  const [kcalText, setKcalText] = useState(String(start.kcal));
  const [mode, setMode] = useState<"pct" | "g">("pct");
  const [pct, setPct] = useState({ protein: String(startPct.protein), fat: String(startPct.fat), carbs: String(startPct.carbs) });
  const [grams, setGrams] = useState({ proteinG: toInputValue(start.proteinG), fatG: toInputValue(start.fatG), carbsG: toInputValue(start.carbsG) });

  const kcal = parseDecimal(kcalText) ?? 0;
  const pctNums: MacroPercents = {
    protein: parseDecimal(pct.protein) ?? 0,
    fat: parseDecimal(pct.fat) ?? 0,
    carbs: parseDecimal(pct.carbs) ?? 0,
  };
  const pctSum = pctNums.protein + pctNums.fat + pctNums.carbs;
  const gramNums = {
    proteinG: parseDecimal(grams.proteinG) ?? 0,
    fatG: parseDecimal(grams.fatG) ?? 0,
    carbsG: parseDecimal(grams.carbsG) ?? 0,
  };
  const result = mode === "pct" ? gramsFromPercents(kcal, pctNums) : gramNums;
  const kcalFromGrams = result.proteinG * 4 + result.fatG * 9 + result.carbsG * 4;
  const shownPct = roundPercents(percentsFromGrams({ kcal, ...result }));
  const valid = name.trim() !== "" && kcal >= 500 && kcal <= 10000 && (mode === "g" || Math.abs(pctSum - 100) < 0.5);
  const active = goal?.id === settings.activeGoalProfileId;

  function switchMode(next: "pct" | "g") {
    if (next === mode) return;
    if (next === "g") {
      setGrams({ proteinG: String(result.proteinG), fatG: String(result.fatG), carbsG: String(result.carbsG) });
    } else {
      const p = roundPercents(percentsFromGrams({ kcal, ...gramNums }));
      setPct({ protein: String(p.protein), fat: String(p.fat), carbs: String(p.carbs) });
    }
    setMode(next);
  }

  function submit(andActivate: boolean) {
    if (!valid) return;
    save.mutate(
      { id: goal?.id, input: { name: name.trim(), kcal, ...result } },
      {
        onSuccess: (saved) => {
          if (andActivate && saved.id !== settings.activeGoalProfileId) activate.mutate(saved.id);
          toast({ message: andActivate
              ? tr(`Usando ${saved.name} desde hoy`, `Using ${saved.name} from today`, `De astăzi folosești profilul ${saved.name}`)
              : tr("Perfil guardado", "Profile saved", "Profil salvat") });
          onDone();
        },
        onError: (e) => toast({ message: errorMessage(e), tone: "error" }),
      },
    );
  }

  return (
    <form
      className="stagger space-y-4 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <Field label={tr("Nombre", "Name", "Nume")} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={tr("Ej.: Definición", "E.g. Cut", "De ex. Slăbire")} />
      <Field label={tr("Calorías por día", "Calories per day", "Calorii pe zi")} inputMode="numeric" suffix="kcal" value={kcalText} onChange={(e) => setKcalText(e.target.value)} />
      <Segmented
        label={tr("Macros en", "Macros in", "Macronutrienți în")}
        value={mode}
        onChange={switchMode}
        options={[
          { value: "pct", label: tr("Porcentaje", "Percent", "Procente") },
          { value: "g", label: tr("Gramos", "Grams", "Grame") },
        ]}
      />
      <div className="grid grid-cols-3 gap-2">
        {MACROS.map((m) =>
          mode === "pct" ? (
            <Field
              key={m.key}
              label={
                <span className="inline-flex items-center gap-1.5">
                  <MacroDot macro={m.key} />
                  {m.label()}
                </span>
              }
              inputMode="decimal"
              suffix="%"
              value={pct[m.pct]}
              onChange={(e) => setPct({ ...pct, [m.pct]: e.target.value })}
              hint={`${result[m.key]} g`}
            />
          ) : (
            <Field
              key={m.key}
              label={
                <span className="inline-flex items-center gap-1.5">
                  <MacroDot macro={m.key} />
                  {m.label()}
                </span>
              }
              inputMode="decimal"
              suffix="g"
              value={grams[m.key]}
              onChange={(e) => setGrams({ ...grams, [m.key]: e.target.value })}
              hint={`${shownPct[m.pct]} % · ${fmtKcal(gramNums[m.key] * KCAL_PER_GRAM[m.key])} kcal`}
            />
          ),
        )}
      </div>
      {mode === "pct" && Math.abs(pctSum - 100) >= 0.5 && (
        <p className="text-sm text-critical">
          {tr(
            `Los porcentajes suman ${fmtG(pctSum)} %: tienen que sumar 100.`,
            `Percentages add up to ${fmtG(pctSum)}%: they must add up to 100.`,
            `Suma procentelor este ${fmtG(pctSum)}%. Trebuie să fie 100%.`,
          )}
        </p>
      )}
      {mode === "g" && Math.abs(kcalFromGrams - kcal) > 50 && (
        <Notice>
          {tr(
            `Esos gramos suman ${fmtKcal(kcalFromGrams)} kcal, no ${fmtKcal(kcal)}. Se guarda igual; el objetivo de kcal es el que pusiste arriba.`,
            `Those grams add up to ${fmtKcal(kcalFromGrams)} kcal, not ${fmtKcal(kcal)}. It saves anyway; the kcal goal is the one you entered above.`,
            `Aceste cantități însumează ${fmtKcal(kcalFromGrams)} kcal, nu ${fmtKcal(kcal)}. Poți salva profilul. Obiectivul caloric rămâne cel introdus mai sus.`,
          )}
        </Notice>
      )}
      <div className="flex flex-col gap-2 pt-1">
        {!active && (
          <Button onClick={() => submit(true)} disabled={!valid} loading={save.isPending || activate.isPending}>
            {tr("Guardar y usar desde hoy", "Save and use from today", "Salvează și folosește de astăzi")}
          </Button>
        )}
        <Button type="submit" variant={active ? "primary" : "secondary"} disabled={!valid} loading={save.isPending}>
          {tr("Guardar", "Save", "Salvează")}
        </Button>
        {goal && !active && (
          <Button
            variant="danger"
            onClick={() =>
              remove.mutate(goal.id, {
                onSuccess: () => {
                  toast({ message: tr(`Eliminaste ${goal.name}`, `Deleted ${goal.name}`, `Ai șters ${goal.name}`) });
                  onDone();
                },
                onError: (e) => toast({ message: errorMessage(e), tone: "error" }),
              })
            }
          >
            {tr("Eliminar perfil", "Delete profile", "Șterge profilul")}
          </Button>
        )}
        {active && <p className="text-center text-xs text-ink-2">
            {tr(
              "Los cambios rigen desde hoy; los días anteriores mantienen su objetivo.",
              "Changes apply from today; earlier days keep their goal.",
              "Modificările se aplică de astăzi. Obiectivele zilelor anterioare rămân neschimbate.",
            )}
          </p>}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Alimentos guardados
// ---------------------------------------------------------------------------

function FoodsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const foods = useFoods();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<FoodDTO | null>(null);
  const tokens = normalizeText(query).split(/\s+/).filter(Boolean);
  const list = [...(foods.data ?? [])]
    .filter((f) => tokens.every((t) => normalizeText(`${f.name} ${f.brand ?? ""}`).includes(t)))
    .sort((a, b) => a.name.localeCompare(b.name, locale()));

  return (
    <>
      <Sheet open={open} onClose={onClose} title={tr("Mis alimentos", "My foods", "Alimentele mele")} full>
        <SearchField
          className="mb-3"
          aria-label={tr("Buscar", "Search", "Caută")}
          placeholder={tr("Buscar", "Search", "Caută")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {foods.isPending ? (
          <Spinner />
        ) : list.length === 0 ? (
          <EmptyState title={tr("No hay alimentos", "No foods", "Niciun aliment")}>{tr("Se crean desde Comidas → Agregar.", "Create them from Meals → Add.", "Le poți crea din Mese → Adaugă.")}</EmptyState>
        ) : (
          <ul className="-mx-4 divide-y divide-line">
            {list.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => setEditing(f)} className="flex w-full items-center gap-2 px-4 py-3 text-left transition-colors active:bg-raised/60">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-semibold">
                      {f.favorite && <Star size={14} className="shrink-0 fill-current text-warning" aria-label={tr("Favorito", "Favorite", "Favorit")} />}
                      <span className="truncate">{f.name}</span>
                    </span>
                    <span className="block truncate text-sm text-ink-2 tabular">
                      {f.brand ? `${f.brand} · ` : ""}
                      {fmtKcal(f.kcal)} kcal {f.basis === "100g" ? "/100 g" : tr("/porción", "/serving", "/porție")} · P {fmtG(f.proteinG)} · {tr("G", "F", "G")} {fmtG(f.fatG)} · C{" "}
                      {fmtG(f.carbsG)}
                    </span>
                  </span>
                  <ChevronRight size={20} className="text-muted" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
      <FoodEditorSheet open={editing != null} onClose={() => setEditing(null)} initial={editing ? { food: editing } : null} />
    </>
  );
}
