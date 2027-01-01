import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import "./hooks/usePWAInstall.ts";
import App from "./App.tsx";
import { reportClientError } from "./api/client.ts";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import "./index.css";

if (typeof window !== "undefined") {
  window.addEventListener("error", (event) => {
    const msg = event.message || (event.error instanceof Error ? event.error.message : "Unhandled window error");
    if (!msg) return;
    reportClientError({
      severity: "error",
      component: "window_onerror",
      message: msg,
      stack: event.error instanceof Error ? event.error.stack || "" : `${event.filename || ""}:${event.lineno || 0}:${event.colno || 0}`,
      route: window.location.pathname,
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === "string"
          ? reason
          : "Unhandled promise rejection";
    // Ignore intentional request aborts
    if (/abort/i.test(msg) || (reason instanceof DOMException && reason.name === "AbortError")) {
      return;
    }
    reportClientError({
      severity: "error",
      component: "unhandled_rejection",
      message: msg,
      stack: reason instanceof Error ? reason.stack || "" : "",
      route: window.location.pathname,
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </ErrorBoundary>
);
