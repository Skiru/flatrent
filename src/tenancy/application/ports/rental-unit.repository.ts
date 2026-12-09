import { RentalUnit } from '../../domain/model/rental-unit.aggregate';
import { TenancyTransaction } from './tenancy-unit-of-work.port';

export interface RentalUnitRepository {
  findById(id: string, transaction?: TenancyTransaction): Promise<RentalUnit | null>;
  save(unit: RentalUnit, expectedVersion: number, transaction: TenancyTransaction): Promise<void>;
  findAllByOwnerId(ownerId: string, transaction?: TenancyTransaction): Promise<RentalUnit[]>;
}
export const RENTAL_UNIT_REPOSITORY_TOKEN = 'RentalUnitRepository';
