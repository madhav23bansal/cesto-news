// The last copy of a tab's data, kept on the device so the tab shows it instantly (and offline),
// then refreshes in the background.
export function readLocal<T>(key: string): T | null {
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(`cesto:${key}`);
    return raw ? (JSON.parse(raw) as { v: T }).v : null;
  } catch {
    return null;
  }
}
export function writeLocal<T>(key: string, value: T) {
  try {
    window.localStorage.setItem(`cesto:${key}`, JSON.stringify({ v: value, at: Date.now() }));
  } catch {
    // Storage full or blocked: the app still works, just without the instant copy.
  }
}
