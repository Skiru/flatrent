import { EntityManager } from 'typeorm';
import { UserAccountRepository } from '../../application/ports/user-account.repository';
import { UserAccount } from '../../domain/model/user-account.aggregate';
import { Email } from '../../domain/model/email.value-object';
import { UserAccountEntity } from './user-account.entity';
import { UserAccountMapper } from './user-account.mapper';
import { AuthTransaction } from '../../application/ports/auth-unit-of-work.port';
import { TypeOrmAuthTransaction } from './typeorm-unit-of-work';
import { EventPersistenceHelper } from './event-persistence.helper';
import { OptimisticConcurrencyError } from '../../../shared/domain/optimistic-concurrency.error';

export class TypeOrmUserAccountRepository implements UserAccountRepository {
  constructor(private readonly defaultEntityManager: EntityManager) {}

  private getManager(transaction?: AuthTransaction): EntityManager {
    return transaction
      ? (transaction as TypeOrmAuthTransaction).entityManager
      : this.defaultEntityManager;
  }

  public async findById(id: string, transaction?: AuthTransaction): Promise<UserAccount | null> {
    const manager = this.getManager(transaction);
    const entity = await manager.findOne(UserAccountEntity, { where: { id } });
    return entity ? UserAccountMapper.toDomain(entity) : null;
  }

  public async findByEmail(
    email: Email,
    transaction?: AuthTransaction,
  ): Promise<UserAccount | null> {
    const manager = this.getManager(transaction);
    const entity = await manager.findOne(UserAccountEntity, { where: { email: email.value } });
    return entity ? UserAccountMapper.toDomain(entity) : null;
  }

  public async save(
    user: UserAccount,
    expectedVersion: number,
    transaction: AuthTransaction,
  ): Promise<void> {
    const tx = transaction as TypeOrmAuthTransaction;
    const repo = tx.entityManager.getRepository(UserAccountEntity);
    const entity = UserAccountMapper.toEntity(user);

    if (expectedVersion === 0) {
      await repo.insert(entity);
    } else {
      const result = await repo.update(
        { id: user.id, version: expectedVersion },
        {
          email: entity.email,
          passwordHash: entity.passwordHash,
          role: entity.role,
          status: entity.status,
          version: entity.version, // setting it to user.getVersion(), which is N+1
        },
      );

      if (result.affected === 0) {
        throw new OptimisticConcurrencyError(
          `Optimistic Lock Conflict: UserAccount ${user.id} has version mismatch (expected ${expectedVersion}).`,
        );
      }
    }

    // Register modified aggregate in the transaction context so that UoW can acknowledge events post-commit
    tx.registerAggregate(user);

    // Persist pending domain events atomically inside the same transaction
    const pendingEvents = user.peekPendingDomainEvents();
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
