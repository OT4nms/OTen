/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Download, KeyRound, ShieldCheck } from 'lucide-react';
import { loadConfig, resetConfig, updateConfig } from '../core/config';
import { listNativeSources } from '../core/cppSources';
import {
  downloadLocalFile,
  runCryptoSelfTest,
  runUpdateSignatureCheck,
  SelfTestStep,
} from '../core/crypto';
import { loadLogs, verifyLogChain } from '../core/logger';
import {
  createBackup,
  generateRecoveryCodes,
  getAuthStatus,
  getRecoveryStatus,
  listBackups,
  verifyBackup,
} from '../core/securityCore';
import { ConfigSchema, LogLevel, MonitorCheckItem } from '../core/types';

// ---------------------------------------------------------------------------
// Security Monitor
// ---------------------------------------------------------------------------

export function MonitorView({
  posture,
  onRefresh,
}: {
  posture: MonitorCheckItem[];
  onRefresh: () => Promise<void>;
}) {
  const [selfTest, setSelfTest] = useState<SelfTestStep[] | null>(null);
  const [sigReport, setSigReport] = useState<{
    algorithm: string;
    validOk: boolean;
    tamperedRejected: boolean;
    fingerprint: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSelfTest = async () => {
    setBusy(true);
    try {
      const res = await runCryptoSelfTest();
      setSelfTest(res.steps);
    } finally {
      setBusy(false);
    }
  };

  const handleSigTest = async () => {
    setBusy(true);
    try {
      setSigReport(await runUpdateSignatureCheck());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 animate-oten-fade">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">Security Monitor</h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Passive read-only inspection. Never alters Windows security settings without explicit consent.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSigTest()}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-white/12 text-[#E4E4E7] hover:border-white/30 transition-colors whitespace-nowrap"
          >
            Verify Update Signature
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSelfTest()}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors whitespace-nowrap"
          >
            Run Crypto Self-Test
          </button>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="px-3.5 py-2 text-xs rounded-lg border border-white/12 text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors whitespace-nowrap"
          >
            Refresh
          </button>
        </div>
      </div>

      <div className="noir-panel rounded-xl divide-y divide-white/[0.06]">
        {posture.map((item) => (
          <div key={item.check} className="px-6 py-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#FAFAFA]">{item.check}</p>
              <p className="text-xs text-[#A1A1AA] mt-0.5">{item.detail}</p>
            </div>
            <span
              className={`font-mono text-xs shrink-0 ${
                item.state === 'OK'
                  ? 'text-[#FAFAFA]'
                  : item.state === 'WARN'
                    ? 'text-[#D4D4D8] underline underline-offset-4'
                    : 'text-[#71717A]'
              }`}
            >
              {item.state}
            </span>
          </div>
        ))}
      </div>

      {(selfTest || sigReport) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {selfTest && (
            <div className="noir-panel rounded-xl p-6 space-y-3">
              <h2 className="text-sm font-semibold text-[#FAFAFA]">Cryptographic Self-Test</h2>
              {selfTest.map((s) => (
                <div key={s.name} className="flex items-start justify-between gap-3 text-xs">
                  <div>
                    <p className="text-[#E4E4E7]">{s.name}</p>
                    <p className="text-[#71717A]">{s.detail}</p>
                  </div>
                  <span className="font-mono text-[#FAFAFA] shrink-0">{s.ok ? 'PASS' : 'FAIL'}</span>
                </div>
              ))}
            </div>
          )}

          {sigReport && (
            <div className="noir-panel rounded-xl p-6 space-y-3">
              <h2 className="text-sm font-semibold text-[#FAFAFA]">Signed Update Verification</h2>
              <p className="text-xs text-[#A1A1AA]">{sigReport.algorithm}</p>
              <p className="text-xs font-mono text-[#71717A]">Key FP: {sigReport.fingerprint}</p>
              <div className="pt-2 space-y-1.5 text-xs">
                <p className="text-[#FAFAFA]">
                  {sigReport.validOk ? 'PASS' : 'FAIL'} · Authentic manifest signature accepted
                </p>
                <p className="text-[#FAFAFA]">
                  {sigReport.tamperedRejected ? 'PASS' : 'FAIL'} · Modified version manifest rejected
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Backups & Recovery
// ---------------------------------------------------------------------------

export function BackupsView({
  onMutated,
  onRequestRestore,
  onRequestDeleteBackup,
  onRequestRegenRecovery,
  revealedCodes,
  onClearRevealedCodes,
}: {
  onMutated: (msg: string) => Promise<void>;
  onRequestRestore: (id: string) => void;
  onRequestDeleteBackup: (id: string) => void;
  onRequestRegenRecovery: () => void;
  revealedCodes: string[] | null;
  onClearRevealedCodes: () => void;
}) {
  const [label, setLabel] = useState('');
  const [verifyMsg, setVerifyMsg] = useState('');
  const backups = listBackups();
  const recovery = getRecoveryStatus();

  const handleCreate = async () => {
    const bak = await createBackup(label.trim() || 'manual');
    setLabel('');
    await onMutated(`Created backup snapshot ${bak.id}.`);
  };

  const handleVerify = async (id: string) => {
    const res = await verifyBackup(id);
    setVerifyMsg(
      res.ok
        ? `Verified ${id} — SHA-256 manifest matches.`
        : `Corrupted ${id} — checksum mismatch detected. Do not restore.`
    );
  };

  return (
    <div className="space-y-6 animate-oten-fade">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">Backup &amp; Recovery</h1>
        <p className="mt-1 text-sm text-[#A1A1AA]">
          Encrypted snapshots with automatic pre-restore safety copies and single-use recovery codes.
        </p>
      </div>

      {/* Create Backup */}
      <div className="noir-panel rounded-xl p-6 flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Snapshot label (e.g. weekly-safe)"
          className="noir-input flex-1 rounded-lg px-3.5 py-2.5 text-sm"
        />
        <button
          type="button"
          onClick={() => void handleCreate()}
          className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors whitespace-nowrap"
        >
          Create Encrypted Snapshot
        </button>
      </div>

      {verifyMsg && (
        <div className="rounded-lg border border-white/15 bg-white/[0.03] px-4 py-3 text-xs text-[#FAFAFA]">
          {verifyMsg}
        </div>
      )}

      {/* Backup Table */}
      <div className="noir-panel rounded-xl p-6">
        <h2 className="text-sm font-semibold text-[#FAFAFA] mb-4">
          Saved Snapshots ({backups.length})
        </h2>
        {backups.length === 0 ? (
          <p className="text-xs text-[#71717A] py-6">No backups recorded yet.</p>
        ) : (
          <div className="divide-y divide-white/[0.06] overflow-x-auto">
            {backups.map((b) => (
              <div key={b.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#FAFAFA] font-mono truncate">{b.id}</p>
                  <p className="text-xs text-[#71717A] mt-0.5 tabular-nums">
                    {b.label} · {b.vaultCount} projects · {b.fileCount} files · {b.createdAt.slice(0, 19)}Z
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleVerify(b.id)}
                    className="px-2.5 py-1.5 text-xs rounded-md border border-white/12 text-[#D4D4D8] hover:border-white/30"
                  >
                    Verify
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestRestore(b.id)}
                    className="px-2.5 py-1.5 text-xs rounded-md border border-white/12 text-[#FAFAFA] hover:border-white/35"
                  >
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadLocalFile(`${b.id}.otenbak`, b.snapshotJson, 'application/json')}
                    className="p-1.5 text-[#A1A1AA] hover:text-[#FAFAFA]"
                    aria-label={`Export ${b.id}`}
                  >
                    <Download className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteBackup(b.id)}
                    className="px-2.5 py-1.5 text-xs text-[#71717A] hover:text-[#FAFAFA]"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recovery Codes */}
      <div className="noir-panel rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <KeyRound className="h-5 w-5 text-[#FAFAFA] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-[#FAFAFA]">Single-Use Recovery Codes</h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                {recovery.configured
                  ? `${recovery.remaining} of ${recovery.total} recovery codes unused.`
                  : 'Generate 8 one-time recovery codes to unlock your account if you forget your passphrase.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestRegenRecovery}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-white/15 text-[#FAFAFA] hover:border-white/35 transition-colors whitespace-nowrap shrink-0"
          >
            {recovery.configured ? 'Regenerate Codes' : 'Generate Codes'}
          </button>
        </div>

        {revealedCodes && (
          <div className="bg-[#08080A] border border-white/15 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-[#FAFAFA]">
                Shown once — save these offline immediately.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadLocalFile(
                      'oten-recovery-codes.txt',
                      revealedCodes.map((c, i) => `${i + 1}. ${c}`).join('\n'),
                      'text/plain'
                    )
                  }
                  className="text-xs text-[#D4D4D8] hover:text-white underline underline-offset-4"
                >
                  Download
                </button>
                <button
                  type="button"
                  onClick={onClearRevealedCodes}
                  className="text-xs text-[#71717A] hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 font-mono text-sm text-[#FAFAFA]">
              {revealedCodes.map((c) => (
                <div key={c} className="bg-[#111115] border border-white/10 rounded-lg px-3 py-2 text-center tracking-wider">
                  {c}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Audit Log
// ---------------------------------------------------------------------------

export function AuditView() {
  const [filter, setFilter] = useState<'ALL' | LogLevel>('ALL');
  const [chainMsg, setChainMsg] = useState('');
  const logs = loadLogs().slice().reverse();
  const visible = filter === 'ALL' ? logs : logs.filter((l) => l.level === filter);

  const handleVerify = async () => {
    const res = await verifyLogChain();
    setChainMsg(res.valid ? `Chain verified · ${res.checkedCount} event(s)` : res.reason);
  };

  return (
    <div className="space-y-6 animate-oten-fade">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">Audit Log</h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Append-only SHA-256 hash-chained events with automatic secret redaction.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleVerify()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors whitespace-nowrap"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Verify Chain
          </button>
          <button
            type="button"
            onClick={() =>
              downloadLocalFile('oten-audit-log.json', JSON.stringify(loadLogs(), null, 2), 'application/json')
            }
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-white/12 text-[#E4E4E7] hover:border-white/30 transition-colors whitespace-nowrap"
          >
            Export JSON
          </button>
        </div>
      </div>

      {chainMsg && (
        <div className="rounded-lg border border-white/15 bg-white/[0.03] px-4 py-3 text-xs text-[#FAFAFA]">
          {chainMsg}
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-[#101013] border border-white/8 rounded-lg w-fit">
        {(['ALL', LogLevel.Security, LogLevel.Info, LogLevel.Warn, LogLevel.Error] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filter === tab ? 'bg-[#FAFAFA] text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="noir-panel rounded-xl divide-y divide-white/[0.06] overflow-x-auto">
        {visible.length === 0 ? (
          <p className="p-8 text-xs text-[#71717A] text-center">No matching audit entries.</p>
        ) : (
          visible.slice(0, 80).map((e) => (
            <div key={e.seq} className="px-5 py-3 flex items-start justify-between gap-4 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-mono text-[#FAFAFA]">
                  <span className="text-[#71717A]">#{String(e.seq).padStart(3, '0')}</span>
                  <span>{e.module}</span>
                  <span className="text-[#71717A]">·</span>
                  <span>{e.action}</span>
                </div>
                <p className="text-[#A1A1AA] mt-0.5">{e.detail}</p>
              </div>
              <div className="text-right shrink-0 font-mono text-[11px] text-[#71717A] tabular-nums">
                <div>{e.level}</div>
                <div>{e.timestamp.slice(11, 19)}Z</div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function SettingsView({
  onMutated,
  onRequestFactoryReset,
  onRequestReset2FA,
}: {
  onMutated: (msg: string) => Promise<void>;
  onRequestFactoryReset: () => void;
  onRequestReset2FA?: () => void;
}) {
  const [cfg, setCfg] = useState<ConfigSchema>(() => loadConfig());
  const localAuth = getAuthStatus();
  const activeUsername = localAuth.accountName || 'Owner';

  const toggleBool = async (key: keyof ConfigSchema) => {
    const val = !cfg[key];
    setCfg(await updateConfig(key, val as never));
    await onMutated('Setting auto-saved.');
  };

  const boolSettings: Array<{ key: keyof ConfigSchema; label: string; desc: string }> = [
    { key: 'require_confirm_destructive', label: 'Require CONFIRM modal', desc: 'Guard deletions and resets with typed CONFIRM.' },
    { key: 'verify_integrity_on_read', label: 'Verify integrity on read', desc: 'Recompute SHA-256 hash before decrypting files.' },
    { key: 'offline_mode_enforced', label: 'Enforce offline mode', desc: 'Zero outbound calls during normal operation.' },
    { key: 'dpapi_key_wrapping', label: 'Windows DPAPI wrapping (native)', desc: 'Bind local key envelope to Windows user profile.' },
    { key: 'update_require_signature', label: 'Require signed updates', desc: 'Verify detached Ed25519 signature before updates.' },
  ];

  return (
    <div className="space-y-6 animate-oten-fade">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">Settings</h1>
        <p className="mt-1 text-sm text-[#A1A1AA]">
          All changes are auto-saved locally. Manage your account, 2FA, and security policies.
        </p>
      </div>

      {/* Account & 2FA */}
      <div className="noir-panel rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-[#FAFAFA]">Account</h2>
          <p className="text-xs text-[#A1A1AA] mt-1">
            Signed in as <span className="font-mono text-[#FAFAFA]">{activeUsername}</span>
          </p>
        </div>

        <div className="pt-4 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[#FAFAFA]">Two-Factor Authentication (2FA)</p>
            <p className="text-xs text-[#71717A] mt-0.5">
              Permanently locked on your account (blocks unverified users &amp; new-device QR bypass).
            </p>
          </div>
          {onRequestReset2FA && (
            <button
              type="button"
              onClick={onRequestReset2FA}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-white/15 text-[#FAFAFA] hover:border-white/35 transition-colors whitespace-nowrap shrink-0"
            >
              Re-link Device Key
            </button>
          )}
        </div>
      </div>

      <div className="noir-panel rounded-xl divide-y divide-white/[0.06]">
        <div className="px-6 py-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#FAFAFA]">Auto-Lock Timeout</p>
            <p className="text-xs text-[#71717A]">Minutes of inactivity before wiping master key from RAM.</p>
          </div>
          <select
            value={cfg.autolock_minutes}
            onChange={(e) => {
              void updateConfig('autolock_minutes', Number(e.target.value)).then(setCfg);
            }}
            className="noir-input rounded-lg px-3 py-1.5 text-sm font-mono tabular-nums"
          >
            {[1, 5, 10, 15, 30, 60].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </div>

        {boolSettings.map((s) => (
          <div key={s.key} className="px-6 py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#FAFAFA]">{s.label}</p>
              <p className="text-xs text-[#71717A]">{s.desc}</p>
            </div>
            <button
              type="button"
              onClick={() => void toggleBool(s.key)}
              className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                cfg[s.key] ? 'bg-[#FAFAFA]' : 'bg-white/15'
              }`}
              aria-pressed={Boolean(cfg[s.key])}
              aria-label={s.label}
            >
              <div
                className={`h-5 w-5 rounded-full transition-transform ${
                  cfg[s.key] ? 'translate-x-5 bg-[#09090B]' : 'translate-x-0 bg-[#A1A1AA]'
                }`}
              />
            </button>
          </div>
        ))}
      </div>

      <div className="noir-panel rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#FAFAFA]">Reset &amp; Cleanup</p>
          <p className="text-xs text-[#71717A] mt-0.5">
            Restore default policies or wipe all local browser demo data cleanly.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void resetConfig().then(setCfg)}
            className="px-3.5 py-2 text-xs rounded-lg border border-white/12 text-[#D4D4D8] hover:border-white/30"
          >
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={onRequestFactoryReset}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-white/25 text-[#FAFAFA] hover:bg-white/10"
          >
            Factory Reset
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Native Windows C++20 + Qt 6 Package
// ---------------------------------------------------------------------------

export function NativeView() {
  const files = listNativeSources();

  const handleExportBundle = () => {
    const bundle = files
      .map((f) => `/* ===== oten-cpp/${f.path} ===== */\n${f.content}`)
      .join('\n\n');
    downloadLocalFile('OTen-Windows-Cpp20-Qt6.txt', bundle, 'text/plain;charset=utf-8');
  };

  const handleExportInstallerPs1 = () => {
    const lines: string[] = [
      '# OTen Offline Windows Repository Unpacker',
      'param([string]$TargetDir = "$PWD\\oten-cpp")',
      '$ErrorActionPreference = "Stop"',
      'New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null',
      '$base = (Resolve-Path -LiteralPath $TargetDir).Path',
      'function Write-OTenFile([string]$RelPath, [string]$B64) {',
      '  $full = [IO.Path]::GetFullPath((Join-Path $base $RelPath))',
      '  if (-not $full.StartsWith($base + [IO.Path]::DirectorySeparatorChar)) { throw "Invalid path: $RelPath" }',
      '  $parent = Split-Path -Parent $full',
      '  if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }',
      '  [IO.File]::WriteAllBytes($full, [Convert]::FromBase64String($B64))',
      '}',
    ];
    for (const f of files) {
      const bytes = new TextEncoder().encode(f.content);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      const b64 = btoa(bin);
      const winPath = f.path.replace(/\//g, '\\').replace(/'/g, "''");
      lines.push(`Write-OTenFile '${winPath}' '${b64}'`);
    }
    lines.push('Write-Host "[OK] Unpacked all OTen C++20 + Qt 6 files into: $base"');
    lines.push('Write-Host "Next steps:"');
    lines.push('Write-Host "  cd `"$base`""');
    lines.push('Write-Host "  .\\scripts\\setup_oten_windows.ps1"');
    downloadLocalFile('install-oten.ps1', lines.join('\r\n'), 'text/plain;charset=utf-8');
  };

  const handleDownloadQuickLauncher = () => {
    const appUrl = window.location.origin;
    const cmdContent = [
      '@echo off',
      `set "OTEN_URL=${appUrl}"`,
      'where msedge >nul 2>nul',
      'if %ERRORLEVEL% EQU 0 (',
      '  start "" msedge --app="%OTEN_URL%" --window-size=1280,820',
      '  exit /b 0',
      ')',
      'start "" chrome --app="%OTEN_URL%" --window-size=1280,820',
    ].join('\r\n');
    const cmdB64 = btoa(cmdContent);
    const ps1 = [
      '# Instant OTen Windows Terminal Launcher (no C++, no Visual Studio, no Qt)',
      '$ErrorActionPreference = "Stop"',
      '$dir = "C:\\oten"',
      'New-Item -ItemType Directory -Force -Path $dir | Out-Null',
      `[IO.File]::WriteAllBytes((Join-Path $dir "oten.cmd"), [Convert]::FromBase64String("${cmdB64}"))`,
      '$cur = [Environment]::GetEnvironmentVariable("Path", "User")',
      '$parts = if ([string]::IsNullOrWhiteSpace($cur)) { @() } else { $cur -split ";" }',
      'if ($parts -notcontains $dir) {',
      '  $ok = Read-Host "Add C:\\oten to your USER PATH so typing oten works everywhere? Type CONFIRM"',
      '  if ($ok -eq "CONFIRM") {',
      '    [Environment]::SetEnvironmentVariable("Path", (($parts + $dir) -join ";"), "User")',
      '  }',
      '}',
      'Write-Host "[OK] Ready! Open a new Windows Terminal or CMD and type: oten"',
    ].join('\r\n');
    downloadLocalFile('setup-quick-oten.ps1', ps1, 'text/plain;charset=utf-8');
  };

  return (
    <div className="space-y-6 animate-oten-fade">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">Windows Build (OTen.exe)</h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Run <span className="font-mono text-[#FAFAFA]">oten</span> from Windows Terminal using the instant launcher below, or compile the native C++20 + Qt 6 source.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={handleDownloadQuickLauncher}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Quick Setup (10s)
          </button>
          <button
            type="button"
            onClick={handleExportInstallerPs1}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-white/15 text-[#E4E4E7] hover:border-white/35 transition-colors whitespace-nowrap"
          >
            C++20 Source Installer
          </button>
          <button
            type="button"
            onClick={handleExportBundle}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-white/12 text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors whitespace-nowrap"
          >
            Export Text
          </button>
        </div>
      </div>

      <div className="noir-panel rounded-xl p-5 space-y-2 text-xs">
        <p className="text-[#FAFAFA] font-medium">Easiest way (no Visual Studio, no CMake, no Qt 6)</p>
        <p className="text-[#A1A1AA]">
          Click <span className="text-[#FAFAFA]">Quick Setup (10s)</span>, then run it once in PowerShell. Typing <span className="font-mono text-[#FAFAFA]">oten</span> in any new Windows Terminal or CMD will open OTen as a standalone window.
        </p>
        <pre className="bg-[#08080A] border border-white/10 rounded-lg p-3.5 font-mono text-[#D4D4D8] overflow-x-auto">{`cd "$env:USERPROFILE\\Downloads"\npowershell -ExecutionPolicy Bypass -File .\\setup-quick-oten.ps1`}</pre>
      </div>
    </div>
  );
}

export { generateRecoveryCodes };
