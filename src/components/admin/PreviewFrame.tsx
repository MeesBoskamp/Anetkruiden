import { useEffect, useRef, useState, type ReactNode } from "react";

/** Breedte waarop het voorbeeld wordt opgemaakt, als op een laptopscherm. */
const VIRTUAL_WIDTH = 1280;

/**
 * Toont de inhoud verkleind, alsof het op een breed scherm staat. Zo ziet de productpagina in het
 * beheer er precies zo uit als op de website, ook al is er maar een halve schermbreedte. Op kleine
 * schermen (telefoon) wordt niet verkleind: dan zie je de mobiele versie.
 */
export function PreviewFrame({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number | null>(null);

  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const wide = window.matchMedia("(min-width: 1024px)");
    const update = () => setZoom(wide.matches ? Math.min(1, el.clientWidth / VIRTUAL_WIDTH) : null);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    wide.addEventListener("change", update);
    return () => {
      ro.disconnect();
      wide.removeEventListener("change", update);
    };
  }, []);

  return (
    <div ref={outer} className="w-full overflow-hidden">
      <div style={zoom ? { width: VIRTUAL_WIDTH, zoom } : undefined}>{children}</div>
    </div>
  );
}
