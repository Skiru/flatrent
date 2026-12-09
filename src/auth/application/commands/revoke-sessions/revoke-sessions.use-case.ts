import { RefreshSessionRepository } from '../../ports/refresh-session.repository';
import { RevokeSessionsCommand } from './revoke-sessions.command';
import { AuthUnitOfWork } from '../../ports/auth-unit-of-work.port';

export class RevokeSessionsUseCase {
  constructor(
    private readonly sessionRepository: RefreshSessionRepository,
    private readonly unitOfWork: AuthUnitOfWork,
  ) {}

  public async execute(command: RevokeSessionsCommand): Promise<void> {
    await this.unitOfWork.execute(async (tx) => {
      await this.sessionRepository.revokeAllByUserId(command.userId, tx);
    });
  }
}
