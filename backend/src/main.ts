import { createConfiguredApp } from './app.factory';

async function bootstrap() {
  const { app } = await createConfiguredApp();
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`School Attendance API running on http://0.0.0.0:${port}/api/v1`);
}

bootstrap();
