import type { ReactNode } from "react";
import { motion } from "motion/react";

export const OTEN_EASE = [0.16, 1, 0.3, 1] as const;
export const OTEN_SLOW_EASE = [0.22, 1, 0.36, 1] as const;
export const OTEN_SPRING = {
  type: "spring" as const,
  stiffness: 260,
  damping: 30,
  mass: 0.9,
};
export const OTEN_SLOW_SPRING = {
  type: "spring" as const,
  stiffness: 180,
  damping: 26,
  mass: 1.05,
};

interface StudioPageProps {
  children: ReactNode;
  className?: string;
  keyId?: string;
}

export function StudioPage({ children, className = "", keyId }: StudioPageProps) {
  return (
    <motion.div
      key={keyId}
      initial={{ opacity: 0, y: 12, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      exit={{ opacity: 0, y: -8, filter: "blur(4px)" }}
      transition={{ duration: 0.45, ease: OTEN_SLOW_EASE }}
      className={`flex-1 flex flex-col min-h-0 min-w-0 ${className}`}
    >
      {children}
    </motion.div>
  );
}

interface GlassRevealProps {
  children: ReactNode;
  delay?: number;
  className?: string;
}

export function GlassReveal({ children, delay = 0, className = "" }: GlassRevealProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.62, delay, ease: OTEN_SLOW_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function OTenLogoMark({ size = 26, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`oten-logo-wrap shrink-0 ${className}`} style={{ width: size, height: size }}>
      <img
        src="/assets/oten-logo.png"
        alt="OTen"
        draggable={false}
        style={{ width: size, height: size }}
        className="oten-logo-img object-contain select-none dark:brightness-100 brightness-0"
      />
    </span>
  );
}

export function AmbientVolumetricLayer() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Subtle floating silver-graphite ambient light spheres */}
      <motion.div
        animate={{ x: ["-4%", "5%", "-4%"], y: ["-3%", "4%", "-3%"], scale: [1, 1.08, 1] }}
        transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
        className="absolute -top-[18%] left-[12%] w-[52vw] h-[52vw] max-w-[780px] max-h-[780px] rounded-full opacity-[0.14] dark:opacity-[0.18]"
        style={{
          background:
            "radial-gradient(circle, rgba(226,232,240,0.42) 0%, rgba(148,163,184,0.12) 45%, transparent 72%)",
          filter: "blur(90px)",
        }}
      />
      <motion.div
        animate={{ x: ["5%", "-5%", "5%"], y: ["4%", "-5%", "4%"], scale: [1.04, 0.96, 1.04] }}
        transition={{ duration: 28, repeat: Infinity, ease: "easeInOut" }}
        className="absolute -bottom-[22%] right-[6%] w-[46vw] h-[46vw] max-w-[680px] max-h-[680px] rounded-full opacity-[0.09] dark:opacity-[0.13]"
        style={{
          background:
            "radial-gradient(circle, rgba(203,213,225,0.34) 0%, rgba(100,116,139,0.08) 48%, transparent 74%)",
          filter: "blur(100px)",
        }}
      />
      {/* Ultra-fine liquid obsidian horizon vignette */}
      <div
        className="absolute inset-0 opacity-[0.03] dark:opacity-[0.06]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.5) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
          maskImage: "radial-gradient(ellipse 80% 60% at 50% 10%, #000 0%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse 80% 60% at 50% 10%, #000 0%, transparent 75%)",
        }}
      />
    </div>
  );
}
