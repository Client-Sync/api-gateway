import { BaseService } from '../../../common/base/base.service.js';
import { PaginationOptions } from '../../../common/base/base.repository.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { User } from '../entities/user.entity.js';
import { UserRepository } from '../repositories/user.repository.js';

export class UserService extends BaseService {
  constructor(private readonly userRepo = new UserRepository()) {
    super();
  }

  createUser = (data: Partial<User>) =>
    this.safeExecute(async () => {
      if (!data.email) {
        throw new AppError('Email is required', 400);
      }

      const existing = await this.userRepo.findByEmail(data.email);

      if (existing) {
        throw new AppError('User already exists', 409);
      }

      const user = await this.userRepo.createEntity(data);

      this.logger.info(`User created: ${user.id}`);

      return user;
    }, 'UserService.createUser');

  getUsers = (pagination?: PaginationOptions) =>
    this.safeExecute(async () => {
      const result = await this.userRepo.findAllUsers(pagination);

      this.logger.info(
        `Fetched users: ${result.data.length} of ${result.meta.total}`,
      );

      return result;
    }, 'UserService.getUsers');

  getUserById = (id: string) =>
    this.safeExecute(async () => {
      const user = await this.userRepo.findById(id);

      if (!user) {
        throw new AppError('User not found', 404);
      }

      return user;
    }, 'UserService.getUserById');

  updateUser = (id: string, data: Partial<User>) =>
    this.safeExecute(async () => {
      const existing = await this.userRepo.findById(id);

      if (!existing) {
        throw new AppError('User not found', 404);
      }

      if (data.email && data.email !== existing.email) {
        const emailTaken = await this.userRepo.findByEmail(data.email);

        if (emailTaken) {
          throw new AppError('Email already in use', 409);
        }
      }

      const updated = await this.userRepo.update(id, data);

      this.logger.info(`User updated: ${id}`);

      return updated;
    }, 'UserService.updateUser');

  updateAvatar = (id: string, avatarUrl: string) =>
    this.safeExecute(async () => {
      const user = await this.getUserById(id);
      if (!user) throw new AppError('User not found', 404);

      user.avatarUrl = avatarUrl;
      return this.userRepo.save(user);
    }, 'UserService.updateAvatar');

  updateProfile = (
    id: string,
    data: { name?: string; bio?: string; avatarUrl?: string },
  ) =>
    this.safeExecute(async () => {
      const user = await this.getUserById(id);
      if (!user) throw new AppError('User not found', 404);

      if (data.name) user.name = data.name;
      if (data.bio !== undefined) user.bio = data.bio;
      if (data.avatarUrl) user.avatarUrl = data.avatarUrl;

      return this.userRepo.save(user);
    }, 'UserService.updateProfile');

  deleteUser = (id: string) =>
    this.safeExecute(async () => {
      const existing = await this.userRepo.findById(id);

      if (!existing) {
        throw new AppError('User not found', 404);
      }

      await this.userRepo.delete(id);

      this.logger.info(`User soft-deleted: ${id}`);
    }, 'UserService.deleteUser');
}
