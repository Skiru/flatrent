import { EntityManager } from 'typeorm';
import { RefreshSessionRepository } from '../../application/ports/refresh-session.repository';
import { RefreshSession } from '../../domain/model/refresh-session.entity';
import { RefreshSessionEntity } from './refresh-session.entity';
import { RefreshSessionMapper } from './refresh-session.mapper';
import { AuthTransaction } from '../../application/ports/auth-unit-of-work.port';
import { TypeOrmAuthTransaction } from './typeorm-unit-of-work';
import { EventPersistenceHelper } from './event-persistence.helper';
import { OptimisticConcurrencyError } from '../../../shared/domain/optimistic-concurrency.error';

export class TypeOrmRefreshSessionRepository implements RefreshSessionRepository {
  constructor(private readonly defaultEntityManager: EntityManager) {}

  private getManager(transaction?: AuthTransaction): EntityManager {
    return transaction
      ? (transaction as TypeOrmAuthTransaction).entityManager
      : this.defaultEntityManager;
  }

  public async findById(id: string, transaction?: AuthTransaction): Promise<RefreshSession | null> {
    const manager = this.getManager(transaction);
    const entity = await manager.findOne(RefreshSessionEntity, { where: { id } });
    return entity ? RefreshSessionMapper.toDomain(entity) : null;
  }

  public async save(
    session: RefreshSession,
    expectedVersion: number,
    transaction: AuthTransaction,
  ): Promise<void> {
    const tx = transaction as TypeOrmAuthTransaction;
    const repo = tx.entityManager.getRepository(RefreshSessionEntity);
    const entity = RefreshSessionMapper.toEntity(session);

    if (expectedVersion === 0) {
      await repo.insert(entity);
    } else {
      const result = await repo.update(
        { id: session.id, version: expectedVersion },
        {
          userId: entity.userId,
          tokenHash: entity.tokenHash,
          expiresAt: entity.expiresAt,
          isRevoked: entity.isRevoked,
          version: entity.version, // setting to session.getVersion(), which is N+1
        },
      );

      if (result.affected === 0) {
        throw new OptimisticConcurrencyError(
          `Optimistic Lock Conflict: RefreshSession ${session.id} has version mismatch (expected ${expectedVersion}).`,
        );
      }
    }

    tx.registerAggregate(session);

    const pendingEvents = session.peekPendingDomainEvents();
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

  public async revokeAllByUserId(userId: string, transaction: AuthTransaction): Promise<void> {
    const tx = transaction as TypeOrmAuthTransaction;
    const repo = tx.entityManager.getRepository(RefreshSessionEntity);
    await repo.update({ userId }, { isRevoked: true });
  }
}
