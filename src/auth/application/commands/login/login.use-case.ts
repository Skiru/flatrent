import { Email } from '../../../domain/model/email.value-object';
import { UserAccountBlockedError } from '../../../domain/model/user-account.aggregate';
import { RefreshSession } from '../../../domain/model/refresh-session.entity';
import { UserAccountRepository } from '../../ports/user-account.repository';
import { RefreshSessionRepository } from '../../ports/refresh-session.repository';
import { PasswordHasher } from '../../ports/password-hasher.interface';
import { LoginCommand, LoginResult, InvalidCredentialsError } from './login.command';
import { Clock } from '../../../../shared/domain/clock.interface';
import { IdGenerator } from '../../../../shared/application/ports/id-generator.interface';
import { AuthUnitOfWork } from '../../ports/auth-unit-of-work.port';

export class LoginUseCase {
  constructor(
    private readonly userRepository: UserAccountRepository,
    private readonly sessionRepository: RefreshSessionRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly idGenerator: IdGenerator,
    private readonly clock: Clock,
    private readonly unitOfWork: AuthUnitOfWork,
  ) {}

  public async execute(command: LoginCommand): Promise<LoginResult> {
    const email = Email.create(command.email);

    const uowResult = await this.unitOfWork.execute(async (tx) => {
      const user = await this.userRepository.findByEmail(email, tx);
      if (!user) {
        throw new InvalidCredentialsError();
      }

      if (user.isBlocked()) {
        throw new UserAccountBlockedError();
      }

      const passwordMatches = await this.passwordHasher.compare(
        command.rawPassword,
        user.getPasswordHash(),
      );
      if (!passwordMatches) {
        throw new InvalidCredentialsError();
      }

      const sessionId = this.idGenerator.generate();
      const refreshToken = this.idGenerator.generate();
      const tokenHash = await this.passwordHasher.hash(refreshToken);
      const expiresAt = new Date(this.clock.now().getTime() + 86400000 * 30); // 30 days

      const session = new RefreshSession(sessionId, user.id, tokenHash, expiresAt);
      await this.sessionRepository.save(session, 0, tx);

      return {
        userId: user.id,
        role: user.getRole(),
        sessionId,
        refreshToken,
      };
    });

    return uowResult.result;
  }
}
