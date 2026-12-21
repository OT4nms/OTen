import { useEffect, useRef } from "react";

interface SnowfallOverlayProps {
  enabled: boolean;
}

interface Flake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftX: number;
  swayPhase: number;
  swaySpeed: number;
  swayAmp: number;
  alpha: number;
}

function createFlake(width: number, height: number, startAtTop = false): Flake {
  const radius = 0.9 + Math.random() * 1.4;
  return {
    x: Math.random() * width,
    y: startAtTop ? -4 - Math.random() * 20 : Math.random() * height,
    radius,
    speedY: 16 + (radius / 2.3) * 24 + Math.random() * 8,
    driftX: (Math.random() - 0.5) * 6,
    swayPhase: Math.random() * Math.PI * 2,
    swaySpeed: 0.45 + Math.random() * 0.65,
    swayAmp: 6 + Math.random() * 10,
    alpha: 0.16 + Math.random() * 0.28,
  };
}

export function SnowfallOverlay({ enabled }: SnowfallOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let flakes: Flake[] = [];
    let rafId = 0;
    let lastTime = performance.now();

    const setupSize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = width < 640 ? 22 : 38;
      if (flakes.length === 0) {
        flakes = Array.from({ length: targetCount }, () => createFlake(width, height, false));
      } else if (flakes.length < targetCount) {
        while (flakes.length < targetCount) {
          flakes.push(createFlake(width, height, false));
        }
      } else if (flakes.length > targetCount) {
        flakes = flakes.slice(0, targetCount);
      }
    };

    const drawFlakes = () => {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha.toFixed(3)})`;
        ctx.fill();
      }
    };

    setupSize();

    if (prefersReducedMotion) {
      drawFlakes();
      window.addEventListener("resize", setupSize);
      return () => {
        window.removeEventListener("resize", setupSize);
      };
    }

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        f.swayPhase += f.swaySpeed * dt;
        f.y += f.speedY * dt;
        f.x += (f.driftX + Math.sin(f.swayPhase) * f.swayAmp) * dt;

        if (f.y > height + 6) {
          flakes[i] = createFlake(width, height, true);
        } else if (f.x < -8) {
          f.x = width + 6;
        } else if (f.x > width + 8) {
          f.x = -6;
        }
      }

      drawFlakes();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    window.addEventListener("resize", setupSize);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", setupSize);
    };
  }, [enabled]);

  if (!enabled) return null;

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-30" aria-hidden="true" />;
}
