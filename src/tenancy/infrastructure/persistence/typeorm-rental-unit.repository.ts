import { EntityManager } from 'typeorm';
import { RentalUnitRepository } from '../../application/ports/rental-unit.repository';
import { RentalUnit } from '../../domain/model/rental-unit.aggregate';
import { RentalUnitEntity } from './rental-unit.entity';
import { RentalUnitMapper } from './rental-unit.mapper';
import { TenancyTransaction } from '../../application/ports/tenancy-unit-of-work.port';
import { TypeOrmTenancyTransaction } from './typeorm-unit-of-work';
import { OptimisticConcurrencyError } from '../../../shared/domain/optimistic-concurrency.error';

export class TypeOrmRentalUnitRepository implements RentalUnitRepository {
  constructor(private readonly defaultEntityManager: EntityManager) {}

  private getManager(transaction?: TenancyTransaction): EntityManager {
    return transaction
      ? (transaction as TypeOrmTenancyTransaction).entityManager
      : this.defaultEntityManager;
  }

  public async findById(id: string, transaction?: TenancyTransaction): Promise<RentalUnit | null> {
    const manager = this.getManager(transaction);
    const entity = await manager.findOne(RentalUnitEntity, { where: { id } });
    return entity ? RentalUnitMapper.toDomain(entity) : null;
  }

  public async findAllByOwnerId(
    ownerId: string,
    transaction?: TenancyTransaction,
  ): Promise<RentalUnit[]> {
    const manager = this.getManager(transaction);
    const entities = await manager.find(RentalUnitEntity, { where: { ownerId } });
    return entities.map((entity) => RentalUnitMapper.toDomain(entity));
  }

  public async save(
    unit: RentalUnit,
    expectedVersion: number,
    transaction: TenancyTransaction,
  ): Promise<void> {
    const tx = transaction as TypeOrmTenancyTransaction;
    const repo = tx.entityManager.getRepository(RentalUnitEntity);
    const entity = RentalUnitMapper.toEntity(unit);

    if (expectedVersion === 0) {
      await repo.insert(entity);
    } else {
      const result = await repo.update(
        { id: unit.id, version: expectedVersion },
        {
          ownerId: entity.ownerId,
          address: entity.address,
          version: entity.version, // setting it to unit.getVersion(), which is N+1
        },
      );

      if (result.affected === 0) {
        throw new OptimisticConcurrencyError(
          `Optimistic Lock Conflict: RentalUnit ${unit.id} has version mismatch (expected ${expectedVersion}).`,
        );
      }
    }

    tx.registerAggregate(unit);
  }
}
