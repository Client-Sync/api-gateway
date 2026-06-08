import { Request } from 'express';

const geoCache = new Map<string, { country: string; expiresAt: number }>();
const GEO_CACHE_TTL_MS = 60 * 60 * 1000;

const isPrivateIp = (ip: string): boolean => {
  if (!ip) return true;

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

const lookupCountryByIp = async (ip: string): Promise<string | null> => {
  const cached = geoCache.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.country;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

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
      geoCache.set(ip, {
        country: data.countryCode,
        expiresAt: Date.now() + GEO_CACHE_TTL_MS,
      });
      return data.countryCode;
    }
    return null;
  } catch {
    return null;
  }
};

export const getCountryCode = async (req: Request): Promise<string> => {
  const cfCountry = req.headers['cf-ipcountry'] as string;
  if (cfCountry && cfCountry !== 'XX') {
    return cfCountry;
  }

  const debugCountry = req.headers['x-debug-country'] as string;
  if (process.env.NODE_ENV === 'development' && debugCountry) {
    return debugCountry.toUpperCase();
  }

  const xForwardedFor = req.headers['x-forwarded-for'] as string;
  const ip = xForwardedFor
    ? xForwardedFor.split(',')[0].trim()
    : req.socket.remoteAddress || '';

  if (ip && !isPrivateIp(ip)) {
    const country = await lookupCountryByIp(ip);
    if (country) return country;
  }

  if (process.env.DEFAULT_COUNTRY) {
    return process.env.DEFAULT_COUNTRY.toUpperCase();
  }

  return 'US';
};

export const isRegionalMarket = (countryCode: string): boolean => {
  const regionalMarkets = ['BD'];
  return regionalMarkets.includes(countryCode.toUpperCase());
};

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
