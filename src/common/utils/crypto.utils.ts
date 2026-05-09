import crypto from 'node:crypto';

export const cryptoUtils = {
  generateToken(length = 32): string {
    return crypto.randomBytes(length).toString('hex');
  },

  hash(data: string): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  },

  encrypt(text: string, keyStr: string): string {
    const iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(keyStr, 'salt', 32);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag().toString('hex');

    return `${iv.toString('hex')}:${authTag}:${encrypted}`;
  },

  decrypt(encryptedData: string, keyStr: string): string {
    const [ivHex, authTagHex, encryptedText] = encryptedData.split(':');
    if (!ivHex || !authTagHex || !encryptedText) return encryptedData;

    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const key = crypto.scryptSync(keyStr, 'salt', 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);

    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  },
};
