import { Module } from '@nestjs/common';
import { BiometricCryptoService } from './biometric-crypto.service';
import { BiometricsService } from './biometrics.service';
import { BiometricsController } from './biometrics.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  providers: [BiometricCryptoService, BiometricsService],
  controllers: [BiometricsController],
  exports: [BiometricsService, BiometricCryptoService],
})
export class BiometricsModule {}
