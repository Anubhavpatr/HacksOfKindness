// Whitelist server-owned messages; never display arbitrary upstream body text.
export async function safeErrorMessage(response: Response, messages: Readonly<Record<string, string>>, fallback: string): Promise<string> {
  try {
    const payload: unknown = await response.json();
    if (payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string" &&
      Object.keys(payload).length === 1 && Object.values(messages).includes(payload.error)) return payload.error;
  } catch { /* Ignore malformed/unknown error bodies. */ }
  return fallback;
}
