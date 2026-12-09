import { DomainEvent } from '../../../shared/domain/domain-event.interface';

export interface TenancyTransaction {
  readonly module: 'tenancy';
  readonly opaqueId: string;
  readonly commandId: string;
  readonly correlationId: string;
  readonly causationId?: string;
  registerAggregate(aggregate: unknown): void;
  getRegisteredAggregates(): unknown[];
}

export interface CommittedUnitOfWorkResult<T> {
  readonly result: T;
  readonly committedEvents: DomainEvent[];
}

export interface TenancyUnitOfWorkOptions {
  readonly commandId?: string;
  readonly correlationId?: string;
  readonly causationId?: string;
}

export interface TenancyUnitOfWork {
  execute<T>(
    work: (transaction: TenancyTransaction) => Promise<T>,
    options?: TenancyUnitOfWorkOptions,
  ): Promise<CommittedUnitOfWorkResult<T>>;
}

export const TENANCY_UNIT_OF_WORK_TOKEN = 'TenancyUnitOfWork';
