import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddModuleAccess20261120120000 implements MigrationInterface {
  name = 'AddModuleAccess20261120120000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users" ADD COLUMN "module_roles" jsonb NOT NULL DEFAULT '{}'::jsonb;
      UPDATE "users" SET "module_roles" = '{"chhath_puja":"admin"}'::jsonb WHERE "role" = 'admin';
      ALTER TABLE "users" DROP CONSTRAINT "CHK_users_role";
      ALTER TABLE "users" ADD CONSTRAINT "CHK_users_role" CHECK ("role" IN ('user', 'admin', 'super_admin'));
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "users" SET "role" = 'admin' WHERE "role" = 'super_admin';
      ALTER TABLE "users" DROP CONSTRAINT "CHK_users_role";
      ALTER TABLE "users" ADD CONSTRAINT "CHK_users_role" CHECK ("role" IN ('user', 'admin'));
      ALTER TABLE "users" DROP COLUMN "module_roles";
    `);
  }
}
