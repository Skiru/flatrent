import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import {
  AuthUnitOfWork,
  AUTH_UNIT_OF_WORK_TOKEN,
} from '../../application/ports/auth-unit-of-work.port';
import {
  ProcessDomainReactionCommand,
  ProcessDomainReactionResult,
} from './process-reaction.command';
import { DomainReactionDeliveryEntity } from '../persistence/domain-reaction-delivery.entity';
import { DomainEventJournalEntity } from '../persistence/domain-event-journal.entity';
import { ReactionExecutor } from '../../../shared/application/ports/reaction-executor.interface';
import { DomainEvent } from '../../../shared/domain/domain-event.interface';
import { EntityManager } from 'typeorm';

@Injectable()
export class ProcessDomainReactionUseCase {
  private readonly maxAttempts = 5;

  constructor(
    @Inject(AUTH_UNIT_OF_WORK_TOKEN)
    private readonly unitOfWork: AuthUnitOfWork,
    @Inject('ReactionExecutors')
    private readonly executors: readonly ReactionExecutor[],
    @Inject('DefaultEntityManager')
    private readonly defaultEntityManager: EntityManager,
  ) {}

  public async execute(
    command: ProcessDomainReactionCommand,
  ): Promise<ProcessDomainReactionResult> {
    const { eventId, reactionId, reactionVersion } = command;

    try {
      await this.unitOfWork.execute(async (tx) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const txManager = (tx as any).entityManager as EntityManager;
        const deliveryRepo = txManager.getRepository(DomainReactionDeliveryEntity);
        const journalRepo = txManager.getRepository(DomainEventJournalEntity);

        // 1. Atomically find and lock the reaction delivery record
        const delivery = await deliveryRepo
          .createQueryBuilder('delivery')
          .setLock('pessimistic_write')
          .where(
            'delivery.eventId = :eventId AND delivery.reactionId = :reactionId AND delivery.reactionVersion = :reactionVersion',
            {
              eventId,
              reactionId,
              reactionVersion,
            },
          )
          .getOne();

        if (!delivery) {
          throw new NotFoundException(
            `Reaction delivery not found for event ${eventId}, reaction ${reactionId} v${reactionVersion}`,
          );
        }

        // 2. Detect already succeeded delivery (idempotency)
        if (delivery.status === 'SUCCEEDED') {
          return;
        }

        // 3. Claim the record
        delivery.status = 'PROCESSING';
        delivery.attemptCount++;
        await deliveryRepo.save(delivery);

        // 4. Load canonical domain event
        const journalEvent = await journalRepo.findOne({ where: { eventId: delivery.eventId } });
        if (!journalEvent) {
          delivery.status = 'DEAD';
          delivery.lastError = 'Canonical domain event not found in journal.';
          await deliveryRepo.save(delivery);
          return;
        }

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

        // 5. Find the executor
        const executor = this.executors.find(
          (ex) => ex.reactionId === reactionId && ex.version === reactionVersion,
        );

        if (!executor) {
          delivery.status = 'DEAD';
          delivery.lastError = `No registered ReactionExecutor found for reactionId ${reactionId} v${reactionVersion}`;
          await deliveryRepo.save(delivery);
          return;
        }

        // 6. Execute the usecase
        await executor.execute(domainEvent, txManager);

        // 7. Mark as SUCCEEDED in the same transaction
        delivery.status = 'SUCCEEDED';
        delivery.processedAt = new Date();
        delivery.lastError = null;
        delivery.leaseOwner = null;
        delivery.leaseUntil = null;
        await deliveryRepo.save(delivery);
      });

      return { success: true };
    } catch (err: unknown) {
      // 8. Outside the rolled back transaction, record the failure / retry status in a separate action
      const errMessage = err instanceof Error ? err.message : String(err);

      const delivery = await this.defaultEntityManager.findOne(DomainReactionDeliveryEntity, {
        where: { eventId, reactionId, reactionVersion },
      });

      if (delivery) {
        const attemptCount = delivery.attemptCount;
        if (attemptCount >= this.maxAttempts) {
          await this.defaultEntityManager.update(
            DomainReactionDeliveryEntity,
            { eventId, reactionId, reactionVersion },
            {
              status: 'DEAD',
              leaseOwner: null,
              leaseUntil: null,
              lastError: `Max attempts exceeded. Last error: ${errMessage}`,
            },
          );
        } else {
          const backoffSec = Math.pow(2, attemptCount);
          const jitterMs = Math.floor(Math.random() * 1000);
          const nextAvailable = new Date(Date.now() + backoffSec * 1000 + jitterMs);
          await this.defaultEntityManager.update(
            DomainReactionDeliveryEntity,
            { eventId, reactionId, reactionVersion },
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

      return { success: false };
    }
  }
}
