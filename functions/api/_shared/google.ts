export interface OmniGoogleAuthEnv {
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
}

export interface VerifiedOmniGoogleUser {
  sub: string;
  email: string;
}

export async function verifyOmniGoogleRequest(
  request: Request,
  env: OmniGoogleAuthEnv
): Promise<VerifiedOmniGoogleUser | null> {
  const expectedClientId = (env.GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || "").trim();
  const authHeader = request.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() || "";
  if (!token || !expectedClientId) return null;

  try {
    const response = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`
    );
    if (!response.ok) return null;
    const info = (await response.json()) as {
      iss?: string;
      aud?: string;
      email_verified?: string | boolean;
      exp?: string | number;
      sub?: string;
      email?: string;
    };
    const issuerValid =
      info.iss === "https://accounts.google.com" ||
      info.iss === "accounts.google.com";
    const emailVerified =
      info.email_verified === true || info.email_verified === "true";
    const expiresAt = Number(info.exp) * 1000;
    if (
      !issuerValid ||
      info.aud !== expectedClientId ||
      !emailVerified ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= Date.now() ||
      typeof info.sub !== "string" ||
      !info.sub ||
      typeof info.email !== "string" ||
      !info.email
    ) {
      return null;
    }
    return { sub: info.sub, email: info.email };
  } catch {
    return null;
  }
}
