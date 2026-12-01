import { MigrationInterface, QueryRunner } from 'typeorm';

export class BackfillChhathModuleRoles20261120130000
  implements MigrationInterface
{
  name = 'BackfillChhathModuleRoles20261120130000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "users"
      SET "module_roles" = jsonb_set(
        COALESCE("module_roles", '{}'::jsonb),
        '{chhath_puja}',
        to_jsonb(CASE WHEN "role" = 'admin' THEN 'admin' ELSE 'user' END),
        true
      )
      WHERE "role" <> 'super_admin'
        AND NOT (COALESCE("module_roles", '{}'::jsonb) ? 'chhath_puja');
    `);
  }

  async down(_queryRunner: QueryRunner): Promise<void> {
    // Keep assignments made after this backfill; deleting them would lose user changes.
  }
}
