import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { errorMessage } from "../lib/api";
import { persistConfirmedData } from "../lib/cache";
import { tr } from "../lib/i18n";
import { discardWrite, retryWrite, syncWrites, useOnline, usePendingWrites } from "../lib/offline";
import { applyConfirmedWrite, keys, refreshOfflineQueries } from "../lib/queries";
import { useSession } from "../lib/session";
import { Button } from "./ui";

export function OfflineStatus() {
  const { user } = useSession();
  const online = useOnline();
  const qc = useQueryClient();
  const writes = usePendingWrites(user.id);
  const first = writes[0];
  const [storageError, setStorageError] = useState<string | null>(null);
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    let active = true;
    const sync = () => {
      if (document.visibilityState === "hidden") return;
      void syncWrites(
        user.id,
        () => active,
        async ({ accountId, effect }, result) => {
          await applyConfirmedWrite(qc, accountId, effect, result);
          persistConfirmedData();
          refreshOfflineQueries(qc, effect);
        },
        () => { void qc.invalidateQueries({ queryKey: keys.me }); },
      ).catch((error) => { if (active) setStorageError(errorMessage(error)); });
    };
    wake.current = sync;
    const timer = window.setInterval(sync, 15_000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      active = false;
      wake.current = () => {};
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [qc, user.id]);

  useEffect(() => {
    if (online && first?.id && !first.error) wake.current();
  }, [first?.id, first?.error, online, user.id]);

  if (online && !first && !storageError) return null;

  const pending = writes.length && tr(
    `Cambios pendientes: ${writes.length}`, `Changes waiting to sync: ${writes.length}`, `Modificări în așteptare: ${writes.length}`,
  );
  return (
    <div className="mx-4 my-2 rounded-2xl bg-raised px-4 py-2 text-sm text-ink-2">
      <div role="status">
        {!online && <p>{tr(
          "Sin conexión. Se muestran los datos guardados en este dispositivo.",
          "Offline. Showing data saved on this device.",
          "Offline. Se afișează datele salvate pe acest dispozitiv.",
        )}</p>}
        {pending ? <p>{pending}</p> : null}
        {first?.error && <p>{tr("Sincronización pausada.", "Sync paused.", "Sincronizare întreruptă.")} {first.error}</p>}
        {storageError && <p>{storageError}</p>}
      </div>
      {first?.error && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => {
            try { retryWrite(first); setStorageError(null); }
            catch (error) { setStorageError(errorMessage(error)); }
          }}>{tr("Reintentar", "Retry", "Încearcă din nou")}</Button>
          <Button variant="secondary" onClick={() => {
            if (!window.confirm(tr(
              "¿Descartar el cambio que no se pudo sincronizar?",
              "Discard the change that couldn't sync?",
              "Renunți la modificarea care nu s-a sincronizat?",
            ))) return;
            try { discardWrite(first); setStorageError(null); }
            catch (error) { setStorageError(errorMessage(error)); }
          }}>{tr("Descartar cambio", "Discard change", "Renunță la modificare")}</Button>
        </div>
      )}
    </div>
  );
}
