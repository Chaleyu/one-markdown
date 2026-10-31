export const MIN_DIAGRAM_ZOOM = 0.5;
export const MAX_DIAGRAM_ZOOM = 3;
export const DIAGRAM_ZOOM_STEP = 0.2;

export function clampDiagramZoom(value: number): number {
  return Math.min(
    MAX_DIAGRAM_ZOOM,
    Math.max(MIN_DIAGRAM_ZOOM, Math.round(value * 10) / 10)
  );
}

export function bindDiagramControls(
  root: HTMLElement,
  onRefresh: () => void
): void {
  if (root.dataset.mdeControlsBound === "true") {
    return;
  }
  root.dataset.mdeControlsBound = "true";
  const target = root.querySelector<HTMLElement>(".mde-zoom-target");
  const value = root.querySelector<HTMLElement>(".mde-zoom-value");
  const zoomIn = root.querySelector<HTMLButtonElement>(
    '[data-mde-action="zoom-in"]'
  );
  const zoomOut = root.querySelector<HTMLButtonElement>(
    '[data-mde-action="zoom-out"]'
  );
  const reset = root.querySelector<HTMLButtonElement>(
    '[data-mde-action="zoom-reset"]'
  );
  const refresh = root.querySelector<HTMLButtonElement>(
    '[data-mde-action="refresh"]'
  );
  if (!target || !value) {
    return;
  }

  const setScale = (scale: number): void => {
    const next = clampDiagramZoom(scale);
    target.style.setProperty("--mde-diagram-zoom", String(next));
    root.dataset.mdeZoom = String(next);
    value.textContent = `${Math.round(next * 100)}%`;
    if (zoomOut) {
      zoomOut.disabled = next <= MIN_DIAGRAM_ZOOM;
    }
    if (zoomIn) {
      zoomIn.disabled = next >= MAX_DIAGRAM_ZOOM;
    }
  };

  zoomIn?.addEventListener("click", () =>
    setScale(currentScale(root) + DIAGRAM_ZOOM_STEP)
  );
  zoomOut?.addEventListener("click", () =>
    setScale(currentScale(root) - DIAGRAM_ZOOM_STEP)
  );
  reset?.addEventListener("click", () => setScale(1));
  refresh?.addEventListener("click", onRefresh);
  target.addEventListener("wheel", event => {
    if (!event.altKey) {
      return;
    }
    event.preventDefault();
    setScale(
      currentScale(root) +
      (event.deltaY < 0 ? DIAGRAM_ZOOM_STEP : -DIAGRAM_ZOOM_STEP)
    );
  }, { passive: false });
  setScale(currentScale(root));
}

export function resetDiagramZoom(root: HTMLElement): void {
  root.dataset.mdeZoom = "1";
  const target = root.querySelector<HTMLElement>(".mde-zoom-target");
  const value = root.querySelector<HTMLElement>(".mde-zoom-value");
  target?.style.setProperty("--mde-diagram-zoom", "1");
  if (value) {
    value.textContent = "100%";
  }
}

function currentScale(root: HTMLElement): number {
  return clampDiagramZoom(Number(root.dataset.mdeZoom ?? "1"));
}
