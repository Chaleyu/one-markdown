import {
  bindDiagramControls
} from "./diagram-controls";

function enhanceDiagrams(): void {
  for (const diagram of document.querySelectorAll<HTMLElement>(
    ".mde-diagram:not([data-mde-enhanced])"
  )) {
    diagram.dataset.mdeEnhanced = "true";
    bindDiagramControls(diagram, () => window.location.reload());
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", enhanceDiagrams, {
    once: true
  });
} else {
  enhanceDiagrams();
}

const observer = new MutationObserver(enhanceDiagrams);
observer.observe(document.body, { childList: true, subtree: true });
