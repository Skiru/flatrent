import { EntityManager } from 'typeorm';
import {
  TenancyTransaction,
  TenancyUnitOfWork,
  CommittedUnitOfWorkResult,
  TenancyUnitOfWorkOptions,
} from '../../application/ports/tenancy-unit-of-work.port';
import { DomainEvent } from '../../../shared/domain/domain-event.interface';
import { Injectable } from '@nestjs/common';
import { EventBus } from '@nestjs/cqrs';

interface AggregateWithPending {
  peekPendingDomainEvents(): readonly DomainEvent[];
  acknowledgeCommittedDomainEvents(eventIds: readonly string[]): void;
}

export class TypeOrmTenancyTransaction implements TenancyTransaction {
  readonly module = 'tenancy';
  readonly opaqueId: string;
  readonly commandId: string;
  readonly correlationId: string;
  readonly causationId?: string;
  private readonly registeredAggregates: AggregateWithPending[] = [];

  constructor(
    public readonly entityManager: EntityManager,
    options?: TenancyUnitOfWorkOptions,
  ) {
    this.opaqueId = Math.random().toString(36).substring(2, 15);
    const zeroUuid = '00000000-0000-0000-0000-000000000000';
    this.commandId = options?.commandId || zeroUuid;
    this.correlationId = options?.correlationId || zeroUuid;
    this.causationId = options?.causationId;
  }

  registerAggregate(aggregate: unknown): void {
    const agg = aggregate as AggregateWithPending;
    if (
      agg &&
      typeof agg.peekPendingDomainEvents === 'function' &&
      !this.registeredAggregates.includes(agg)
    ) {
      this.registeredAggregates.push(agg);
    }
  }

  getRegisteredAggregates(): unknown[] {
    return this.registeredAggregates;
  }
}

@Injectable()
export class TypeOrmTenancyUnitOfWork implements TenancyUnitOfWork {
  constructor(
    private readonly defaultEntityManager: EntityManager,
    private readonly eventBus?: EventBus,
  ) {}

  public async execute<T>(
    work: (transaction: TenancyTransaction) => Promise<T>,
    options?: TenancyUnitOfWorkOptions,
  ): Promise<CommittedUnitOfWorkResult<T>> {
    const committedEvents: DomainEvent[] = [];
    let registeredAggregates: unknown[] = [];

    const result = await this.defaultEntityManager.transaction(async (manager) => {
      const tx = new TypeOrmTenancyTransaction(manager, options);
      const res = await work(tx);

      registeredAggregates = tx.getRegisteredAggregates();
      for (const rawAgg of registeredAggregates) {
        const agg = rawAgg as AggregateWithPending;
        committedEvents.push(...agg.peekPendingDomainEvents());
      }

      return res;
    });

    for (const rawAgg of registeredAggregates) {
      const agg = rawAgg as AggregateWithPending;
      const eventIds = agg.peekPendingDomainEvents().map((e) => e.eventId);
      agg.acknowledgeCommittedDomainEvents(eventIds);
    }

    if (this.eventBus && committedEvents.length > 0) {
      for (const event of committedEvents) {
        try {
          await this.eventBus.publish(event);
        } catch (err) {
          console.error(`Post-commit EventBus publish failed for event ${event.eventId}:`, err);
        }
      }
    }

    return {
      result,
      committedEvents,
    };
  }
}
