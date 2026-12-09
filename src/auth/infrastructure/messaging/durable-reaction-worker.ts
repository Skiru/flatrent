import { EntityManager } from 'typeorm';
import { DomainReactionDeliveryEntity } from '../persistence/domain-reaction-delivery.entity';
import { ProcessDomainReactionUseCase } from './process-reaction.use-case';
import { ProcessDomainReactionCommand } from './process-reaction.command';

export class DurableReactionWorker {
  constructor(
    private readonly defaultEntityManager: EntityManager,
    private readonly useCase: ProcessDomainReactionUseCase,
  ) {}

  /**
   * Scans for pending/expired/retryable reaction delivery records,
   * claims a batch atomically using skipped locks, and processes them
   * individually by dispatching a ProcessDomainReactionCommand.
   */
  public async runOnce(): Promise<number> {
    const batchSize = 10;
    const leaseDurationMs = 30000; // 30 seconds lease
    const now = new Date();
    const leaseUntil = new Date(now.getTime() + leaseDurationMs);
    const leaseOwner = `reaction-worker-${Math.random().toString(36).substring(2, 15)}`;

    // 1. Claim candidates atomically
    const claimedKeys = await this.defaultEntityManager.transaction(async (txManager) => {
      const candidates = await txManager
        .getRepository(DomainReactionDeliveryEntity)
        .createQueryBuilder('delivery')
        .select(['delivery.eventId', 'delivery.reactionId', 'delivery.reactionVersion'])
        .where('delivery.status = :pending', { pending: 'PENDING' })
        .orWhere('(delivery.status = :processing AND delivery.leaseUntil < :now)', {
          processing: 'PROCESSING',
          now,
        })
        .orWhere('(delivery.status = :retry AND delivery.availableAt <= :now)', {
          retry: 'RETRY',
          now,
        })
        .orderBy('delivery.availableAt', 'ASC')
        .limit(batchSize)
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getMany();

      if (candidates.length === 0) {
        return [];
      }

      // Claim them
      for (const cand of candidates) {
        await txManager
          .getRepository(DomainReactionDeliveryEntity)
          .createQueryBuilder()
          .update(DomainReactionDeliveryEntity)
          .set({
            status: 'PROCESSING',
            leaseOwner,
            leaseUntil,
          })
          .where({
            eventId: cand.eventId,
            reactionId: cand.reactionId,
            reactionVersion: cand.reactionVersion,
          })
          .execute();
      }

      return candidates.map((c) => ({
        eventId: c.eventId,
        reactionId: c.reactionId,
        reactionVersion: c.reactionVersion,
      }));
    });

    if (claimedKeys.length === 0) {
      return 0;
    }

    // 2. Process each claimed reaction individually
    for (const key of claimedKeys) {
      const command = new ProcessDomainReactionCommand(
        key.eventId,
        key.reactionId,
        key.reactionVersion,
      );

      // Invoke the targeted command use case directly
      await this.useCase.execute(command);
    }

    return claimedKeys.length;
  }

  /**
   * For backwards compatibility or triggers
   */
  public async processNextPendingDelivery(): Promise<boolean> {
    const processedCount = await this.runOnce();
    return processedCount > 0;
  }
}
