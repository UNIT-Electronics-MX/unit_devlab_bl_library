import { lazy, Suspense, useEffect, useState } from "react";

import type { AppModes } from "@models/navigation";

import { Header } from "@components/header/Header";

import { Menu } from "@navigation/Menu";

import { BluetoothLogPanel } from "@features/bluetooth/BluetoothLogPanel";
import { EmotionsView } from "@features/emotions/EmotionsView";
import { Games } from "@features/games/Games";
import { Messages } from "@features/messages/Messages";
import { Weather } from "@features/weather/Weather";
import { Pomodoro } from "@features/pomodoro/Pomodoro";
import { RTC } from "@features/rtc/RTC";
import { appVersion, useAppUpdate } from "@hooks/useAppUpdate";
import { usePwaInstall } from "@hooks/usePwaInstall";
import { Button } from "@shadcn/button";

const KubiModel = lazy(() => import("@features/model/KubiModel"));
const modelHash = "#vista-3d";

export const App = () => {
  const { canInstall, install, showHelp } = usePwaInstall();
  const { update, applying, applyUpdate } = useAppUpdate();
  const nextVersion = update?.version !== appVersion ? update?.version : undefined;

  const [mode, setMode] = useState<AppModes>(() =>
    window.location.hash === modelHash ? "vista-3d" : "emociones"
  );

  useEffect(() => {
    const syncView = () => setMode((current) => {
      if (window.location.hash === modelHash) return "vista-3d";
      return current === "vista-3d" ? "emociones" : current;
    });
    window.addEventListener("hashchange", syncView);
    return () => window.removeEventListener("hashchange", syncView);
  }, []);

  const changeView = (view: AppModes) => {
    if (view === "vista-3d") {
      window.history.replaceState(null, "", modelHash);
    } else if (window.location.hash === modelHash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    setMode(view);
  };

  return (
    <div className="min-h-screen">
      <Header />
      <main className="mx-auto w-full max-w-5xl px-4 pt-5 pb-8 sm:px-6 sm:pt-8">
        <Menu activeView={mode} onViewChange={changeView} />

        {update && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3.5">
            <div role="status">
              <p className="text-sm font-medium">{nextVersion ? `Versión ${nextVersion} disponible` : "Actualización disponible"}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">La app se recargará al actualizar.</p>
            </div>
            <Button type="button" disabled={applying} onClick={applyUpdate}>
              {applying ? "Actualizando…" : "Actualizar app"}
            </Button>
          </div>
        )}

        <div className="pt-5" hidden={mode !== "emociones"} >
          <EmotionsView />
        </div>
        <div className="pt-5" hidden={mode !== "mensajes"} >
          <Messages />
        </div>
        <div className="pt-5" hidden={mode !== "clima"} >
          <Weather />
        </div>
        <div className="pt-5" hidden={mode !== "pomodoro"} >
          <Pomodoro />
        </div>
        <div className="pt-5" hidden={mode !== "juegos"}>
          <Games visible={mode === "juegos"} />
        </div>
        {mode === "rtc" && (
          <div className="pt-5">
            <RTC />
          </div>
        )}
        {mode === "vista-3d" && (
          <div className="pt-5">
            <Suspense fallback={<p role="status" className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">Cargando visor 3D…</p>}>
              <KubiModel />
            </Suspense>
          </div>
        )}
        <footer className="mt-5 border-t py-3">
          <div className="flex flex-wrap items-start gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <BluetoothLogPanel />
            <a className="inline-flex min-h-11 shrink-0 items-center rounded-sm px-1 underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring" href="./clasica.html">Abrir interfaz clásica</a>
            {canInstall && (
              <Button type="button" variant="outline" className="h-11 bg-card" onClick={() => void install().catch(console.warn)}>
                Instalar app
              </Button>
            )}
            <span className="flex min-h-11 items-center px-1 text-xs sm:ml-auto">Versión {appVersion}</span>
          </div>
          {showHelp && <p role="status" className="mt-2 text-sm text-muted-foreground">En Safari, toca Compartir y luego Agregar a inicio.</p>}
        </footer>
      </main>
    </div>
  )

}
