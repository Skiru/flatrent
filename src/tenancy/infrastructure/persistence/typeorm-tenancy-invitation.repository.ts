import { EntityManager } from 'typeorm';
import { TenancyInvitationRepository } from '../../application/ports/tenancy-invitation.repository';
import { TenancyInvitation } from '../../domain/model/tenancy-invitation.aggregate';
import { TenancyInvitationEntity } from './tenancy-invitation.entity';
import { TenancyInvitationMapper } from './tenancy-invitation.mapper';
import { TenancyTransaction } from '../../application/ports/tenancy-unit-of-work.port';
import { TypeOrmTenancyTransaction } from './typeorm-unit-of-work';
import { OptimisticConcurrencyError } from '../../../shared/domain/optimistic-concurrency.error';

export class TypeOrmTenancyInvitationRepository implements TenancyInvitationRepository {
  constructor(private readonly defaultEntityManager: EntityManager) {}

  private getManager(transaction?: TenancyTransaction): EntityManager {
    return transaction
      ? (transaction as TypeOrmTenancyTransaction).entityManager
      : this.defaultEntityManager;
  }

  public async findById(
    id: string,
    transaction?: TenancyTransaction,
  ): Promise<TenancyInvitation | null> {
    const manager = this.getManager(transaction);
    const entity = await manager.findOne(TenancyInvitationEntity, { where: { id } });
    return entity ? TenancyInvitationMapper.toDomain(entity) : null;
  }

  public async save(
    invitation: TenancyInvitation,
    expectedVersion: number,
    transaction: TenancyTransaction,
  ): Promise<void> {
    const tx = transaction as TypeOrmTenancyTransaction;
    const repo = tx.entityManager.getRepository(TenancyInvitationEntity);
    const entity = TenancyInvitationMapper.toEntity(invitation);

    if (expectedVersion === 0) {
      await repo.insert(entity);
    } else {
      const result = await repo.update(
        { id: invitation.id, version: expectedVersion },
        {
          rentalUnitId: entity.rentalUnitId,
          tenantEmail: entity.tenantEmail,
          expiresAt: entity.expiresAt,
          status: entity.status,
          version: entity.version, // setting it to invitation.getVersion(), which is N+1
        },
      );

      if (result.affected === 0) {
        throw new OptimisticConcurrencyError(
          `Optimistic Lock Conflict: TenancyInvitation ${invitation.id} has version mismatch (expected ${expectedVersion}).`,
        );
      }
    }

    tx.registerAggregate(invitation);
  }
}
