import type { IncomingMessage, ServerResponse } from 'http';
import type { Express } from 'express';
import { createConfiguredApp } from '../src/app.factory';

let cachedExpressApp: Promise<Express> | null = null;

async function getServer(): Promise<Express> {
  if (!cachedExpressApp) {
    cachedExpressApp = createConfiguredApp().then(({ expressApp }) => expressApp);
  }
  return cachedExpressApp;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const app = await getServer();
  app(req as never, res as never);
}
