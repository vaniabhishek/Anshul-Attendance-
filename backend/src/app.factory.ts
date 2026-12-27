import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import * as express from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';

export async function createConfiguredApp(): Promise<{
  app: INestApplication;
  expressApp: express.Express;
}> {
  const expressApp = express();
  const app = await NestFactory.create(
    AppModule,
    new ExpressAdapter(expressApp),
  );

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const configuredOrigins =
    process.env.CORS_ORIGIN?.split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean) ?? [];

  const allowAll =
    configuredOrigins.length === 0 || configuredOrigins.includes('*');

  app.enableCors({
    origin: allowAll
      ? true
      : (origin, callback) => {
          if (!origin) return callback(null, true);
          const clean = origin.replace(/\/+$/, '');
          if (
            configuredOrigins.includes(clean) ||
            clean.endsWith('.vercel.app') ||
            clean.startsWith('http://localhost:')
          ) {
            return callback(null, true);
          }
          return callback(new Error(`CORS blocked for ${origin}`), false);
        },
    credentials: true,
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.init();
  return { app, expressApp };
}
