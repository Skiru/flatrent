export class OptimisticConcurrencyError extends Error {
  constructor(message?: string) {
    super(message || 'Optimistic concurrency conflict occurred.');
    this.name = 'OptimisticConcurrencyError';
  }
}
