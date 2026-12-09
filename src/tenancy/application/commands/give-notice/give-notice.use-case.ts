import { TenancyRepository } from '../../ports/tenancy.repository';
import { GiveNoticeCommand, GiveNoticeResult } from './give-notice.command';
import { TenancyNotFoundError } from '../confirm-handover/confirm-handover.command';
import { TenancyUnitOfWork } from '../../ports/tenancy-unit-of-work.port';

export class GiveNoticeUseCase {
  constructor(
    private readonly tenancyRepository: TenancyRepository,
    private readonly unitOfWork: TenancyUnitOfWork,
  ) {}

  public async execute(command: GiveNoticeCommand): Promise<GiveNoticeResult> {
    const uowResult = await this.unitOfWork.execute(async (tx) => {
      const tenancy = await this.tenancyRepository.findById(command.tenancyId, tx);
      if (!tenancy) {
        throw new TenancyNotFoundError();
      }

      const expectedVersion = tenancy.getVersion();
      tenancy.giveNotice(command.noticeDate);

      await this.tenancyRepository.save(tenancy, expectedVersion, tx);

      return {
        tenancyId: tenancy.id,
        status: tenancy.getStatus(),
      };
    });

    return uowResult.result;
  }
}
