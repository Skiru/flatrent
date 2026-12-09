import { EntityManager } from 'typeorm';
import { HandoverProtocolRepository } from '../../application/ports/handover-protocol.repository';
import { HandoverProtocol } from '../../domain/model/handover-protocol.aggregate';
import { HandoverProtocolEntity } from './handover-protocol.entity';
import { HandoverProtocolMapper } from './handover-protocol.mapper';
import { TenancyTransaction } from '../../application/ports/tenancy-unit-of-work.port';
import { TypeOrmTenancyTransaction } from './typeorm-unit-of-work';
import { OptimisticConcurrencyError } from '../../../shared/domain/optimistic-concurrency.error';

export class TypeOrmHandoverProtocolRepository implements HandoverProtocolRepository {
  constructor(private readonly defaultEntityManager: EntityManager) {}

  private getManager(transaction?: TenancyTransaction): EntityManager {
    return transaction
      ? (transaction as TypeOrmTenancyTransaction).entityManager
      : this.defaultEntityManager;
  }

  public async findById(
    id: string,
    transaction?: TenancyTransaction,
  ): Promise<HandoverProtocol | null> {
    const manager = this.getManager(transaction);
    const entity = await manager.findOne(HandoverProtocolEntity, { where: { id } });
    return entity ? HandoverProtocolMapper.toDomain(entity) : null;
  }

  public async save(
    handover: HandoverProtocol,
    expectedVersion: number,
    transaction: TenancyTransaction,
  ): Promise<void> {
    const castTx = transaction as TypeOrmTenancyTransaction;
    const repo = castTx.entityManager.getRepository(HandoverProtocolEntity);
    const entity = HandoverProtocolMapper.toEntity(handover);

    if (expectedVersion === 0) {
      await repo.insert(entity);
    } else {
      const result = await repo.update(
        { id: handover.id, version: expectedVersion },
        {
          tenancyId: entity.tenancyId,
          meterReadings: entity.meterReadings,
          checklist: entity.checklist,
          isClosed: entity.isClosed,
          version: entity.version, // setting to handover.getVersion(), which is N+1
        },
      );

      if (result.affected === 0) {
        throw new OptimisticConcurrencyError(
          `Optimistic Lock Conflict: HandoverProtocol ${handover.id} has version mismatch (expected ${expectedVersion}).`,
        );
      }
    }

    castTx.registerAggregate(handover);
  }
}
