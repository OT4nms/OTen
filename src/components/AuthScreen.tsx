import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { sendPasswordResetEmail, signInWithPopup } from "firebase/auth";
import { ArrowLeft, ArrowRight, Crown, Eye, EyeOff, KeyRound, Lock, Mail, RefreshCw, Snowflake, User, X } from "lucide-react";
import { api, getExpectedBackendOrigin, setAuthToken } from "../api/client";
import { auth, googleProvider } from "../firebase";
import type { AuthUser, QuotaState } from "../types";
import { ensureCloudUserProfile } from "../utils/cloudStore";
import { PricingPanel } from "./PricingPanel";
import { PWAInstallButton } from "./PWAInstallButton";
import { LEGAL_PAGES, LegalModal, type LegalPageId } from "./LegalModal";
import liquidChromeAuthImg from "../assets/images/liquid_chrome_auth_panel_1798807938043.jpg";

interface AuthScreenProps {
  aiOnline: boolean;
  emailVerificationConfigured: boolean;
  hasUsers?: boolean;
  dailyLimit: number;
  initialMode?: "login" | "register";
  snowEnabled?: boolean;
  embeddedDesktop?: boolean;
  onToggleSnow?: () => void;
  onBackToSite?: () => void;
  onAuthenticated: (payload: {
    token: string;
    user: AuthUser;
    firebaseUid?: string;
  } & QuotaState) => void;
}

export function AuthScreen({
  hasUsers = true,
  initialMode = "register",
  snowEnabled = false,
  embeddedDesktop = false,
  onToggleSnow,
  onBackToSite,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showPricing, setShowPricing] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [oauthProviderLoading, setOauthProviderLoading] = useState<"github" | "discord" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalPage, setLegalPage] = useState<LegalPageId>("privacy");

  const oauthPopupRef = useRef<Window | null>(null);
  const oauthPollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const stopOAuthPolling = useCallback(() => {
    if (oauthPollTimerRef.current !== null) {
      window.clearInterval(oauthPollTimerRef.current);
      oauthPollTimerRef.current = null;
    }
  }, []);

  const finalizeOAuthSession = useCallback(
    async (bearerToken = "") => {
      try {
        if (bearerToken) {
          setAuthToken(bearerToken);
        }
        const me = await api.getMe();
        if (me.user) {
          onAuthenticated({
            token: bearerToken,
            user: me.user,
            plan: me.plan,
            game_studio_unlocked: me.game_studio_unlocked,
            otex_code_unlocked: me.otex_code_unlocked,
            daily_limit: me.daily_limit,
            daily_used: me.daily_used,
            tokens_used: me.tokens_used,
            tokens_limit: me.tokens_limit,
            images_used: me.images_used,
            images_limit: me.images_limit,
          });
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    [onAuthenticated]
  );

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const trustedOrigins = new Set<string>([window.location.origin]);
      const backendOrigin = getExpectedBackendOrigin();
      if (backendOrigin) trustedOrigins.add(backendOrigin);
      if (!trustedOrigins.has(event.origin)) return;
      if (!oauthPopupRef.current || event.source !== oauthPopupRef.current) return;

      if (event.data?.type === "OAUTH_AUTH_SUCCESS") {
        stopOAuthPolling();
        oauthPopupRef.current = null;
        const incomingToken = typeof event.data?.token === "string" ? event.data.token.trim() : "";
        void finalizeOAuthSession(incomingToken).then((ok) => {
          setOauthProviderLoading(null);
          if (!ok) {
            setError("Could not complete sign-in session. Please try again.");
          }
        });
      } else if (event.data?.type === "OAUTH_AUTH_ERROR") {
        stopOAuthPolling();
        oauthPopupRef.current = null;
        setOauthProviderLoading(null);
        setError(String(event.data?.error || "Sign-in failed."));
      }
    };

    window.addEventListener("message", handleMessage);
    const unsubDesktopOAuth = window.otenDesktop?.onOAuthResult((result) => {
      setInfo(null);
      if (result.provider === "google") {
        setGoogleSubmitting(false);
      } else {
        setOauthProviderLoading(null);
      }
      if (!result.ok || !result.token || !result.user) {
        const rawErr = result.error || "Sign-in failed. Please try again.";
        setError(/^(access_denied|cancelled|canceled)$/i.test(rawErr) ? "Sign-in was cancelled." : rawErr);
        return;
      }
      onAuthenticated({
        token: result.token,
        user: result.user as unknown as AuthUser,
        plan: (result.plan as QuotaState["plan"]) || "free",
        game_studio_unlocked: Boolean(result.game_studio_unlocked),
        daily_limit: result.daily_limit ?? 200,
        daily_used: result.daily_used ?? 0,
        tokens_used: result.tokens_used ?? 0,
        tokens_limit: result.tokens_limit ?? 150000,
        images_used: result.images_used ?? 0,
        images_limit: result.images_limit ?? 5,
      });
    });
    return () => {
      window.removeEventListener("message", handleMessage);
      unsubDesktopOAuth?.();
      stopOAuthPolling();
    };
  }, [finalizeOAuthSession, onAuthenticated, stopOAuthPolling]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfo(null);
    setGoogleSubmitting(true);
    try {
      if (window.otenDesktop) {
        const res = await window.otenDesktop.startDesktopOAuth("google");
        if (!res.started) {
          setGoogleSubmitting(false);
          setError(res.error || "Could not start Google sign-in.");
          return;
        }
        setInfo("Complete Google sign-in in your default browser to return to OTen Desktop.");
        return;
      }
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureCloudUserProfile(cred.user).catch(() => null);
      const idToken = await cred.user.getIdToken();
      const res = await api.loginWithFirebaseToken(idToken);
      onAuthenticated({ ...res, firebaseUid: cred.user.uid });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Google sign-in failed.";
      if (!/popup-closed-by-user|cancelled-popup-request/i.test(msg)) {
        setError(msg);
      }
    } finally {
      if (!window.otenDesktop) {
        setGoogleSubmitting(false);
      }
    }
  };

  const handleThirdPartyOAuth = async (provider: "github" | "discord") => {
    setError(null);
    setInfo(null);
    setOauthProviderLoading(provider);
    try {
      if (window.otenDesktop) {
        const res = await window.otenDesktop.startDesktopOAuth(provider);
        if (!res.started) {
          setOauthProviderLoading(null);
          setError(res.error || `Could not start ${provider === "github" ? "GitHub" : "Discord"} sign-in.`);
          return;
        }
        setInfo(
          `Complete ${provider === "github" ? "GitHub" : "Discord"} sign-in in your default browser to return to OTen Desktop.`
        );
        return;
      }
      const { url } = await api.getOAuthUrl(provider);
      const popup = window.open(url, "oten_oauth_popup", "width=580,height=700");
      if (!popup) {
        setOauthProviderLoading(null);
        setError("Please allow popups for this site to continue with GitHub or Discord.");
        return;
      }
      oauthPopupRef.current = popup;
      stopOAuthPolling();
      oauthPollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopOAuthPolling();
        oauthPopupRef.current = null;
        void finalizeOAuthSession().finally(() => {
          setOauthProviderLoading(null);
        });
      }, 450);
    } catch (err) {
      setOauthProviderLoading(null);
      setError(err instanceof Error ? err.message : `${provider === "github" ? "GitHub" : "Discord"} sign-in failed.`);
    }
  };

  const handleCancelDesktopOAuth = () => {
    setInfo(null);
    setGoogleSubmitting(false);
    setOauthProviderLoading(null);
    if (window.otenDesktop) {
      void window.otenDesktop.cancelDesktopOAuth().catch(() => {});
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      const res =
        mode === "register"
          ? await api.register(name.trim(), email.trim(), password)
          : await api.login(email.trim(), password);

      if ("verification_required" in res && res.verification_required) {
        setPendingEmail(res.email);
        setVerificationCode("");
        if (res.email_sent === false) {
          setResendCooldown(0);
          setError(res.email_error || "Could not send verification email yet.");
        } else {
          setResendCooldown(45);
          setInfo(`We sent a 6-digit verification code to ${res.email}. Enter it below to activate your account.`);
        }
        return;
      }

      if ("token" in res) {
        onAuthenticated(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingEmail) return;
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      const res = await api.verifyEmailCode(pendingEmail, verificationCode.trim());
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendCode = async () => {
    if (!pendingEmail || resendCooldown > 0 || resending) return;
    setError(null);
    setInfo(null);
    setResending(true);
    try {
      await api.resendVerificationCode(pendingEmail);
      setResendCooldown(45);
      setInfo(`A new 6-digit code was sent to ${pendingEmail}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resend code.");
    } finally {
      setResending(false);
    }
  };

  const anySocialLoading = googleSubmitting || oauthProviderLoading !== null;
  const isDesktopWaitingOAuth = anySocialLoading && (embeddedDesktop || Boolean(window.otenDesktop));

  return (
    <div
      className={`${
        embeddedDesktop ? "flex-1 min-h-0 overflow-y-auto" : "min-h-screen"
      } bg-[var(--j-bg)] oten-ambient text-[var(--j-text)] flex flex-col`}
    >
      <header className="h-14 shrink-0 border-b border-[var(--j-border)] px-4 lg:px-7 flex items-center justify-between gap-4 bg-[var(--j-bg-sub)] backdrop-blur-2xl relative z-10">
        <div className="flex items-center gap-3">
          {onBackToSite && (
            <button
              type="button"
              onClick={onBackToSite}
              className="h-9 px-3 rounded-xl oten-glass text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:border-[var(--j-border-strong)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">OTen Website</span>
            </button>
          )}
          <img
            src="/assets/oten-logo.png"
            alt="OTen"
            className="w-8 h-8 object-contain shrink-0 dark:brightness-100 brightness-0 drop-shadow-[0_2px_12px_rgba(226,232,240,0.28)]"
          />
          <div className="flex items-center gap-2.5">
            <span className="font-display text-base font-semibold tracking-tight text-[var(--j-text)]">OTen</span>
            {onToggleSnow && (
              <button
                type="button"
                onClick={onToggleSnow}
                aria-pressed={snowEnabled}
                className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  snowEnabled
                    ? "bg-white text-black border-white"
                    : "bg-[var(--j-surface)] border-[var(--j-border)] text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:border-[var(--j-border-strong)]"
                }`}
              >
                <Snowflake className="w-3 h-3 shrink-0" />
                <span>Active Snow</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <a
            href="https://discord.gg/NwC38kt4mu"
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3 rounded-lg bg-[var(--j-surface)] border border-[var(--j-border)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:border-[var(--j-border-strong)] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
            </svg>
            <span className="hidden sm:inline">Discord</span>
          </a>
          <button
            type="button"
            onClick={() => setShowPricing(true)}
            className="h-9 px-3 rounded-lg bg-[var(--j-surface)] border border-[var(--j-border-strong)] text-xs font-semibold text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Crown className="w-3.5 h-3.5 text-white" />
            <span>Pricing</span>
          </button>
          {!embeddedDesktop && <PWAInstallButton />}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-10">
        <div className="w-full max-w-5xl rounded-3xl oten-glass-elevated overflow-hidden grid lg:grid-cols-12 items-stretch oten-slow-rise">
          {/* Sculptural Liquid Glass Visual Column (Desktop) */}
          <div className="hidden lg:flex lg:col-span-5 relative overflow-hidden border-e border-[var(--j-border)] bg-[#484b48] flex-col justify-between p-8">
            <img
              src={liquidChromeAuthImg}
              alt="Titanium liquid glass sculpture"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-75 scale-[1.03] oten-ambient-drift"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#3b3e3b]/60 via-[#484b48]/30 to-[#363936]/90" aria-hidden="true" />
            <div className="relative z-10 flex items-center gap-2.5">
              <img
                src="/assets/oten-logo.png"
                alt="OTen"
                className="w-8 h-8 object-contain drop-shadow-[0_0_16px_rgba(241,245,249,0.45)]"
              />
              <span className="font-display text-sm font-semibold tracking-tight text-white">OTen Studio</span>
            </div>
            <div className="relative z-10 space-y-3">
              <h2 className="font-display text-2xl font-semibold tracking-tight leading-snug oten-silver-text [text-wrap:balance]">
                Engineering intelligence in liquid titanium.
              </h2>
              <p className="text-xs text-neutral-300/85 leading-relaxed max-w-xs">
                Multilingual AI chat, semantic code indexing, full-stack generation, and architecture diagnostics in one unified workspace.
              </p>
              <div className="pt-2 text-[11px] text-neutral-400">
                Chat · OTEX Code · Architecture · Verification
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 p-6 sm:p-9 lg:p-10 space-y-6 flex flex-col justify-center">
          {pendingEmail ? (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h1 className="font-display text-lg font-semibold text-[var(--j-text)] tracking-tight">Check your email</h1>
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-[var(--j-text-dim)]">
                    <Mail className="w-3.5 h-3.5 text-[var(--j-accent-text)]" />
                    10m expiry
                  </span>
                </div>
                <p className="text-xs text-[var(--j-text-dim)] leading-relaxed">
                  Enter the 6-digit verification code sent to{" "}
                  <span className="font-medium text-[var(--j-text)]">{pendingEmail}</span>. Also check Spam/Junk if you
                  don&apos;t see it right away.
                </p>
              </div>

              {info && (
                <div className="rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface-active)] px-3.5 py-2.5 text-xs text-[var(--j-text)]">
                  {info}
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-red-500/30 bg-red-950/60 px-3.5 py-2.5 text-xs text-red-200">
                  {error}
                </div>
              )}

              <form onSubmit={handleVerifyCode} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--j-text-dim)]" htmlFor="auth-otp">
                    6-Digit Verification Code
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[var(--j-text-faint)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={6}
                      pattern="\d{6}"
                      value={verificationCode}
                      onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="000000"
                      className="w-full rounded-xl bg-[var(--j-bg)] border border-[var(--j-border)] pl-10 pr-3 py-3 text-center font-mono text-lg tracking-[0.4em] text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus:outline-none focus:border-[var(--j-accent)] transition-colors"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || verificationCode.length !== 6}
                  className="j-cta w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl px-4 bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-sm font-semibold hover:bg-[var(--j-accent-hover)] disabled:opacity-60"
                >
                  <span>{submitting ? "Verifying..." : "Verify & Continue"}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPendingEmail(null);
                    setVerificationCode("");
                    setError(null);
                    setInfo(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Change email</span>
                </button>

                <button
                  type="button"
                  disabled={resendCooldown > 0 || resending}
                  onClick={handleResendCode}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--j-accent-text)] hover:underline disabled:opacity-50 disabled:no-underline"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${resending ? "animate-spin" : ""}`} />
                  <span>
                    {resending
                      ? "Sending..."
                      : resendCooldown > 0
                        ? `Resend in ${resendCooldown}s`
                        : "Resend code"}
                  </span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/assets/oten-logo.png"
                    alt="OTen"
                    className="w-11 h-11 object-contain shrink-0 dark:brightness-100 brightness-0 drop-shadow-[0_4px_16px_rgba(226,232,240,0.28)]"
                  />
                  <div className="min-w-0 flex-1">
                    <h1 className="font-display text-lg font-semibold text-[var(--j-text)] tracking-tight">
                      {mode === "register" ? "Create your OTen account" : "Sign in to OTen"}
                    </h1>
                  </div>
                </div>
                <p className="text-xs text-[var(--j-text-dim)] leading-relaxed">
                  Create an account or sign in with Google, GitHub, or Discord to enter OTen directly.
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={anySocialLoading || submitting}
                  onClick={() => void handleGoogleSignIn()}
                  className="j-cta w-full h-11 inline-flex items-center justify-center gap-2.5 rounded-xl px-4 bg-white text-black text-sm font-semibold hover:bg-neutral-200 disabled:opacity-60"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.92h5.27c-.23 1.48-1.69 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.1 14.69 3.2 12.18 3.2 7.21 3.2 3.2 7.21 3.2 12.2s4.01 9 8.98 9c5.18 0 8.62-3.64 8.62-8.77 0-.59-.06-1.04-.15-1.33Z"
                    />
                  </svg>
                  <span>{googleSubmitting ? "Connecting Google..." : "Continue with Google"}</span>
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={anySocialLoading || submitting}
                    onClick={() => void handleThirdPartyOAuth("github")}
                    className="h-10 inline-flex items-center justify-center gap-2 rounded-xl px-3 bg-[var(--j-surface)] border border-[var(--j-border-strong)] text-xs font-semibold text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-60 transition-colors"
                  >
                    <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                    </svg>
                    <span>{oauthProviderLoading === "github" ? "Connecting..." : "GitHub"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={anySocialLoading || submitting}
                    onClick={() => void handleThirdPartyOAuth("discord")}
                    className="h-10 inline-flex items-center justify-center gap-2 rounded-xl px-3 bg-[var(--j-surface)] border border-[var(--j-border-strong)] text-xs font-semibold text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-60 transition-colors"
                  >
                    <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
                    </svg>
                    <span>{oauthProviderLoading === "discord" ? "Connecting..." : "Discord"}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3 text-[11px] text-[var(--j-text-faint)]">
                <div className="flex-1 h-px bg-[var(--j-border)]" />
                <span>or with email</span>
                <div className="flex-1 h-px bg-[var(--j-border)]" />
              </div>

              <div className="grid grid-cols-2 rounded-xl bg-[var(--j-bg)] p-1 border border-[var(--j-border)]">
                <button
                  type="button"
                  onClick={() => {
                    setMode("register");
                    setError(null);
                    setInfo(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                    mode === "register"
                      ? "bg-[var(--j-surface-active)] text-[var(--j-text)] border border-[var(--j-border-strong)]"
                      : "text-[var(--j-text-dim)] hover:text-[var(--j-text)] border border-transparent"
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                    setInfo(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                    mode === "login"
                      ? "bg-[var(--j-surface-active)] text-[var(--j-text)] border border-[var(--j-border-strong)]"
                      : "text-[var(--j-text-dim)] hover:text-[var(--j-text)] border border-transparent"
                  }`}
                >
                  Sign In
                </button>
              </div>

              {mode === "login" && !hasUsers && !error && (
                <div className="rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-bg)] px-3.5 py-2.5 text-xs text-[var(--j-text)] flex items-center justify-between gap-2 leading-relaxed">
                  <span>No email accounts exist on this instance yet. Sign in with Google, GitHub, Discord, or create an account.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("register");
                      setError(null);
                    }}
                    className="shrink-0 underline font-semibold text-white"
                  >
                    Create Account
                  </button>
                </div>
              )}

              {info && !pendingEmail && (
                <div className="rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface-active)] px-3.5 py-2.5 text-xs text-[var(--j-text)] flex items-center justify-between gap-2.5">
                  <span className="leading-relaxed">{info}</span>
                  {isDesktopWaitingOAuth && (
                    <button
                      type="button"
                      onClick={handleCancelDesktopOAuth}
                      className="shrink-0 px-2.5 py-1 rounded-lg border border-[var(--j-border-strong)] bg-[var(--j-bg)] text-[11px] font-semibold text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-red-500/30 bg-red-950/60 px-3.5 py-2.5 text-xs text-red-200 flex items-center justify-between gap-2">
                  <span>{error}</span>
                  {mode === "register" && /already exists/i.test(error) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("login");
                        setError(null);
                      }}
                      className="shrink-0 underline font-semibold text-red-100"
                    >
                      Sign In
                    </button>
                  )}
                  {mode === "login" && /no accounts exist|create account/i.test(error) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("register");
                        setError(null);
                      }}
                      className="shrink-0 underline font-semibold text-red-100"
                    >
                      Create Account
                    </button>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === "register" && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[var(--j-text-dim)]" htmlFor="auth-name">
                      Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[var(--j-text-faint)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={60}
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Your name"
                        className="w-full h-11 rounded-xl bg-[var(--j-bg)] border border-[var(--j-border)] pl-10 pr-3.5 text-sm text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus:outline-none focus:border-[var(--j-accent)] transition-colors"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--j-text-dim)]" htmlFor="auth-email">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[var(--j-text-faint)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full h-11 rounded-xl bg-[var(--j-bg)] border border-[var(--j-border)] pl-10 pr-3.5 text-sm text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus:outline-none focus:border-[var(--j-accent)] transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-[var(--j-text-dim)]" htmlFor="auth-password">
                      Password
                    </label>
                    {mode === "login" && (
                      <button
                        type="button"
                        disabled={resetSending || submitting}
                        onClick={async () => {
                          const targetEmail = email.trim();
                          setError(null);
                          setInfo(null);
                          if (!targetEmail || !targetEmail.includes("@")) {
                            setError("Enter your email address first, then click Forgot password.");
                            return;
                          }
                          setResetSending(true);
                          try {
                            await sendPasswordResetEmail(auth, targetEmail);
                            setInfo(`Password reset link sent to ${targetEmail}. Check your inbox and spam folder.`);
                          } catch (err: unknown) {
                            const message =
                              err instanceof Error ? err.message : "Could not send password reset email.";
                            setError(message.replace(/^Firebase:\s*/i, ""));
                          } finally {
                            setResetSending(false);
                          }
                        }}
                        className="text-[11px] font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:underline underline-offset-4 disabled:opacity-50 cursor-pointer"
                      >
                        {resetSending ? "Sending link..." : "Forgot password?"}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[var(--j-text-faint)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete={mode === "register" ? "new-password" : "current-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === "register" ? "At least 6 characters" : "Enter your password"}
                      className="w-full h-11 rounded-xl bg-[var(--j-bg)] border border-[var(--j-border)] pl-10 pr-10 text-sm text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus:outline-none focus:border-[var(--j-accent)] transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--j-text-faint)] hover:text-[var(--j-text)]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || anySocialLoading}
                  className="j-cta w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl px-4 bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-sm font-semibold hover:bg-[var(--j-accent-hover)] disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? mode === "register"
                        ? "Creating account..."
                        : "Signing in..."
                      : mode === "register"
                        ? "Create Account & Enter OTen"
                        : "Sign In"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </>
          )}

          <div className="pt-3 border-t border-[var(--j-border)] space-y-2 text-center">
            <div className="text-xs font-medium text-[var(--j-text-dim)]">Welcome To OTen</div>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
              {LEGAL_PAGES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setLegalPage(item.id);
                    setLegalOpen(true);
                  }}
                  className="text-[11px] text-[var(--j-text-faint)] hover:text-[var(--j-text)] transition-colors cursor-pointer"
                >
                  {item.shortLabel}
                </button>
              ))}
            </div>
          </div>
        </div>
        </div>
      </main>

      {showPricing && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPricing(false);
          }}
        >
          <div className="w-full max-w-5xl max-h-[90vh] rounded-2xl bg-[var(--j-bg)] border border-[var(--j-border-strong)] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--j-border)] bg-[var(--j-surface)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-[var(--j-text)]">
                <Crown className="w-4 h-4 text-white" />
                <span>OTen Plans &amp; Pricing</span>
              </div>
              <button
                type="button"
                onClick={() => setShowPricing(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center border border-[var(--j-border)] bg-[var(--j-bg)] text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                aria-label="Close pricing"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <PricingPanel
              isAuthenticated={false}
              onAuthPrompt={(nextMode) => {
                setShowPricing(false);
                setMode(nextMode);
              }}
            />
          </div>
        </div>
      )}
      <LegalModal open={legalOpen} initialPage={legalPage} onClose={() => setLegalOpen(false)} />
    </div>
  );
}
