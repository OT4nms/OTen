export function GmailIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M2 6.75V18a1.5 1.5 0 0 0 1.5 1.5h2.75v-8.1L2 8.2V6.75z" />
      <path fill="#34A853" d="M22 6.75V18a1.5 1.5 0 0 1-1.5 1.5h-2.75v-8.1L22 8.2V6.75z" />
      <path fill="#FBBC05" d="M17.75 11.4V5.95L20.1 4.2A1.5 1.5 0 0 1 22 5.4V6.75l-4.25 4.65z" />
      <path fill="#EA4335" d="M6.25 11.4 12 15.65l5.75-4.25V5.95L12 10.2 6.25 5.95v5.45z" />
      <path fill="#C5221F" d="M2 6.75V5.4a1.5 1.5 0 0 1 1.9-1.2l2.35 1.75v5.45L2 6.75z" />
    </svg>
  );
}

export function GoogleDriveIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#0066DA" d="M4.55 19.5 1.8 14.75l5.4-9.35 2.75 4.75-5.4 9.35z" />
      <path fill="#00AC47" d="M19.45 19.5H4.55l2.75-4.75h14.9l-2.75 4.75z" />
      <path fill="#EA4335" d="M19.45 19.5 22.2 14.75 19.45 10l-2.75 4.75 2.75 4.75z" />
      <path fill="#00832D" d="M4.55 19.5l2.75-4.75-2.75-4.75-2.75 4.75 2.75 4.75z" />
      <path fill="#2684FC" d="M12 5.4H6.5l5.5 9.35h5.5L12 5.4z" opacity="0.2" />
      <path fill="#FFBA00" d="M14.75 10.15 12 5.4l-2.75 4.75L12 14.75l2.75-4.6z" />
      <path fill="#FFBA00" d="M19.45 10 14.05 5.4H9.95l5.4 9.35H19.45L19.45 10z" />
    </svg>
  );
}

export function GitHubIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={`${className} text-[var(--j-text)]`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0 0 22 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

export function CanvaIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="oten-canva-grad" x1="15%" y1="10%" x2="85%" y2="90%">
          <stop offset="0%" stopColor="#00C4CC" />
          <stop offset="55%" stopColor="#3B6BF0" />
          <stop offset="100%" stopColor="#7D2AE8" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="10.2" fill="url(#oten-canva-grad)" />
      <path
        fill="#FFFFFF"
        d="M15.4 14.35c-.75 1.18-1.92 1.9-3.28 1.9-2.1 0-3.57-1.62-3.57-3.95 0-2.58 1.72-4.65 3.92-4.65 1.38 0 2.38.74 2.38 1.78 0 .74-.47 1.25-1.15 1.25-.48 0-.82-.25-.92-.68-.18.02-.34.1-.47.24-.82.86-1.37 2.15-1.37 3.38 0 1.03.52 1.7 1.35 1.7.72 0 1.36-.45 1.95-1.26.25-.34.72-.38 1.02-.1.28.27.32.72.14 1.39z"
      />
    </svg>
  );
}

export function SpotifyIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10.2" fill="#1DB954" />
      <path
        fill="#FFFFFF"
        d="M16.75 10.7c-2.75-1.63-7.28-1.78-9.9-.98a.82.82 0 0 1-.48-1.57c3.01-.91 8-.73 11.17 1.15a.82.82 0 0 1-.79 1.4zm-.1 2.48a.68.68 0 0 1-.94.23c-2.29-1.41-5.79-1.82-8.5-.99a.68.68 0 1 1-.4-1.3c3.1-.94 6.95-.49 9.61 1.14.32.19.42.61.23.92zm-.88 2.38a.55.55 0 0 1-.76.18c-2-1.22-4.53-1.5-7.5-.82a.55.55 0 0 1-.24-1.07c3.25-.74 6.04-.42 8.31.96.26.15.34.49.19.75z"
      />
    </svg>
  );
}

const COMING_SOON_PLUGINS = [
  {
    id: "gmail",
    name: "Gmail",
    desc: "Send emails with confirmation.",
    icon: GmailIcon,
  },
  {
    id: "drive",
    name: "Google Drive",
    desc: "Search and read Drive files.",
    icon: GoogleDriveIcon,
  },
  {
    id: "github",
    name: "GitHub",
    desc: "Browse repositories and project metadata.",
    icon: GitHubIcon,
  },
  {
    id: "canva",
    name: "Canva",
    desc: "Create editable designs, browse designs, and use Brand Templates.",
    icon: CanvaIcon,
  },
  {
    id: "spotify",
    name: "Spotify",
    desc: "Access your recently played tracks.",
    icon: SpotifyIcon,
  },
] as const;

export function PluginsSection({ embedded = false }: { embedded?: boolean }) {
  return (
    <div className={embedded ? "space-y-6" : "rounded-3xl oten-glass-elevated p-6 sm:p-7 space-y-6 oten-slow-rise"}>
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className={embedded ? "font-display text-xl font-bold tracking-tight oten-silver-text" : "font-display text-lg font-semibold oten-silver-text"}>
            Plugins &amp; Connected Apps
          </h2>
          <span className="text-xs text-[var(--j-text-faint)]">· Coming soon</span>
        </div>
        <p className="text-xs text-[var(--j-text-dim)] leading-relaxed">
          External app integrations are currently paused and will be available soon.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 gap-3.5">
        {COMING_SOON_PLUGINS.map((plugin) => {
          const Icon = plugin.icon;
          return (
            <div
              key={plugin.id}
              aria-disabled="true"
              className="rounded-2xl oten-glass oten-sheen p-4 flex flex-col gap-3.5 opacity-75"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--j-text)]">{plugin.name}</div>
                    <div className="text-[11px] text-[var(--j-text-dim)] truncate">{plugin.desc}</div>
                  </div>
                </div>
                <span className="text-[11px] text-[var(--j-text-faint)] shrink-0">
                  Soon
                </span>
              </div>

              <div className="mt-auto">
                <button
                  type="button"
                  disabled
                  className="h-8 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-sub)] text-xs font-medium text-[var(--j-text-faint)] cursor-not-allowed"
                >
                  Unavailable
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
