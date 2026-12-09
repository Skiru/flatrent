import { DomainEvent } from '../../../shared/domain/domain-event.interface';

export interface AuthTransaction {
  readonly module: 'auth';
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

export interface AuthUnitOfWorkOptions {
  readonly commandId?: string;
  readonly correlationId?: string;
  readonly causationId?: string;
}

export interface AuthUnitOfWork {
  execute<T>(
    work: (transaction: AuthTransaction) => Promise<T>,
    options?: AuthUnitOfWorkOptions,
  ): Promise<CommittedUnitOfWorkResult<T>>;
}

export const AUTH_UNIT_OF_WORK_TOKEN = 'AuthUnitOfWork';
