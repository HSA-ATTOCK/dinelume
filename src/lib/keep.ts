/** Small things this device remembers. Private windows may refuse, and then it simply forgets. */
export const keep = (k: string, v: unknown) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)) } catch { /* full, or a private window */ } }
export const kept = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') } catch { return null } }
