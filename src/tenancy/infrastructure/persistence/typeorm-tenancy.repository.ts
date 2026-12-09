import { EntityManager } from 'typeorm';
import { TenancyRepository } from '../../application/ports/tenancy.repository';
import { Tenancy } from '../../domain/model/tenancy.aggregate';
import { TenancyEntity } from './tenancy.entity';
import { TenancyMapper } from './tenancy.mapper';
import { TenancyTransaction } from '../../application/ports/tenancy-unit-of-work.port';
import { TypeOrmTenancyTransaction } from './typeorm-unit-of-work';
import { EventPersistenceHelper } from './event-persistence.helper';
import { OptimisticConcurrencyError } from '../../../shared/domain/optimistic-concurrency.error';

export class TypeOrmTenancyRepository implements TenancyRepository {
  constructor(private readonly defaultEntityManager: EntityManager) {}

  private getManager(transaction?: TenancyTransaction): EntityManager {
    return transaction
      ? (transaction as TypeOrmTenancyTransaction).entityManager
      : this.defaultEntityManager;
  }

  public async findById(id: string, transaction?: TenancyTransaction): Promise<Tenancy | null> {
    const manager = this.getManager(transaction);
    const entity = await manager.findOne(TenancyEntity, { where: { id } });
    return entity ? TenancyMapper.toDomain(entity) : null;
  }

  public async hasOverlappingTenancy(
    rentalUnitId: string,
    startDate: Date,
    endDate: Date,
    excludeTenancyId?: string,
    transaction?: TenancyTransaction,
  ): Promise<boolean> {
    const manager = this.getManager(transaction);
    const repo = manager.getRepository(TenancyEntity);
    const query = repo
      .createQueryBuilder('tenancy')
      .where('tenancy.rental_unit_id = :rentalUnitId', { rentalUnitId })
      .andWhere('tenancy.status IN (:...statuses)', { statuses: ['ACTIVE', 'RESERVED'] })
      // Date overlap check
      .andWhere('tenancy.start_date <= :endDate', { endDate })
      .andWhere('tenancy.end_date >= :startDate', { startDate });

    if (excludeTenancyId) {
      query.andWhere('tenancy.id != :excludeTenancyId', { excludeTenancyId });
    }

    const overlap = await query.getOne();
    return !!overlap;
  }

  public async save(
    tenancy: Tenancy,
    expectedVersion: number,
    transaction: TenancyTransaction,
  ): Promise<void> {
    const tx = transaction as TypeOrmTenancyTransaction;
    const repo = tx.entityManager.getRepository(TenancyEntity);
    const entity = TenancyMapper.toEntity(tenancy);

    if (expectedVersion === 0) {
      await repo.insert(entity);
    } else {
      const result = await repo.update(
        { id: tenancy.id, version: expectedVersion },
        {
          rentalUnitId: entity.rentalUnitId,
          tenantId: entity.tenantId,
          startDate: entity.startDate,
          endDate: entity.endDate,
          status: entity.status,
          noticeDate: entity.noticeDate,
          version: entity.version, // setting to tenancy.getVersion(), which is N+1
        },
      );

      if (result.affected === 0) {
        throw new OptimisticConcurrencyError(
          `Optimistic Lock Conflict: Tenancy ${tenancy.id} has version mismatch (expected ${expectedVersion}).`,
        );
      }
    }

    tx.registerAggregate(tenancy);

    const pendingEvents = tenancy.peekPendingDomainEvents();
    if (pendingEvents.length > 0) {
      await EventPersistenceHelper.persistEvents(
        pendingEvents,
        tx.entityManager,
        tx.commandId,
        tx.correlationId,
        tx.causationId,
      );
    }
  }
}
