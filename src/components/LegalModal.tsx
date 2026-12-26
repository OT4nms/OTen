import { FormEvent, useEffect, useState } from "react";
import {
  Bot,
  Check,
  Cookie,
  Copy,
  FileText,
  Mail,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api/client";

export type LegalPageId =
  | "privacy"
  | "terms"
  | "cookies"
  | "ai-disclaimer"
  | "data-deletion"
  | "contact";

interface LegalModalProps {
  open: boolean;
  initialPage?: LegalPageId;
  onClose: () => void;
}

const LAST_UPDATED = "December 2026";
export const SUPPORT_EMAIL = "support.otenai@gmail.com";

export const LEGAL_PAGES: Array<{
  id: LegalPageId;
  label: string;
  shortLabel: string;
  icon: typeof ShieldCheck;
}> = [
  { id: "privacy", label: "Privacy Policy", shortLabel: "Privacy", icon: ShieldCheck },
  { id: "terms", label: "Terms of Service", shortLabel: "Terms", icon: FileText },
  { id: "cookies", label: "Cookie Policy", shortLabel: "Cookies", icon: Cookie },
  { id: "ai-disclaimer", label: "AI Disclaimer", shortLabel: "AI Disclaimer", icon: Bot },
  { id: "data-deletion", label: "Data Deletion Policy", shortLabel: "Data Deletion", icon: Trash2 },
  { id: "contact", label: "Contact / Support", shortLabel: "Contact", icon: Mail },
];

export function LegalModal({ open, initialPage = "privacy", onClose }: LegalModalProps) {
  const [page, setPage] = useState<LegalPageId>(initialPage);

  // In-app support form state
  const [senderName, setSenderName] = useState("");
  const [senderEmail, setSenderEmail] = useState("");
  const [subject, setSubject] = useState("General Support");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState("");
  const [sentTicketId, setSentTicketId] = useState<number | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    if (open) {
      setPage(initialPage);
      setFormError("");
    }
  }, [open, initialPage]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmitSupport = async (e: FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSentTicketId(null);
    if (senderName.trim().length < 2) {
      setFormError("Please enter your name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail.trim())) {
      setFormError("Please enter a valid email address.");
      return;
    }
    if (message.trim().length < 5) {
      setFormError("Please enter a message (at least 5 characters).");
      return;
    }

    setSending(true);
    try {
      const res = await api.submitSupportMessage({
        name: senderName.trim(),
        email: senderEmail.trim(),
        subject: subject.trim() || "General Support",
        message: message.trim(),
      });
      setSentTicketId(res.id);
      setMessage("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted browser contexts.
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] rounded-2xl bg-[var(--j-bg)] border border-[var(--j-border-strong)] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--j-border)] bg-[var(--j-surface)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[var(--j-text)] shrink-0" />
            <span className="font-display text-sm font-semibold text-[var(--j-text)] truncate">
              OTen Legal &amp; Support
            </span>
            <span className="hidden sm:inline text-[11px] text-[var(--j-text-faint)]">
              · Updated {LAST_UPDATED}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal dialog"
            className="w-8 h-8 rounded-lg flex items-center justify-center border border-[var(--j-border)] bg-[var(--j-bg)] text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Sidebar */}
          <nav className="md:w-56 shrink-0 border-b md:border-b-0 md:border-e border-[var(--j-border)] bg-[var(--j-surface)]/50 p-2.5 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto">
            {LEGAL_PAGES.map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPage(item.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap text-left cursor-pointer ${
                    active
                      ? "bg-[var(--j-surface-active)] text-[var(--j-text)] border border-[var(--j-border-strong)]"
                      : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)] hover:text-[var(--j-text)] border border-transparent"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-xs leading-relaxed text-[var(--j-text-dim)]">
            {page === "privacy" && (
              <>
                <div>
                  <h2 className="text-lg font-semibold text-[var(--j-text)]">Privacy Policy</h2>
                  <p className="text-[11px] text-[var(--j-text-faint)] mt-0.5">Last updated: {LAST_UPDATED}</p>
                </div>
                <Section title="1. What We Collect">
                  We collect only the information needed to run your OTen account: your name, email address,
                  encrypted/hashed authentication credentials (or Google Sign-In identifier), your conversations,
                  messages, uploaded files, and personal preferences.
                </Section>
                <Section title="2. Private by Default">
                  Your account has no public profile. Conversations, messages, and uploaded files are isolated
                  strictly to your account and are never shared with other users.
                </Section>
                <Section title="3. AI Privacy & Training">
                  We do not use your private conversations to train OTen models. Prompts are sent through our
                  protected backend server solely to generate your requested response. Server API keys and internal
                  system instructions are never exposed to your browser.
                </Section>
                <Section title="4. Security Measures">
                  We protect accounts using HTTPS transport security, salted scrypt password hashing, expiring
                  server-side sessions, rate limiting, brute-force lockouts, CSRF protection, parameterized database
                  queries, safe output rendering, and restricted file upload validation.
                </Section>
                <Section title="5. Your Controls">
                  You can export your data as JSON, sign out other devices, configure automatic retention cleanup,
                  enable 24-hour temporary uploads, clear activity logs, delete chats/files, or permanently delete
                  your account from Settings → Privacy &amp; Data. For privacy questions, email{" "}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="text-[var(--j-text)] underline underline-offset-2 hover:text-white"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  .
                </Section>
              </>
            )}

            {page === "terms" && (
              <>
                <div>
                  <h2 className="text-lg font-semibold text-[var(--j-text)]">Terms of Service</h2>
                  <p className="text-[11px] text-[var(--j-text-faint)] mt-0.5">Last updated: {LAST_UPDATED}</p>
                </div>
                <Section title="1. Acceptable Use">
                  By using OTen, you agree to use the service lawfully and responsibly. You must not attempt to
                  bypass security controls, probe other users&apos; data, upload malicious executables, automate
                  abusive traffic, or use OTen for illegal activities, harassment, phishing, or unauthorized access.
                </Section>
                <Section title="2. Accounts & Responsibility">
                  You are responsible for maintaining the confidentiality of your sign-in credentials and for all
                  activity performed under your account. Use a strong password or Google Sign-In with two-factor
                  authentication enabled.
                </Section>
                <Section title="3. Service Availability & Features">
                  OTen may update, suspend, or introduce features (including OTen Pro when launched) at any time.
                  Abusive accounts may be suspended to protect the platform and other users.
                </Section>
                <Section title="4. Ownership of Your Content">
                  You retain ownership of the prompts, documents, and files you submit to OTen. You grant us only
                  the limited right to process them through our servers to deliver the features you request.
                </Section>
                <Section title="5. Limitation of Liability">
                  OTen is provided &ldquo;as is&rdquo; without warranties of uninterrupted availability or error-free
                  output. Always verify critical information independently before relying on it.
                </Section>
              </>
            )}

            {page === "cookies" && (
              <>
                <div>
                  <h2 className="text-lg font-semibold text-[var(--j-text)]">Cookie Policy</h2>
                  <p className="text-[11px] text-[var(--j-text-faint)] mt-0.5">Last updated: {LAST_UPDATED}</p>
                </div>
                <Section title="1. Essential Authentication &amp; Security Cookies">
                  OTen sets strictly necessary cookies so you stay signed in across page refreshes and browser restarts
                  and to protect API requests against cross-site request forgery (CSRF). These essential cookies cannot
                  be disabled while signed in, even if you reject optional cookies.
                </Section>
                <Section title="2. Optional Preference &amp; Local Cache Storage">
                  With your permission, OTen stores optional browser preferences such as composer message drafts,
                  ambient snow toggle state, and encrypted/user-scoped local workspace snapshots for faster offline
                  recovery. Rejecting optional cookies disables these optional caches immediately without affecting
                  your login session.
                </Section>
                <Section title="3. Authentication Session Cookie Details">
                  Our session cookie is marked <span className="font-mono text-[var(--j-text)]">HttpOnly</span>,{" "}
                  <span className="font-mono text-[var(--j-text)]">Secure</span> (on HTTPS), and{" "}
                  <span className="font-mono text-[var(--j-text)]">SameSite</span>-protected so client-side scripts
                  cannot read your session identifier. Active sessions use a rolling 30-day expiration window and
                  terminate immediately when you sign out or revoke sessions.
                </Section>
                <Section title="4. No Advertising Trackers">
                  OTen does not sell personal data or deploy third-party advertising or cross-site tracking cookies.
                </Section>
                <Section title="5. Changing Your Consent Anytime">
                  You can review or change your cookie consent choice between{" "}
                  <span className="font-medium text-[var(--j-text)]">Essential Only</span> and{" "}
                  <span className="font-medium text-[var(--j-text)]">Accept All</span> anytime in{" "}
                  <span className="font-medium text-[var(--j-text)]">Settings → Privacy &amp; Data</span>.
                </Section>
              </>
            )}

            {page === "ai-disclaimer" && (
              <>
                <div>
                  <h2 className="text-lg font-semibold text-[var(--j-text)]">AI Disclaimer</h2>
                  <p className="text-[11px] text-[var(--j-text-faint)] mt-0.5">Last updated: {LAST_UPDATED}</p>
                </div>
                <Section title="1. AI-Generated Responses">
                  Responses in OTen are generated automatically by artificial intelligence models. Although OTen aims
                  to be accurate and helpful, AI outputs can occasionally contain mistakes, outdated details, or
                  incomplete context.
                </Section>
                <Section title="2. Not Professional Advice">
                  OTen is an educational and productivity assistant. It does not provide licensed medical, legal,
                  financial, or emergency advice. Always consult qualified professionals for high-stakes decisions.
                </Section>
                <Section title="3. Verify Important Facts">
                  Before acting on code, technical guidance, research summaries, or links generated by OTen, review
                  and verify them yourself—especially in security, production software, or academic contexts.
                </Section>
                <Section title="4. No Confidential Secrets">
                  Please avoid pasting banking details, government ID numbers, passwords, or private API keys into
                  chat prompts.
                </Section>
              </>
            )}

            {page === "data-deletion" && (
              <>
                <div>
                  <h2 className="text-lg font-semibold text-[var(--j-text)]">Data Deletion Policy</h2>
                  <p className="text-[11px] text-[var(--j-text-faint)] mt-0.5">Last updated: {LAST_UPDATED}</p>
                </div>
                <Section title="1. Instant Self-Service Controls">
                  You can delete your own data anytime inside{" "}
                  <span className="text-[var(--j-text)] font-medium">Settings → Privacy &amp; Data</span>:
                  <ul className="list-disc ps-5 mt-2 space-y-1">
                    <li>Clear your personal activity logs</li>
                    <li>Delete all saved conversations and messages</li>
                    <li>Delete all uploaded files and images from storage</li>
                    <li>Enable automatic cleanup (7, 30, or 90 days) or 24-hour temporary file uploads</li>
                    <li>Permanently delete your entire account</li>
                  </ul>
                </Section>
                <Section title="2. What Happens When You Delete Your Account">
                  Confirming account deletion permanently removes your profile, sessions, settings, conversations,
                  messages, uploaded files, OTEX Code projects, and activity logs from our server database immediately.
                </Section>
                <Section title="3. Export Before Deleting">
                  Deletion is irreversible. Before deleting chats, files, or your account, use the{" "}
                  <span className="text-[var(--j-text)] font-medium">Export JSON</span> button to save a local copy
                  of your workspace.
                </Section>
                <Section title="4. Deletion Requests">
                  If you cannot sign in to delete your data directly, email{" "}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="text-[var(--j-text)] underline underline-offset-2 hover:text-white"
                  >
                    {SUPPORT_EMAIL}
                  </a>{" "}
                  or submit a request through the{" "}
                  <button
                    type="button"
                    onClick={() => setPage("contact")}
                    className="text-[var(--j-text)] underline underline-offset-2 hover:text-white cursor-pointer"
                  >
                    Contact / Support form
                  </button>{" "}
                  with the email linked to your account.
                </Section>
              </>
            )}

            {page === "contact" && (
              <>
                <div>
                  <h2 className="text-lg font-semibold text-[var(--j-text)]">Contact &amp; Support</h2>
                  <p className="text-[11px] text-[var(--j-text-faint)] mt-0.5">
                    Email us directly or send a message using the form below.
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] flex items-center justify-center shrink-0">
                      <Mail className="w-4 h-4 text-[var(--j-text)]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] text-[var(--j-text-faint)]">Official Support Email</div>
                      <a
                        href={`mailto:${SUPPORT_EMAIL}`}
                        className="text-xs font-mono font-semibold text-[var(--j-text)] hover:underline break-all"
                      >
                        {SUPPORT_EMAIL}
                      </a>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyEmail()}
                      className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-[11px] font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
                    >
                      {copiedEmail ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedEmail ? "Copied" : "Copy"}</span>
                    </button>
                    <a
                      href={`mailto:${SUPPORT_EMAIL}`}
                      className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-[var(--j-border-strong)] bg-[var(--j-bg)] text-[11px] font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Open Email</span>
                    </a>
                  </div>
                </div>

                {sentTicketId !== null && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>
                      Message received! Reference <span className="font-mono font-semibold">#{sentTicketId}</span>.
                    </span>
                  </div>
                )}

                <form onSubmit={handleSubmitSupport} className="space-y-3 rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[var(--j-text-dim)]">Your Name</label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        placeholder="Your name"
                        className="w-full h-9 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] px-3 text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus-visible:outline-none focus-visible:border-[var(--j-border-strong)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[var(--j-text-dim)]">Reply Email</label>
                      <input
                        type="email"
                        required
                        maxLength={160}
                        value={senderEmail}
                        onChange={(e) => setSenderEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full h-9 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] px-3 text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus-visible:outline-none focus-visible:border-[var(--j-border-strong)]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[var(--j-text-dim)]">Topic</label>
                    <select
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] px-3 text-xs text-[var(--j-text)] focus-visible:outline-none focus-visible:border-[var(--j-border-strong)]"
                    >
                      <option value="General Support">General Support</option>
                      <option value="Account & Sign-In">Account &amp; Sign-In</option>
                      <option value="Privacy & Data Deletion">Privacy &amp; Data Deletion</option>
                      <option value="Security Report">Security Report</option>
                      <option value="Feedback / Bug Report">Feedback / Bug Report</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[var(--j-text-dim)]">Message</label>
                    <textarea
                      required
                      rows={4}
                      maxLength={2000}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Describe how we can help..."
                      className="w-full rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] px-3 py-2 text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus-visible:outline-none focus-visible:border-[var(--j-border-strong)] resize-y"
                    />
                  </div>

                  {formError && <p className="text-xs text-rose-400">{formError}</p>}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-[var(--j-text-faint)]">
                      Never include your account password in support messages.
                    </span>
                    <button
                      type="submit"
                      disabled={sending}
                      className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg bg-white text-black text-xs font-semibold hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{sending ? "Sending..." : "Send Message"}</span>
                    </button>
                  </div>
                </form>

                <Section title="Built in Morocco">
                  Every message submitted here goes straight into the private OTen Support Inbox for review by the
                  developer.
                </Section>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h3 className="text-xs font-semibold text-[var(--j-text)]">{title}</h3>
      <div className="text-xs text-[var(--j-text-dim)] leading-relaxed">{children}</div>
    </div>
  );
}
