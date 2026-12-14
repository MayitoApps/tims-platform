'use client';

import React, { useEffect, useRef } from 'react';

interface ConfettiBurstProps {
  triggerKey: number;
  message?: string | null;
  onComplete?: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  opacity: number;
}

const CONFETTI_COLORS = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#f59e0b', // amber
  '#ec4899', // pink
  '#8b5cf6', // purple
  '#14b8a6'  // teal
];

export function ConfettiBurst({ triggerKey, message, onComplete }: ConfettiBurstProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!triggerKey) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const particles: Particle[] = Array.from({ length: 75 }, () => {
      const fromLeft = Math.random() < 0.5;
      return {
        x: fromLeft ? canvas.width * (0.15 + Math.random() * 0.25) : canvas.width * (0.6 + Math.random() * 0.25),
        y: canvas.height * 0.32 + (Math.random() - 0.5) * 60,
        vx: (Math.random() - 0.5) * 9,
        vy: -5 - Math.random() * 7,
        size: 6 + Math.random() * 6,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.22,
        opacity: 1
      };
    });

    let animationId = 0;
    const startTime = performance.now();
    const duration = 2300;

    const render = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const fadeProgress = Math.max(0, (elapsed - 1400) / (duration - 1400));

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.24; // gravity
        p.vx *= 0.99;
        p.rotation += p.rotationSpeed;
        p.opacity = Math.max(0, 1 - fadeProgress);

        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      }

      if (elapsed < duration) {
        animationId = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        onComplete?.();
      }
    };

    animationId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animationId);
  }, [triggerKey, onComplete]);

  if (!triggerKey) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[100]">
      <canvas ref={canvasRef} className="w-full h-full block" />
      {message && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 bg-slate-900/95 text-white px-5 py-2.5 rounded-2xl shadow-2xl border border-emerald-400/40 text-xs sm:text-sm font-bold flex items-center gap-2 animate-bounce">
          <span>🎉</span>
          <span>{message}</span>
        </div>
      )}
    </div>
  );
}
