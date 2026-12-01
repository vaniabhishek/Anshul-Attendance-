import { ConflictException, BadRequestException } from '@nestjs/common';
import {
  BiometricCryptoService,
  VECTOR_DIMENSIONS,
} from '../src/modules/biometrics/biometric-crypto.service';
import { BiometricsService } from '../src/modules/biometrics/biometrics.service';

describe('Biometrics Module (Phase 4-5)', () => {
  let cryptoService: BiometricCryptoService;

  beforeEach(() => {
    process.env.BIOMETRIC_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    cryptoService = new BiometricCryptoService();
  });

  it('encrypts and decrypts a 192-D embedding vector with AES-256-GCM', () => {
    const vector = Array.from({ length: VECTOR_DIMENSIONS }, (_, i) =>
      Math.sin(i + 1),
    );
    const encrypted = cryptoService.encryptVector(vector);
    expect(typeof encrypted).toBe('string');
    expect(encrypted.length).toBeGreaterThan(50);

    const decrypted = cryptoService.decryptVector(encrypted);
    expect(decrypted).toHaveLength(VECTOR_DIMENSIONS);

    const sim = cryptoService.cosineSimilarity(vector, decrypted);
    expect(sim).toBeGreaterThan(0.9999);
  });

  it('computes accurate cosine similarity', () => {
    const a = Array.from({ length: VECTOR_DIMENSIONS }, (_, i) =>
      i % 2 === 0 ? 1 : 0,
    );
    const b = Array.from({ length: VECTOR_DIMENSIONS }, (_, i) =>
      i % 2 === 0 ? 1 : 0,
    );
    const c = Array.from({ length: VECTOR_DIMENSIONS }, (_, i) =>
      i % 2 === 1 ? 1 : 0,
    );

    expect(cryptoService.cosineSimilarity(a, b)).toBeCloseTo(1.0, 4);
    expect(cryptoService.cosineSimilarity(a, c)).toBeCloseTo(0.0, 4);
    expect(cryptoService.areSimilar(a, b, 0.68)).toBe(true);
    expect(cryptoService.areSimilar(a, c, 0.68)).toBe(false);
  });

  it('rejects enrollment without consent and detects duplicate faces', async () => {
    const existingVector = Array.from({ length: VECTOR_DIMENSIONS }, (_, i) =>
      Math.cos(i + 1),
    );
    const encryptedExisting = cryptoService.encryptVector(existingVector);

    const prismaMock: any = {
      student: {
        findUnique: jest.fn().mockResolvedValue({ id: 'stu-2' }),
        update: jest.fn(),
      },
      systemSetting: {
        findUnique: jest.fn().mockResolvedValue({ valueJson: 0.75 }),
      },
      biometricProfile: {
        findMany: jest.fn().mockResolvedValue([
          { subjectId: 'stu-1', encryptedVector: encryptedExisting },
        ]),
        upsert: jest.fn(),
      },
    };
    const auditMock: any = { log: jest.fn() };

    const service = new BiometricsService(prismaMock, auditMock, cryptoService);

    await expect(
      service.enrollStudent(
        'stu-2',
        {
          embeddingVector: existingVector,
          consentGiven: false,
          captureDevice: 'ANDROID_TABLET',
          livenessVerified: true,
        },
        'actor-1',
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.enrollStudent(
        'stu-2',
        {
          embeddingVector: existingVector,
          consentGiven: true,
          captureDevice: 'ANDROID_TABLET',
          livenessVerified: true,
        },
        'actor-1',
      ),
    ).rejects.toThrow(ConflictException);
  });
});
