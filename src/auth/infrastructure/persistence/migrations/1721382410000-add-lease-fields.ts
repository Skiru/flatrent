import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLeaseFields1721382410000 implements MigrationInterface {
  public name = 'AddLeaseFields1721382410000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "domain_event_journal"
      ADD COLUMN "payload_hash" VARCHAR(64) NOT NULL DEFAULT '';
    `);

    await queryRunner.query(`
      ALTER TABLE "local_event_dispatches"
      ADD COLUMN "lease_owner" VARCHAR(255),
      ADD COLUMN "lease_until" TIMESTAMP;
    `);

    await queryRunner.query(`
      ALTER TABLE "domain_reaction_deliveries"
      ADD COLUMN "lease_owner" VARCHAR(255),
      ADD COLUMN "lease_until" TIMESTAMP;
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_local_event_dispatches_status_avail_lease"
      ON "local_event_dispatches" ("status", "available_at", "lease_until")
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_domain_reaction_deliveries_status_avail_lease"
      ON "domain_reaction_deliveries" ("status", "available_at", "lease_until")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_domain_reaction_deliveries_status_avail_lease"`);
    await queryRunner.query(`DROP INDEX "idx_local_event_dispatches_status_avail_lease"`);

    await queryRunner.query(`
      ALTER TABLE "domain_reaction_deliveries"
      DROP COLUMN "lease_until",
      DROP COLUMN "lease_owner";
    `);

    await queryRunner.query(`
      ALTER TABLE "local_event_dispatches"
      DROP COLUMN "lease_until",
      DROP COLUMN "lease_owner";
    `);

    await queryRunner.query(`
      ALTER TABLE "domain_event_journal"
      DROP COLUMN "payload_hash";
    `);
  }
}
