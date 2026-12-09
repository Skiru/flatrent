import { RefreshSessionRepository } from '../../ports/refresh-session.repository';
import { UserAccountRepository } from '../../ports/user-account.repository';
import { PasswordHasher } from '../../ports/password-hasher.interface';
import {
  RefreshTokenCommand,
  RefreshTokenResult,
  SessionNotFoundError,
} from './refresh-token.command';
import { Clock } from '../../../../shared/domain/clock.interface';
import { IdGenerator } from '../../../../shared/application/ports/id-generator.interface';
import { RefreshSessionExpiredError } from '../../../domain/model/refresh-session.entity';
import { AuthUnitOfWork } from '../../ports/auth-unit-of-work.port';

export class RefreshTokenUseCase {
  constructor(
    private readonly sessionRepository: RefreshSessionRepository,
    private readonly userRepository: UserAccountRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly idGenerator: IdGenerator,
    private readonly clock: Clock,
    private readonly unitOfWork: AuthUnitOfWork,
  ) {}

  public async execute(command: RefreshTokenCommand): Promise<RefreshTokenResult> {
    const uowResult = await this.unitOfWork.execute(async (tx) => {
      const session = await this.sessionRepository.findById(command.sessionId, tx);
      if (!session) {
        throw new SessionNotFoundError();
      }

      const expectedVersion = session.getVersion();
      const now = this.clock.now();
      if (session.isExpired(now)) {
        session.revoke();
        await this.sessionRepository.save(session, expectedVersion, tx);
        throw new RefreshSessionExpiredError();
      }

      const isValid = await this.passwordHasher.compare(
        command.refreshToken,
        session.getTokenHash(),
      );
      try {
        session.verifyToken(isValid);
      } catch (error) {
        await this.sessionRepository.save(session, expectedVersion, tx);
        throw error;
      }

      const nextRefreshToken = this.idGenerator.generate();
      const nextHash = await this.passwordHasher.hash(nextRefreshToken);
      const expiresAt = new Date(now.getTime() + 86400000 * 30); // 30 days

      session.rotate(nextHash, expiresAt);
      await this.sessionRepository.save(session, expectedVersion, tx);

      const user = await this.userRepository.findById(session.getUserId(), tx);
      if (!user) {
        throw new Error('Associated user not found.');
      }

      return {
        userId: user.id,
        role: user.getRole(),
        nextRefreshToken,
      };
    });

    return uowResult.result;
  }
}
