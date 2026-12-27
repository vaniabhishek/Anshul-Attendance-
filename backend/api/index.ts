import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'http';
import type { Express } from 'express';

// Load the nest-build output (compiled by tsc with emitDecoratorMetadata)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createConfiguredApp } = require('../dist/src/app.factory') as {
  createConfiguredApp: () => Promise<{ expressApp: Express }>;
};

let cachedExpressApp: Promise<Express> | null = null;

async function getServer(): Promise<Express> {
  if (!cachedExpressApp) {
    cachedExpressApp = createConfiguredApp()
      .then(({ expressApp }) => expressApp)
      .catch((err) => {
        cachedExpressApp = null;
        throw err;
      });
  }
  return cachedExpressApp;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const app = await getServer();
    app(req as never, res as never);
  } catch (err) {
    console.error('Vercel function invocation error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        statusCode: 500,
        error: 'FunctionInitializationError',
        message: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}
