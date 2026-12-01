import { MigrationInterface, QueryRunner } from 'typeorm';

export class RestoreUserModuleRolesJsonb20261120150000
  implements MigrationInterface
{
  name = 'RestoreUserModuleRolesJsonb20261120150000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
      ADD COLUMN "module_roles" jsonb NOT NULL DEFAULT '{}'::jsonb
    `);
    await queryRunner.query(`
      UPDATE "users"
      SET "module_roles" = roles."module_roles"
      FROM (
        SELECT "user_id", jsonb_object_agg("module_key", "role") AS "module_roles"
        FROM "user_module_roles"
        GROUP BY "user_id"
      ) AS roles
      WHERE "users"."id" = roles."user_id"
    `);
    await queryRunner.query(`DROP TABLE "user_module_roles"`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "user_module_roles" (
        "user_id" uuid NOT NULL,
        "module_key" character varying(64) NOT NULL,
        "role" character varying(20) NOT NULL,
        CONSTRAINT "PK_user_module_roles" PRIMARY KEY ("user_id", "module_key"),
        CONSTRAINT "CHK_user_module_roles_role" CHECK ("role" IN ('user', 'admin')),
        CONSTRAINT "FK_user_module_roles_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      INSERT INTO "user_module_roles" ("user_id", "module_key", "role")
      SELECT "users"."id", assignments."key", assignments."value"
      FROM "users"
      CROSS JOIN LATERAL jsonb_each_text("users"."module_roles") AS assignments
      WHERE assignments."value" IN ('user', 'admin')
    `);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "module_roles"`);
  }
}
