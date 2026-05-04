import crypto from 'node:crypto';

export const cryptoUtils = {
  generateToken(length = 32): string {
    return crypto.randomBytes(length).toString('hex');
  },

  hash(data: string): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  },
};
