/**
 * The app's transient notice, for code with no React state to hang one on
 * (exports, optimistic saves). It is the same `.app-toast` panel the Twitter
 * refresh and analytics notices render (shell.css, both builds): top right,
 * raised surface, green or red hairline. It enters on the panel's own
 * animation and fades out here.
 */
export function showAppToast(message: string, kind: "ok" | "error" = "ok", durationMs = 2500): void {
  const toast = document.createElement("div");
  toast.className = kind === "error" ? "app-toast app-toast-error" : "app-toast";
  toast.setAttribute("role", kind === "error" ? "alert" : "status");
  toast.textContent = message;
  toast.style.transition = "opacity 0.2s ease";
  document.body.appendChild(toast);
  window.setTimeout(() => {
    toast.style.opacity = "0";
    window.setTimeout(() => toast.remove(), 220);
  }, durationMs);
}
