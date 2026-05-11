import { Request } from 'express';

/**
 * Utility to detect the user's country based on request headers or IP.
 * In production, this would use Cloudflare (CF-IPCountry) or a geo-IP database.
 */
export const getCountryCode = (req: Request): string => {
  // 1. Check for Cloudflare header
  const cfCountry = req.headers['cf-ipcountry'] as string;
  if (cfCountry && cfCountry !== 'XX') {
    return cfCountry;
  }

  // 2. Check for other common proxy headers
  const xForwardedFor = req.headers['x-forwarded-for'] as string;
  const ip = xForwardedFor
    ? xForwardedFor.split(',')[0]
    : req.socket.remoteAddress;

  // For development: allow manual override via header
  const debugCountry = req.headers['x-debug-country'] as string;
  if (process.env.NODE_ENV === 'development' && debugCountry) {
    return debugCountry;
  }

  // Fallback: Default to US if detection fails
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
