import { NestFactory } from '@nestjs/core';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module.js';

async function runMigrations(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const dataSource = app.get<DataSource>(getDataSourceToken());
    const migrations = await dataSource.runMigrations();

    if (migrations.length === 0) {
      console.info('No pending database migrations.');
      return;
    }

    for (const migration of migrations) {
      console.info(`Applied database migration: ${migration.name}`);
    }
  } finally {
    await app.close();
  }
}

await runMigrations();
