import { Repository } from 'typeorm';
import {
  BaseRepository,
  PaginationOptions,
} from '../../../common/base/base.repository.js';
import { AppDataSource } from '../../../config/data-source.js';
import { User } from '../entities/user.entity.js';

export class UserRepository extends BaseRepository<User> {
  private ormRepo: Repository<User>;

  constructor() {
    const repo = AppDataSource.getRepository(User);
    super(repo);
    this.ormRepo = repo;
  }

  findByEmail(email: string) {
    return this.ormRepo.findOne({
      where: { email },
    });
  }

  async findAllUsers(options?: PaginationOptions) {
    return this.findAll(options);
  }
}
