import { RefreshSessionRepository } from '../../ports/refresh-session.repository';
import { LogoutCommand } from './logout.command';
import { SessionNotFoundError } from '../refresh-token/refresh-token.command';
import { AuthUnitOfWork } from '../../ports/auth-unit-of-work.port';

export class LogoutUseCase {
  constructor(
    private readonly sessionRepository: RefreshSessionRepository,
    private readonly unitOfWork: AuthUnitOfWork,
  ) {}

  public async execute(command: LogoutCommand): Promise<void> {
    await this.unitOfWork.execute(async (tx) => {
      const session = await this.sessionRepository.findById(command.sessionId, tx);
      if (!session) {
        throw new SessionNotFoundError();
      }

      const expectedVersion = session.getVersion();
      session.revoke();
      await this.sessionRepository.save(session, expectedVersion, tx);
    });
  }
}
