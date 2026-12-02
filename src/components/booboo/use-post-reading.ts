"use client";

import { useEffect } from "react";
import { MAX_ACTIVE_SECONDS } from "@/lib/post-engagement";

export function usePostReading(publicId: number | undefined, enabled: boolean) {
  useEffect(() => {
    if (!publicId || !enabled) return;

    let started: Promise<boolean> | undefined;
    let totalMs = 0;
    let lastTick = performance.now();
    let visible = document.visibilityState === "visible";
    const inView = new Set<Element>();
    let lastSent = 0;

    const send = (activeSeconds: number) => fetch("/api/community/post-views", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicId, activeSeconds }),
      keepalive: true,
    });

    function tally() {
      const now = performance.now();
      if (visible && inView.size > 0) totalMs += Math.min(now - lastTick, 15_000);
      lastTick = now;
    }

    function flush() {
      tally();
      const seconds = Math.min(MAX_ACTIVE_SECONDS, Math.floor(totalMs / 1000));
      if (!started || seconds <= lastSent) return;
      lastSent = seconds;
      void started.then((accepted) => {
        if (accepted) return send(seconds);
      }).catch(() => undefined);
    }

    function start() {
      if (started || !visible) return;
      tally();
      totalMs = 0;
      started = send(0).then(async (response) => (
        response.ok && (await response.json()).recorded === true
      )).catch(() => false);
    }

    function visibilityChanged() {
      flush();
      visible = document.visibilityState === "visible";
      if (visible) start();
    }

    const observer = new IntersectionObserver((entries) => {
      tally();
      for (const { target, isIntersecting, intersectionRatio } of entries) {
        if (isIntersecting && intersectionRatio > 0) inView.add(target);
        else inView.delete(target);
      }
    }, { threshold: [0, 0.01] });
    document.querySelectorAll(`[data-reading-post="${publicId}"]`).forEach((node) => observer.observe(node));
    const startTimer = window.setTimeout(start, 500);
    const flushTimer = window.setInterval(flush, 10_000);
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("pagehide", flush);

    return () => {
      window.clearTimeout(startTimer);
      window.clearInterval(flushTimer);
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("pagehide", flush);
      observer.disconnect();
      flush();
    };
  }, [publicId, enabled]);
}
