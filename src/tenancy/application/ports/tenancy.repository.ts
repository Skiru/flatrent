import { Tenancy } from '../../domain/model/tenancy.aggregate';
import { TenancyTransaction } from './tenancy-unit-of-work.port';

export interface TenancyRepository {
  findById(id: string, transaction?: TenancyTransaction): Promise<Tenancy | null>;
  save(tenancy: Tenancy, expectedVersion: number, transaction: TenancyTransaction): Promise<void>;
  hasOverlappingTenancy(
    rentalUnitId: string,
    startDate: Date,
    endDate: Date,
    excludeTenancyId?: string,
    transaction?: TenancyTransaction,
  ): Promise<boolean>;
}
export const TENANCY_REPOSITORY_TOKEN = 'TenancyRepository';
