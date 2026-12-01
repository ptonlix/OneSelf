import { skillDigestKey, skillTextKey } from "./continuity";

export function readInputValue(target: EventTarget | null): string {
  const value = readProp(target, "value");
  return typeof value === "string" ? value : "";
}

export function readInputChecked(target: EventTarget | null): boolean {
  return readProp(target, "checked") === true;
}

export function readStoredSkillDigest(origin: string): string | null {
  const storage = readStorage();
  const getItem = storage?.getItem;
  if (typeof getItem !== "function") return null;
  const read = getItem as (this: unknown, key: string) => unknown;
  const value = read.call(storage, skillDigestKey(origin));
  return typeof value === "string" && value !== "" ? value : null;
}

export function writeStoredSkillDigest(origin: string, digest: string): void {
  const storage = readStorage();
  const setItem = storage?.setItem;
  if (typeof setItem !== "function") return;
  setItem.call(storage, skillDigestKey(origin), digest);
}

export function readStoredSkillText(origin: string): string | null {
  const storage = readStorage();
  const getItem = storage?.getItem;
  if (typeof getItem !== "function") return null;
  const read = getItem as (this: unknown, key: string) => unknown;
  const value = read.call(storage, skillTextKey(origin));
  return typeof value === "string" && value !== "" ? value : null;
}

export function writeStoredSkillText(origin: string, text: string): void {
  const storage = readStorage();
  const setItem = storage?.setItem;
  if (typeof setItem !== "function") return;
  setItem.call(storage, skillTextKey(origin), text);
}

function readStorage(): { getItem?: unknown; setItem?: unknown } | null {
  const storage = (globalThis as { localStorage?: { getItem?: unknown; setItem?: unknown } })
    .localStorage;
  return storage ?? null;
}

export function readBrowserLocation(): {
  pathname: string;
  search: string;
  host: string;
  origin: string;
} {
  const location = readGlobal("location");
  return {
    pathname: typeof location.pathname === "string" ? location.pathname : "/admin/",
    search: typeof location.search === "string" ? location.search : "",
    host: typeof location.host === "string" ? location.host : "",
    origin: typeof location.origin === "string" ? location.origin : "",
  };
}

/** Copies text with the async clipboard API; resolves false when the browser refuses. */
export async function writeClipboard(text: string): Promise<boolean> {
  const navigator = (globalThis as { navigator?: { clipboard?: { writeText?: unknown } } })
    .navigator;
  const clipboard = navigator?.clipboard;
  const writeText = clipboard?.writeText;
  if (typeof writeText !== "function") return false;
  try {
    await (writeText as (this: unknown, value: string) => Promise<void>).call(clipboard, text);
    return true;
  } catch {
    return false;
  }
}

export function assignBrowserPath(url: string): void {
  const location = readGlobal("location");
  const assign = (location.target as { assign?: unknown }).assign;
  if (typeof assign !== "function") return;
  (assign as (this: unknown, value: string) => void).call(location.target, url);
}

export function pushBrowserPath(url: string): void {
  const history = readGlobal("history");
  const pushState = history.pushState;
  if (typeof pushState !== "function") return;
  const push = pushState as (this: unknown, data: null, unused: string, next: string) => void;
  push.call(history.target, null, "", url);
}

export function subscribeToLocation(onChange: () => void): () => void {
  const target = globalThis as { addEventListener?: unknown; removeEventListener?: unknown };
  const add = target.addEventListener;
  const remove = target.removeEventListener;
  if (typeof add !== "function" || typeof remove !== "function") return () => undefined;
  const addEvent = add as (this: unknown, type: string, listener: () => void) => void;
  const removeEvent = remove as (this: unknown, type: string, listener: () => void) => void;
  addEvent.call(globalThis, "popstate", onChange);
  return () => {
    removeEvent.call(globalThis, "popstate", onChange);
  };
}

export function readRootElement(): HTMLElement {
  const document = readGlobal("document");
  const getElementById = document.getElementById;
  if (typeof getElementById !== "function") throw new Error("缺少 #root");
  const read = getElementById as (this: unknown, id: string) => unknown;
  const found = read.call(document.target, "root");
  if (!isElement(found)) throw new Error("缺少 #root");
  return found;
}

function isElement(value: unknown): value is HTMLElement {
  return typeof value === "object" && value !== null;
}

function readProp(target: EventTarget | null, key: string): unknown {
  if (target === null || typeof target !== "object") return undefined;
  if (!(key in target)) return undefined;
  const record = target as unknown as Record<string, unknown>;
  return record[key];
}

function readGlobal(key: "location" | "history" | "document"): {
  target: object;
  pathname?: unknown;
  search?: unknown;
  host?: unknown;
  origin?: unknown;
  pushState?: unknown;
  getElementById?: unknown;
} {
  const candidate = (globalThis as Record<string, unknown>)[key];
  if (typeof candidate !== "object" || candidate === null) return { target: {} };
  const record = candidate as Record<string, unknown>;
  return {
    target: candidate,
    pathname: record.pathname,
    search: record.search,
    host: record.host,
    origin: record.origin,
    pushState: record.pushState,
    getElementById: record.getElementById,
  };
}
