import { EntityManager, In } from 'typeorm';
import { EventBus } from '@nestjs/cqrs';
import { LocalEventDispatchEntity } from '../persistence/local-event-dispatch.entity';
import { DomainEventJournalEntity } from '../persistence/domain-event-journal.entity';
import { DomainEvent } from '../../../shared/domain/domain-event.interface';

export class LocalEventDispatcher {
  constructor(
    private readonly defaultEntityManager: EntityManager,
    private readonly eventBus?: EventBus,
  ) {}

  /**
   * Performs one pass of the local event dispatcher:
   * 1. Claims a batch of pending/expired/retryable dispatches atomically using skipped locks.
   * 2. Loads canonical events from the journal.
   * 3. Publishes events to NestJS EventBus outside the claiming transaction.
   * 4. Updates dispatch states (DISPATCHED/RETRY/DEAD) in separate transactions.
   */
  public async runOnce(): Promise<number> {
    const batchSize = 10;
    const leaseDurationMs = 30000; // 30 seconds lease
    const maxAttempts = 5;
    const now = new Date();
    const leaseUntil = new Date(now.getTime() + leaseDurationMs);
    const leaseOwner = `tenancy-dispatcher-${Math.random().toString(36).substring(2, 15)}`;

    // 1. Claim records atomically in a short transaction
    const claimedEventIds = await this.defaultEntityManager.transaction(async (txManager) => {
      // Find candidate IDs using skipped locks to avoid concurrent blocks
      const candidates = await txManager
        .getRepository(LocalEventDispatchEntity)
        .createQueryBuilder('dispatch')
        .select('dispatch.eventId')
        .where('dispatch.status = :pending', { pending: 'PENDING' })
        .orWhere('(dispatch.status = :processing AND dispatch.leaseUntil < :now)', {
          processing: 'PROCESSING',
          now,
        })
        .orWhere('(dispatch.status = :retry AND dispatch.availableAt <= :now)', {
          retry: 'RETRY',
          now,
        })
        .orderBy('dispatch.availableAt', 'ASC')
        .limit(batchSize)
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getMany();

      if (candidates.length === 0) {
        return [];
      }

      const ids = candidates.map((c) => c.eventId);

      // Claim them
      await txManager
        .getRepository(LocalEventDispatchEntity)
        .createQueryBuilder()
        .update(LocalEventDispatchEntity)
        .set({
          status: 'PROCESSING',
          leaseOwner,
          leaseUntil,
          attemptCount: () => 'attempt_count + 1',
        })
        .where({ eventId: In(ids) })
        .execute();

      return ids;
    });

    if (claimedEventIds.length === 0) {
      return 0;
    }

    // 2. Process each claimed dispatch individually
    for (const eventId of claimedEventIds) {
      // Load the dispatch row to know the current attempt count
      const dispatch = await this.defaultEntityManager.findOne(LocalEventDispatchEntity, {
        where: { eventId },
      });

      if (!dispatch) {
        continue;
      }

      // Load canonical event from journal
      const journalEvent = await this.defaultEntityManager.findOne(DomainEventJournalEntity, {
        where: { eventId },
      });

      if (!journalEvent) {
        // If the journal event doesn't exist, we mark the dispatch as DEAD
        await this.defaultEntityManager.update(
          LocalEventDispatchEntity,
          { eventId },
          {
            status: 'DEAD',
            leaseOwner: null,
            leaseUntil: null,
            lastError: 'Canonical journal event not found for dispatch.',
          },
        );
        continue;
      }

      // Reconstruct domain event
      const domainEvent: DomainEvent = {
        eventId: journalEvent.eventId,
        eventType: journalEvent.eventType,
        eventVersion: journalEvent.eventVersion,
        occurredAt: journalEvent.occurredAt.toISOString(),
        aggregateId: journalEvent.aggregateId,
        aggregateType: journalEvent.aggregateType,
        aggregateVersion: journalEvent.aggregateVersion,
        payload: JSON.parse(journalEvent.payloadJson),
      };

      try {
        // 3. Publish to local Nest EventBus OUTSIDE any transaction
        if (this.eventBus) {
          await this.eventBus.publish(domainEvent);
        }

        // 4. Mark as DISPATCHED
        await this.defaultEntityManager.update(
          LocalEventDispatchEntity,
          { eventId },
          {
            status: 'DISPATCHED',
            dispatchedAt: new Date(),
            leaseOwner: null,
            leaseUntil: null,
          },
        );
      } catch (err: unknown) {
        // 5. Handle failure with exponential backoff retry
        const errMessage = err instanceof Error ? err.message : String(err);
        if (dispatch.attemptCount >= maxAttempts) {
          await this.defaultEntityManager.update(
            LocalEventDispatchEntity,
            { eventId },
            {
              status: 'DEAD',
              leaseOwner: null,
              leaseUntil: null,
              lastError: `Max attempts exceeded. Last error: ${errMessage}`,
            },
          );
        } else {
          const backoffMs = Math.min(1000 * Math.pow(2, dispatch.attemptCount), 60000);
          const nextAvailable = new Date(Date.now() + backoffMs);
          await this.defaultEntityManager.update(
            LocalEventDispatchEntity,
            { eventId },
            {
              status: 'RETRY',
              availableAt: nextAvailable,
              leaseOwner: null,
              leaseUntil: null,
              lastError: errMessage,
            },
          );
        }
      }
    }

    return claimedEventIds.length;
  }

  /**
   * For backwards compatibility or triggers
   */
  public async dispatchPendingEvents(): Promise<void> {
    await this.runOnce();
  }
}
