// Folha inferior do celular: abre como <dialog> modal e fecha por botao, fundo, Esc ou arraste.
const OPEN_MS = 320;
const CLOSE_MS = 200;
const DRAWER_CURVE = "cubic-bezier(0.32, 0.72, 0, 1)";
const CLOSE_DISTANCE = 110;
const CLOSE_VELOCITY = 0.5;

export function createSheet({ dialog, handle, closeButton }) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let closeTimer = null;
  let drag = null;

  function open() {
    if (closeTimer) finishClose();
    if (dialog.open) return;
    dialog.showModal();
    followKeyboard();
    window.visualViewport?.addEventListener("resize", followKeyboard);
    window.visualViewport?.addEventListener("scroll", followKeyboard);
    if (!reducedMotion.matches) dialog.animate([{ transform: "translateY(100%)" }, { transform: "translateY(0)" }], { duration: OPEN_MS, easing: DRAWER_CURVE });
  }

  function close() {
    if (!dialog.open || closeTimer) return;
    if (reducedMotion.matches) {
      dialog.close();
      return;
    }
    dialog.classList.add("closing");
    dialog.animate([{ transform: dialog.style.transform || "translateY(0)" }, { transform: "translateY(100%)" }], { duration: CLOSE_MS, easing: DRAWER_CURVE, fill: "forwards" });
    closeTimer = setTimeout(finishClose, CLOSE_MS);
  }

  function finishClose() {
    clearTimeout(closeTimer);
    closeTimer = null;
    dialog.close();
  }

  function cleanUp() {
    clearTimeout(closeTimer);
    closeTimer = null;
    drag = null;
    dialog.getAnimations().forEach((animation) => animation.cancel());
    dialog.classList.remove("closing");
    dialog.style.transform = "";
    window.visualViewport?.removeEventListener("resize", followKeyboard);
    window.visualViewport?.removeEventListener("scroll", followKeyboard);
  }

  // O iOS abre o teclado por cima da pagina: a folha sobe a parte coberta.
  function followKeyboard() {
    const viewport = window.visualViewport;
    if (!viewport || viewport.scale > 1.05) return;
    const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    dialog.style.setProperty("--keyboard", `${Math.round(covered)}px`);
    dialog.style.setProperty("--visible-height", `${Math.round(viewport.height)}px`);
  }

  function startDrag(event) {
    if (!event.isPrimary || event.target.closest("button")) return;
    drag = { pointer: event.pointerId, start: event.clientY, last: event.clientY, time: event.timeStamp, velocity: 0 };
    handle.setPointerCapture(event.pointerId);
  }

  function moveDrag(event) {
    if (event.pointerId !== drag?.pointer) return;
    const elapsed = event.timeStamp - drag.time;
    if (elapsed > 0) drag.velocity = (event.clientY - drag.last) / elapsed;
    drag.last = event.clientY;
    drag.time = event.timeStamp;
    dialog.style.transform = `translateY(${Math.max(0, event.clientY - drag.start)}px)`;
  }

  function endDrag(event) {
    if (event.pointerId !== drag?.pointer) return;
    const distance = drag.last - drag.start;
    const flicked = distance > 12 && drag.velocity > CLOSE_VELOCITY;
    drag = null;
    if (event.type === "pointerup" && (distance > CLOSE_DISTANCE || flicked)) {
      close();
      return;
    }
    const from = dialog.style.transform || "translateY(0)";
    dialog.style.transform = "";
    if (!reducedMotion.matches) dialog.animate([{ transform: from }, { transform: "translateY(0)" }], { duration: CLOSE_MS, easing: DRAWER_CURVE });
  }

  closeButton.addEventListener("click", close);
  dialog.addEventListener("close", cleanUp);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && event.clientY < dialog.getBoundingClientRect().top) close();
  });
  handle.addEventListener("pointerdown", startDrag);
  handle.addEventListener("pointermove", moveDrag);
  handle.addEventListener("pointerup", endDrag);
  handle.addEventListener("pointercancel", endDrag);

  return { open, close, isOpen: () => dialog.open };
}
