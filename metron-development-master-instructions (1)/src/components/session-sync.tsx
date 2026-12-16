"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const STORAGE_KEY = "metron_fallback_sid";
const listeners = new Set<() => void>();

declare global {
  interface Window {
    __metronSid?: string | null;
    __metronFetchPatched?: boolean;
  }
}

function emitSessionChange() {
  for (const fn of listeners) fn();
}

function subscribeSession(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useFallbackToken(): string | null {
  return useSyncExternalStore(
    subscribeSession,
    () => getFallbackSession(),
    () => null
  );
}

export function setFallbackSession(token: string) {
  if (typeof window === "undefined") return;
  const changed = window.__metronSid !== token;
  window.__metronSid = token;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, token);
  } catch {
    // sessionStorage may be unavailable in restricted sandboxes
  }
  ensureFetchPatched();
  if (changed) emitSessionChange();
}

export function clearFallbackSession() {
  if (typeof window === "undefined") return;
  const changed = window.__metronSid !== null && window.__metronSid !== undefined;
  window.__metronSid = null;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  if (changed) emitSessionChange();
}

export function getFallbackSession(): string | null {
  if (typeof window === "undefined") return null;
  if (window.__metronSid) return window.__metronSid;
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("_ms")?.trim();
    if (fromUrl) {
      window.__metronSid = fromUrl;
      return fromUrl;
    }
  } catch {
    // ignore
  }
  try {
    const fromStorage = window.sessionStorage.getItem(STORAGE_KEY)?.trim();
    if (fromStorage) {
      window.__metronSid = fromStorage;
      return fromStorage;
    }
  } catch {
    // ignore
  }
  return null;
}

export function withFallbackToken(href: string, token: string | null): string {
  if (!token) return href;
  if (href.includes("_ms=")) return href;
  const hashIdx = href.indexOf("#");
  const base = hashIdx >= 0 ? href.slice(0, hashIdx) : href;
  const hash = hashIdx >= 0 ? href.slice(hashIdx) : "";
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}_ms=${encodeURIComponent(token)}${hash}`;
}

function appendTokenToSameOriginUrl(rawUrl: string, sid: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.origin !== window.location.origin) return null;
    if (parsed.pathname === "/api/login" || parsed.pathname === "/api/health") return null;
    if (parsed.searchParams.has("_ms")) return null;
    parsed.searchParams.set("_ms", sid);
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return null;
  }
}

export function ensureFetchPatched() {
  if (typeof window === "undefined" || window.__metronFetchPatched) return;
  const originalFetch = window.fetch.bind(window);
  window.__metronFetchPatched = true;

  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const sid = getFallbackSession();
    if (!sid) {
      return originalFetch(input, init);
    }

    if (typeof input === "string") {
      const updated = appendTokenToSameOriginUrl(input, sid);
      if (updated) {
        return originalFetch(updated, init);
      }
      return originalFetch(input, init);
    }

    if (input instanceof URL) {
      const updated = appendTokenToSameOriginUrl(input.toString(), sid);
      if (updated) {
        return originalFetch(new URL(updated, window.location.origin), init);
      }
      return originalFetch(input, init);
    }

    const updated = appendTokenToSameOriginUrl(input.url, sid);
    if (updated) {
      return originalFetch(new Request(new URL(updated, window.location.origin), input), init);
    }

    return originalFetch(input, init);
  };
}

export default function SessionSync({
  fallbackToken,
}: {
  fallbackToken: string | null;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!fallbackToken) {
      clearFallbackSession();
      return;
    }

    setFallbackSession(fallbackToken);

    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("_ms") !== fallbackToken) {
        url.searchParams.set("_ms", fallbackToken);
        window.history.replaceState(
          window.history.state,
          "",
          url.pathname + url.search + url.hash
        );
      }
    } catch {
      // ignore history errors
    }

    function onClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const rawHref = anchor.getAttribute("href");
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:")
      ) {
        return;
      }
      try {
        const dest = new URL(anchor.href, window.location.origin);
        if (dest.origin !== window.location.origin) return;
        if (dest.pathname === "/login") return;
        if (!dest.searchParams.has("_ms")) {
          dest.searchParams.set("_ms", fallbackToken!);
          anchor.href = dest.pathname + dest.search + dest.hash;
        }
      } catch {
        // ignore invalid href
      }
    }

    function onSubmit(e: SubmitEvent) {
      const form = e.target as HTMLFormElement | null;
      if (!form || form.tagName !== "FORM") return;
      const method = (form.getAttribute("method") || "get").toLowerCase();
      if (method !== "get") return;
      if (form.getAttribute("action")?.startsWith("javascript:")) return;
      let hidden = form.querySelector<HTMLInputElement>('input[name="_ms"]');
      if (!hidden) {
        hidden = document.createElement("input");
        hidden.type = "hidden";
        hidden.name = "_ms";
        form.appendChild(hidden);
      }
      hidden.value = fallbackToken!;
    }

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, [fallbackToken, pathname, searchParams]);

  return null;
}
