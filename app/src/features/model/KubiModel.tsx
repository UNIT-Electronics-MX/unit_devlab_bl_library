import { ModelViewerElement } from "@google/model-viewer";
import { Scan } from "lucide-react";
import { createElement, useEffect, useRef, useState } from "react";

import { Button } from "@shadcn/button";
import { Card, CardContent, CardHeader, CardTitle } from "@shadcn/card";

const assetBase = `${import.meta.env.BASE_URL}kubi/`;
const initialOrbit = "35deg 60deg auto";

ModelViewerElement.dracoDecoderLocation = new URL(`${assetBase}draco/`, document.baseURI).href;

export default function KubiModel() {
  const viewerRef = useRef<ModelViewerElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;

    const load = () => {
      const shell = viewer.model?.getMaterialByName("ABS (azul)");
      if (shell?.isLoaded) {
        shell.pbrMetallicRoughness.setBaseColorFactor("#54738f");
        shell.pbrMetallicRoughness.setRoughnessFactor(0.92);
      }
      if (viewer.availableAnimations.length > 0) {
        // El último fotograma exacto vuelve al inicio del clip.
        viewer.play();
        viewer.pause();
        viewer.currentTime = Math.max(0, viewer.duration - 0.001);
      }
      setStatus("ready");
    };
    const fail = () => setStatus("error");

    viewer.addEventListener("load", load);
    viewer.addEventListener("error", fail);
    viewer.src = `${assetBase}kubi-ensamble-cableado.glb`;

    return () => {
      viewer.removeEventListener("load", load);
      viewer.removeEventListener("error", fail);
    };
  }, []);

  const centerModel = () => {
    const viewer = viewerRef.current;
    if (!viewer) return;

    viewer.cameraOrbit = initialOrbit;
    viewer.cameraTarget = "auto auto auto";
    viewer.fieldOfView = "auto";
    viewer.jumpCameraToGoal();
  };

  return (
    <Card>
      <CardHeader className="flex items-center justify-between gap-3">
        <CardTitle>Kubi en 3D</CardTitle>
        <Button type="button" variant="outline" className="bg-card" disabled={status !== "ready"} onClick={centerModel}>
          <Scan aria-hidden="true" />
          Centrar
        </Button>
      </CardHeader>
      <CardContent>
        <div className="relative overflow-hidden rounded-xl border bg-muted">
          {createElement("model-viewer", {
            ref: viewerRef,
            className: "block h-[clamp(18rem,55svh,34rem)] w-full",
            alt: "Modelo 3D de Kubi con la carcasa armada",
            "camera-controls": "",
            "camera-orbit": initialOrbit,
            "touch-action": "pan-y",
            "interaction-prompt": "none",
            "shadow-intensity": ".8",
            "tone-mapping": "neutral",
            "environment-image": "neutral",
            loading: "eager",
          })}
          {status !== "ready" && (
            <p role="status" className="pointer-events-none absolute inset-x-3 bottom-4 text-center text-sm text-muted-foreground">
              {status === "error" ? "No se pudo cargar el modelo 3D." : "Cargando modelo 3D…"}
            </p>
          )}
        </div>
        {status === "ready" && <p className="text-xs text-muted-foreground">Arrastra para girar el modelo y usa el zoom para acercarte.</p>}
      </CardContent>
    </Card>
  );
}
