/**
 * Multi-currency utility service.
 *
 * Supports formatting, conversion (via static rates or external API),
 * and currency metadata for the billing and invoicing system.
 */

export interface CurrencyInfo {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
}

const CURRENCIES: Record<string, CurrencyInfo> = {
  USD: { code: 'USD', name: 'US Dollar', symbol: '$', decimals: 2 },
  EUR: { code: 'EUR', name: 'Euro', symbol: '€', decimals: 2 },
  GBP: { code: 'GBP', name: 'British Pound', symbol: '£', decimals: 2 },
  BDT: { code: 'BDT', name: 'Bangladeshi Taka', symbol: '৳', decimals: 2 },
  INR: { code: 'INR', name: 'Indian Rupee', symbol: '₹', decimals: 2 },
  CAD: { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', decimals: 2 },
  AUD: { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', decimals: 2 },
  JPY: { code: 'JPY', name: 'Japanese Yen', symbol: '¥', decimals: 0 },
  SGD: { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', decimals: 2 },
  AED: { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ', decimals: 2 },
};

// Static exchange rates (relative to USD). Update these periodically or integrate an API.
const EXCHANGE_RATES: Record<string, number> = {
  USD: 1.0,
  EUR: 0.92,
  GBP: 0.79,
  BDT: 120.50,
  INR: 83.50,
  CAD: 1.36,
  AUD: 1.53,
  JPY: 154.50,
  SGD: 1.34,
  AED: 3.67,
};

export class CurrencyService {
  /**
   * Get info for a currency code.
   */
  static getCurrency(code: string): CurrencyInfo | undefined {
    return CURRENCIES[code.toUpperCase()];
  }

  /**
   * List all supported currencies.
   */
  static listCurrencies(): CurrencyInfo[] {
    return Object.values(CURRENCIES);
  }

  /**
   * Format an amount in a given currency.
   */
  static format(amount: number, currencyCode: string, locale = 'en-US'): string {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currencyCode,
      minimumFractionDigits: CURRENCIES[currencyCode]?.decimals ?? 2,
    }).format(amount);
  }

  /**
   * Convert amount from one currency to another using static rates.
   */
  static convert(amount: number, from: string, to: string): number {
    const fromRate = EXCHANGE_RATES[from.toUpperCase()];
    const toRate = EXCHANGE_RATES[to.toUpperCase()];

    if (!fromRate || !toRate) {
      throw new Error(`Unsupported currency pair: ${from} → ${to}`);
    }

    // Convert to USD first, then to target
    const usdAmount = amount / fromRate;
    return Math.round(usdAmount * toRate * 100) / 100;
  }

  /**
   * Get the Stripe-compatible currency code (lowercase).
   */
  static toStripeCurrency(code: string): string {
    return code.toLowerCase();
  }

  /**
   * Convert amount to Stripe's smallest unit (cents, paise, etc.).
   */
  static toSmallestUnit(amount: number, currencyCode: string): number {
    const info = CURRENCIES[currencyCode.toUpperCase()];
    if (!info) return Math.round(amount * 100);
    return Math.round(amount * Math.pow(10, info.decimals));
  }

  /**
   * Convert from smallest unit back to standard amount.
   */
  static fromSmallestUnit(smallestUnit: number, currencyCode: string): number {
    const info = CURRENCIES[currencyCode.toUpperCase()];
    if (!info) return smallestUnit / 100;
    return smallestUnit / Math.pow(10, info.decimals);
  }
}
