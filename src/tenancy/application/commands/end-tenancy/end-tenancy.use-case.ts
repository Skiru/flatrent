import { TenancyRepository } from '../../ports/tenancy.repository';
import { EndTenancyCommand, EndTenancyResult } from './end-tenancy.command';
import { TenancyNotFoundError } from '../confirm-handover/confirm-handover.command';
import { TenancyUnitOfWork } from '../../ports/tenancy-unit-of-work.port';

export class EndTenancyUseCase {
  constructor(
    private readonly tenancyRepository: TenancyRepository,
    private readonly unitOfWork: TenancyUnitOfWork,
  ) {}

  public async execute(command: EndTenancyCommand): Promise<EndTenancyResult> {
    const uowResult = await this.unitOfWork.execute(async (tx) => {
      const tenancy = await this.tenancyRepository.findById(command.tenancyId, tx);
      if (!tenancy) {
        throw new TenancyNotFoundError();
      }

      const expectedVersion = tenancy.getVersion();
      tenancy.end();

      await this.tenancyRepository.save(tenancy, expectedVersion, tx);

      return {
        tenancyId: tenancy.id,
        status: tenancy.getStatus(),
      };
    });

    return uowResult.result;
  }
}
