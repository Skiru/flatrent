import { RentalUnit } from '../../../domain/model/rental-unit.aggregate';
import { RentalUnitRepository } from '../../ports/rental-unit.repository';
import {
  RegisterRentalUnitCommand,
  RegisterRentalUnitResult,
} from './register-rental-unit.command';
import { TenancyUnitOfWork } from '../../ports/tenancy-unit-of-work.port';

export class RegisterRentalUnitUseCase {
  constructor(
    private readonly rentalUnitRepository: RentalUnitRepository,
    private readonly unitOfWork: TenancyUnitOfWork,
  ) {}

  public async execute(command: RegisterRentalUnitCommand): Promise<RegisterRentalUnitResult> {
    const uowResult = await this.unitOfWork.execute(async (tx) => {
      const existing = await this.rentalUnitRepository.findById(command.id, tx);
      if (existing) {
        throw new Error('Rental unit already registered with this ID.');
      }

      const unit = new RentalUnit(command.id, command.ownerId, command.address);
      await this.rentalUnitRepository.save(unit, 0, tx);

      return {
        id: unit.id,
        ownerId: unit.getOwnerId(),
        address: unit.getAddress(),
      };
    });

    return uowResult.result;
  }
}
export class RentalUnitNotFoundError extends Error {
  constructor() {
    super('The requested rental unit was not found.');
  }
}
