/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Terminal } from 'lucide-react';

interface LauncherStageProps {
  onLaunch: () => void;
}

export function LauncherStage({ onLaunch }: LauncherStageProps) {
  const [command, setCommand] = useState('oten');
  const [error, setError] = useState('');
  const [launching, setLaunching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const triggerLaunch = () => {
    const clean = command.trim().toLowerCase();
    if (clean !== 'oten' && clean !== 'oten.exe') {
      setError(`Command '${command.trim() || ''}' not recognized. Type "oten" to launch the application.`);
      return;
    }
    setError('');
    setLaunching(true);
    window.setTimeout(() => {
      onLaunch();
    }, 620);
  };

  return (
    <div className="noir-backdrop flex-1 min-h-full w-full flex flex-col items-center justify-center px-6 py-10">
      <div className="w-full max-w-xl animate-oten-enter">
        <div className="mb-8 text-center">
          <div className="inline-flex items-center gap-2 text-xs text-[#A1A1AA] tracking-wide mb-3">
            <span>Windows Desktop Launcher</span>
            <span aria-hidden="true">·</span>
            <span>Offline First</span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-[#FAFAFA]">
            OTen
          </h1>
          <p className="mt-3 text-sm text-[#A1A1AA] max-w-md mx-auto leading-relaxed">
            Type <span className="font-mono text-[#FAFAFA]">oten</span> in the launcher prompt below to open the standalone encrypted workspace.
          </p>
        </div>

        <div className="noir-surface rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/8">
            <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
              <Terminal className="h-3.5 w-3.5 text-[#FAFAFA]" />
              <span>Windows Terminal</span>
            </div>
            <span className="font-mono text-[11px] text-[#71717A]">C:\Users\Owner</span>
          </div>

          <div className="px-5 py-6">
            <div className="flex items-center gap-3 bg-[#09090B] border border-white/12 rounded-xl px-4 py-3.5 focus-within:border-white/40 transition-colors">
              <span className="font-mono text-sm text-[#71717A] select-none shrink-0">PS C:\&gt;</span>
              <input
                ref={inputRef}
                type="text"
                value={command}
                onChange={(e) => {
                  setCommand(e.target.value);
                  if (error) setError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !launching) triggerLaunch();
                }}
                disabled={launching}
                spellCheck={false}
                autoComplete="off"
                aria-label="Terminal launcher command"
                className="flex-1 bg-transparent text-[#FAFAFA] font-mono text-sm outline-none border-none"
              />
              <button
                type="button"
                disabled={launching}
                onClick={triggerLaunch}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FAFAFA] text-[#09090B] px-3.5 py-1.5 text-xs font-semibold hover:bg-[#E4E4E7] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {launching ? 'Opening' : 'Launch'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {error && <p className="mt-3 text-xs text-[#E4E4E7]">{error}</p>}

            {launching ? (
              <div className="mt-5 space-y-2.5 animate-oten-fade">
                <div className="h-[2px] w-full bg-white/10 overflow-hidden rounded-full">
                  <div className="h-full w-1/2 bg-[#FAFAFA] animate-oten-scan" />
                </div>
                <p className="font-mono text-xs text-[#A1A1AA]">
                  Spawning standalone OTen.exe window · verifying offline security core...
                </p>
              </div>
            ) : (
              <div className="mt-4 flex items-center justify-between text-xs text-[#71717A]">
                <span>Press Enter to launch GUI window</span>
                <span>C++20 · Qt 6 · libsodium</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
