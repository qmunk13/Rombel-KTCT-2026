// In-memory Admin Bearer token store (never written to localStorage or sessionStorage)
let adminBearerToken: string | null = null;
let adminBearerExpiresAt = 0;

export function getAdminBearerToken(): string | null {
  if (!adminBearerToken) return null;
  if (adminBearerExpiresAt && Date.now() >= adminBearerExpiresAt) {
    adminBearerToken = null;
    adminBearerExpiresAt = 0;
    return null;
  }
  return adminBearerToken;
}

export function setAdminBearerToken(token: string, expiresAtMs?: number): void {
  adminBearerToken = token || null;
  adminBearerExpiresAt = expiresAtMs || Date.now() + 12 * 60 * 60 * 1000;
}

export function clearAdminBearerToken(): void {
  adminBearerToken = null;
  adminBearerExpiresAt = 0;
}

export async function requestAdminToken(
  username: string,
  password: string
): Promise<{ success: boolean; token?: string; error?: string }> {
  try {
    const res = await fetch('/api/auth/admin-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success && data?.token) {
      setAdminBearerToken(String(data.token), Number(data.expiresAt || 0) || undefined);
      return { success: true, token: String(data.token) };
    }
    return {
      success: false,
      error: data?.error || 'Verifikasi kredensial Admin gagal.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Gagal menghubungi server autentikasi Admin.',
    };
  }
}
