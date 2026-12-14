export function parseGaClientId(cookie: string | null | undefined): string | undefined {
  if (!cookie) return undefined;
  const parts = cookie.split(".");
  if (parts.length < 4 || parts[0] !== "GA1") return undefined;
  const id = parts.slice(-2).join(".");
  return /^\d{1,12}\.\d{1,12}$/.test(id) ? id : undefined;
}

export function parseGaSessionId(cookie: string | null | undefined): string | undefined {
  if (!cookie) return undefined;
  const id = cookie.startsWith("GS2") ? cookie.match(/\.s(\d{8,12})(?:\$|$)/)?.[1] : cookie.split(".")[2];
  return id && /^\d{8,12}$/.test(id) ? id : undefined;
}
