import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { UnauthorizedError } from '@ai-news/shared';

const DEV_RENDER_SECRET = 'dev-secret-minimum-32-chars-globalpulse-key';

export function getStudioRenderSigningSecret(): string {
  const configured = process.env.RENDER_SIGNING_SECRET || process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    if (!configured || configured === DEV_RENDER_SECRET || configured.length < 32) {
      throw new Error(
        'CRITICAL SECURITY CONFIGURATION ERROR: RENDER_SIGNING_SECRET or JWT_SECRET (>= 32 chars) must be configured in production.'
      );
    }
    return configured;
  }
  return configured || DEV_RENDER_SECRET;
}

export function hashStudioApiKey(plainTextKey: string): string {
  return createHash('sha256').update(plainTextKey, 'utf8').digest('hex');
}

export function generateStudioApiKey(prefixBase = 'gp_studio'): {
  plainTextKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const keyPrefix = `${prefixBase}_${randomBytes(4).toString('hex')}`;
  const rawSecret = randomBytes(24).toString('base64url');
  const plainTextKey = `${keyPrefix}.${rawSecret}`;
  return {
    plainTextKey,
    keyPrefix,
    keyHash: hashStudioApiKey(plainTextKey),
  };
}

export function verifyStudioApiKeyHash(plainTextKey: string, storedHexHash: string): boolean {
  if (!plainTextKey || !storedHexHash) return false;
  try {
    const computed = createHash('sha256').update(plainTextKey, 'utf8').digest();
    const expected = Buffer.from(storedHexHash, 'hex');
    if (computed.length !== expected.length) return false;
    return timingSafeEqual(computed, expected);
  } catch {
    return false;
  }
}

export function parseStudioApiKeyPrefix(token: string): string | null {
  const trimmed = token.trim();
  const match = trimmed.match(/^(gp_studio_[a-f0-9]+)\.[A-Za-z0-9_-]{12,}$/);
  return match ? match[1] : null;
}

export interface SignedRenderTokenClaims {
  kind: 'template' | 'custom_block';
  targetId: string;
  organizationId: string;
  createdBy: string;
  version?: number;
  data: Record<string, unknown>;
  format: 'html' | 'email_html' | 'png' | 'webp' | 'jpeg' | 'pdf' | 'svg' | 'json';
  theme?: 'light' | 'dark';
  width?: number;
  height?: number | null;
  deviceScaleFactor?: number;
  brandId?: string;
  locale?: string;
  flattenClientBlocks?: boolean;
  interactive?: boolean;
  exp: number;
}

export function signRenderUrlToken(
  payload: Omit<SignedRenderTokenClaims, 'exp'>,
  ttlSeconds = 604800,
  secret: string = getStudioRenderSigningSecret()
): string {
  const full: SignedRenderTokenClaims = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + Math.max(60, Math.floor(ttlSeconds)),
  };
  const body = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(body, 'utf8').digest('base64url');
  return `${body}.${sig}`;
}

export function verifyRenderUrlToken(
  token: string,
  secret: string = getStudioRenderSigningSecret()
): SignedRenderTokenClaims {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new UnauthorizedError('Malformed signed render token');
  }
  const [body, sig] = parts;
  if (!body || !sig) {
    throw new UnauthorizedError('Malformed signed render token');
  }

  const expectedSig = createHmac('sha256', secret).update(body, 'utf8').digest();
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(sig, 'base64url');
  } catch {
    throw new UnauthorizedError('Invalid render token signature encoding');
  }

  if (expectedSig.length !== actualSig.length || !timingSafeEqual(expectedSig, actualSig)) {
    throw new UnauthorizedError('Invalid signed render token signature');
  }

  let parsed: SignedRenderTokenClaims;
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SignedRenderTokenClaims;
  } catch {
    throw new UnauthorizedError('Corrupted signed render token payload');
  }

  if (typeof parsed.exp !== 'number' || Math.floor(Date.now() / 1000) > parsed.exp) {
    throw new UnauthorizedError('Signed render URL token has expired');
  }
  if (!parsed.targetId || (parsed.kind !== 'template' && parsed.kind !== 'custom_block')) {
    throw new UnauthorizedError('Invalid signed render token target');
  }

  return parsed;
}

export function computeStudioWebhookSignature(payloadJson: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(payloadJson, 'utf8').digest('hex')}`;
}
