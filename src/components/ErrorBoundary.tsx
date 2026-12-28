import { Component, type ErrorInfo, type ReactNode } from "react";
import { reportClientError } from "../api/client";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "An unexpected error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("OTen ErrorBoundary:", error, info);
    reportClientError({
      severity: "critical",
      component: "react_error_boundary",
      message: error?.message || "Unhandled React UI exception",
      stack: [error?.stack || "", info?.componentStack || ""].filter(Boolean).join("\n"),
      route: typeof window !== "undefined" ? window.location.pathname : "",
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-black text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-neutral-800 bg-neutral-950 p-6 space-y-4">
            <h1 className="text-lg font-bold tracking-tight">OTen encountered an error</h1>
            <p className="text-xs text-neutral-400 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 px-4 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 cursor-pointer"
            >
              Reload OTen
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
