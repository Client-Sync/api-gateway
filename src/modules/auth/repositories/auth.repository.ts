import { IsNull, MoreThan } from 'typeorm';
import { AppDataSource } from '../../../config/data-source.js';
import { User } from '../../user/entities/user.entity.js';
import { RefreshToken } from '../entities/refresh-token.entity.js';

export class AuthRepository {
  private userRepo = AppDataSource.getRepository(User);
  private tokenRepo = AppDataSource.getRepository(RefreshToken);

  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.email = :email', { email })
      .andWhere('user.deletedAt IS NULL')
      .getOne();
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepo.findOne({ where: { email } });
  }

  async createUser(data: {
    name: string;
    email: string;
    password: string;
  }): Promise<User> {
    const user = this.userRepo.create(data);
    return this.userRepo.save(user);
  }

  async findUserById(id: string): Promise<User | null> {
    return this.userRepo.findOne({ where: { id } });
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return this.userRepo.findOne({ where: { email } });
  }

  async findByEmailWithOtp(email: string): Promise<User | null> {
    return this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.verificationOtp')
      .addSelect('user.otpExpiresAt')
      .addSelect('user.otpAttempts')
      .addSelect('user.isLocked')
      .where('user.email = :email', { email })
      .andWhere('user.deletedAt IS NULL')
      .getOne();
  }

  async updateUser(id: string, data: Partial<User>): Promise<void> {
    await this.userRepo.update(id, data);
  }

  async findByResetToken(token: string): Promise<User | null> {
    return this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.resetPasswordToken')
      .addSelect('user.resetPasswordExpiresAt')
      .where('user.resetPasswordToken = :token', { token })
      .andWhere('user.deletedAt IS NULL')
      .getOne();
  }

  async createRefreshToken(data: {
    token: string;
    userId: string;
    expiresAt: Date;
    deviceId?: string | null;
  }): Promise<RefreshToken> {
    const refreshToken = this.tokenRepo.create(data);
    return this.tokenRepo.save(refreshToken);
  }

  async findValidRefreshToken(token: string): Promise<RefreshToken | null> {
    return this.tokenRepo.findOne({
      where: {
        token,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      relations: {
        user: true,
      } as any,
    });
  }

  async revokeRefreshToken(id: string): Promise<void> {
    await this.tokenRepo.update(id, { revokedAt: new Date() });
  }

  async revokeAllUserTokens(userId: string): Promise<void> {
    await this.tokenRepo.update(
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }
}
