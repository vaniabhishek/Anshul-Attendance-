import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
export const VECTOR_DIMENSIONS = 192;

@Injectable()
export class BiometricCryptoService {
  private readonly encryptionKey: Buffer;

  constructor() {
    const keyHex =
      process.env.BIOMETRIC_ENCRYPTION_KEY ??
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    if (keyHex.length !== 64) {
      throw new Error(
        'BIOMETRIC_ENCRYPTION_KEY must be a 64-character hex string (256-bit key)',
      );
    }
    this.encryptionKey = Buffer.from(keyHex, 'hex');
  }

  l2Normalize(vector: number[]): number[] {
    let sum = 0;
    for (let i = 0; i < vector.length; i++) {
      sum += vector[i] * vector[i];
    }
    const norm = Math.sqrt(sum);
    if (norm === 0) return vector;
    return vector.map((v) => v / norm);
  }

  /**
   * Encrypt a 192-float embedding vector using AES-256-GCM.
   * Returns a base64-encoded payload: [IV (12) | TAG (16) | CIPHERTEXT].
   */
  encryptVector(vector: number[]): string {
    if (vector.length !== VECTOR_DIMENSIONS) {
      throw new Error(
        `Expected ${VECTOR_DIMENSIONS}-dimensional vector, got ${vector.length}`,
      );
    }

    const normalized = this.l2Normalize(vector);
    const floatArray = new Float32Array(normalized);
    const plaintext = Buffer.from(floatArray.buffer);

    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, this.encryptionKey, iv, {
      authTagLength: TAG_LENGTH,
    });

    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return Buffer.concat([iv, authTag, encrypted]).toString('base64');
  }

  /**
   * Decrypt a base64 payload back to a float[] embedding vector.
   */
  decryptVector(encryptedBase64: string): number[] {
    const payload = Buffer.from(encryptedBase64, 'base64');

    if (payload.length < IV_LENGTH + TAG_LENGTH) {
      throw new Error('Invalid encrypted payload: too short');
    }

    const iv = payload.subarray(0, IV_LENGTH);
    const authTag = payload.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
    const ciphertext = payload.subarray(IV_LENGTH + TAG_LENGTH);

    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      this.encryptionKey,
      iv,
      { authTagLength: TAG_LENGTH },
    );
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    const floatArray = new Float32Array(
      decrypted.buffer,
      decrypted.byteOffset,
      decrypted.byteLength / 4,
    );
    return Array.from(floatArray);
  }

  /**
   * Compute cosine similarity between two vectors (-1 to 1).
   */
  cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error(
        'Vectors must have the same dimension for cosine similarity',
      );
    }
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }
    if (normA === 0 || normB === 0) return 0;
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  areSimilar(a: number[], b: number[], threshold = 0.68): boolean {
    return this.cosineSimilarity(a, b) >= threshold;
  }
}
