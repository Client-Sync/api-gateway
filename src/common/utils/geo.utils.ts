import { Request } from 'express';

/**
 * Simple in-memory cache for geo-IP results.
 * TTL: 1 hour per IP to avoid hammering the API.
 */
const geoCache = new Map<string, { country: string; expiresAt: number }>();
const GEO_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Checks if an IP address is private/local (not routable on the internet).
 */
const isPrivateIp = (ip: string): boolean => {
  if (!ip) return true;
  // Normalize IPv6-mapped IPv4 (e.g., ::ffff:192.168.0.1 → 192.168.0.1)
  const normalized = ip.replace(/^::ffff:/, '');
  return (
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === 'localhost' ||
    normalized.startsWith('10.') ||
    normalized.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(normalized)
  );
};

/**
 * Fetches country code from ip-api.com (free, no API key required).
 * Returns null if lookup fails.
 */
const lookupCountryByIp = async (ip: string): Promise<string | null> => {
  // Check cache first
  const cached = geoCache.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.country;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000); // 3s timeout

    const response = await fetch(
      `http://ip-api.com/json/${ip}?fields=status,countryCode`,
      {
        signal: controller.signal,
      },
    );
    clearTimeout(timeout);

    if (!response.ok) return null;

    const data = await response.json();
    if (data.status === 'success' && data.countryCode) {
      // Cache the result
      geoCache.set(ip, {
        country: data.countryCode,
        expiresAt: Date.now() + GEO_CACHE_TTL_MS,
      });
      return data.countryCode;
    }
    return null;
  } catch {
    // Network error or timeout — silently fall back
    return null;
  }
};

/**
 * Detects the user's country based on request headers, IP geo-lookup, or env config.
 *
 * Priority order:
 * 1. Cloudflare header (CF-IPCountry) — production behind Cloudflare
 * 2. Debug header (x-debug-country) — development only
 * 3. Real geo-IP lookup via ip-api.com — production with public IPs
 * 4. DEFAULT_COUNTRY env var — development fallback
 * 5. Hardcoded 'US' — ultimate fallback
 */
export const getCountryCode = async (req: Request): Promise<string> => {
  // 1. Cloudflare header (instant, most reliable in production)
  const cfCountry = req.headers['cf-ipcountry'] as string;
  if (cfCountry && cfCountry !== 'XX') {
    return cfCountry;
  }

  // 2. Debug header override (development only)
  const debugCountry = req.headers['x-debug-country'] as string;
  if (process.env.NODE_ENV === 'development' && debugCountry) {
    return debugCountry.toUpperCase();
  }

  // 3. Extract client IP
  const xForwardedFor = req.headers['x-forwarded-for'] as string;
  const ip = xForwardedFor
    ? xForwardedFor.split(',')[0].trim()
    : req.socket.remoteAddress || '';

  // 4. For public IPs, do a real geo-IP lookup
  if (ip && !isPrivateIp(ip)) {
    const country = await lookupCountryByIp(ip);
    if (country) return country;
  }

  // 5. Fallback: DEFAULT_COUNTRY env var (great for local development)
  if (process.env.DEFAULT_COUNTRY) {
    return process.env.DEFAULT_COUNTRY.toUpperCase();
  }

  // 6. Ultimate fallback
  return 'US';
};

/**
 * Checks if a country code qualifies for regional (PPP) pricing.
 * Current focus: Bangladesh (BD).
 */
export const isRegionalMarket = (countryCode: string): boolean => {
  const regionalMarkets = ['BD'];
  return regionalMarkets.includes(countryCode.toUpperCase());
};

/** Returns the canonical IANA timezone for a country code. Defaults to 'UTC'. */
export function getDefaultTimezone(countryCode: string): string {
  const map: Record<string, string> = {
    BD: 'Asia/Dhaka',
    IN: 'Asia/Kolkata',
    US: 'America/New_York',
    GB: 'Europe/London',
    SG: 'Asia/Singapore',
    AE: 'Asia/Dubai',
    AU: 'Australia/Sydney',
    CA: 'America/Toronto',
    JP: 'Asia/Tokyo',
    DE: 'Europe/Berlin',
    FR: 'Europe/Paris',
    PK: 'Asia/Karachi',
    NL: 'Europe/Amsterdam',
    BR: 'America/Sao_Paulo',
    NG: 'Africa/Lagos',
  };
  return map[countryCode?.toUpperCase()] ?? 'UTC';
}

/** Returns the ISO 4217 currency code for a country code. Defaults to 'USD'. */
export function getDefaultCurrency(countryCode: string): string {
  const map: Record<string, string> = {
    BD: 'BDT',
    IN: 'INR',
    GB: 'GBP',
    AU: 'AUD',
    CA: 'CAD',
    JP: 'JPY',
    SG: 'SGD',
    AE: 'AED',
    DE: 'EUR',
    FR: 'EUR',
    NL: 'EUR',
    BR: 'BRL',
  };
  return map[countryCode?.toUpperCase()] ?? 'USD';
}
