import type { PagedList, User, UserProfile } from '../domain/entities.js';
import { BusinessError, ConflictError, NotFoundError } from '../domain/errors.js';
import { sha512 } from '../domain/hash.js';
import type { Repositories } from '../infra/mongo/database.js';
import { contains, type PageRequest } from '../infra/mongo/repository.js';
import type { Logger } from '../logger.js';

export interface UserInput {
  name: string;
  email: string;
  profile: UserProfile;
}

/** The password hash never leaves the application layer. */
function toResponse({ publicId, name, email, profile, createdAt, lastUpdated }: User) {
  return { publicId, name, email, profile, createdAt, lastUpdated };
}

export class UserService {
  constructor(
    private readonly repositories: Repositories,
    private readonly logger: Logger,
  ) {}

  async list(
    filter: PageRequest & { query?: string },
  ): Promise<PagedList<ReturnType<typeof toResponse>>> {
    const { items, count } = await this.repositories.users.paginate(
      filter.query?.trim() ? { Name: contains(filter.query) } : {},
      filter,
    );

    return { items: items.map(toResponse), count };
  }

  async get(id: string) {
    return toResponse(await this.require(id));
  }

  async create(input: UserInput & { password: string }, performedBy: string) {
    await this.ensureEmailIsFree(input.email);

    const user = await this.repositories.users.add({
      ...input,
      password: sha512(input.password),
    });
    this.logger.info({ userId: user.publicId, performedBy }, 'User created');

    return toResponse(user);
  }

  async update(id: string, input: UserInput): Promise<void> {
    const user = await this.require(id);
    await this.ensureEmailIsFree(input.email, id);

    await this.repositories.users.update({ ...user, ...input });
  }

  async delete(id: string): Promise<void> {
    if (!(await this.repositories.users.delete(id))) {
      throw new NotFoundError(id);
    }
  }

  async changePassword(id: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.require(id);

    if (user.password !== sha512(currentPassword)) {
      throw new BusinessError('User.InvalidPassword');
    }

    await this.repositories.users.update({ ...user, password: sha512(newPassword) });
    this.logger.info({ userId: id }, 'Password changed');
  }

  private async require(id: string): Promise<User> {
    const user = await this.repositories.users.getById(id);
    if (!user) throw new NotFoundError(id);
    return user;
  }

  private async ensureEmailIsFree(email: string, ownerId?: string): Promise<void> {
    const found = await this.repositories.users.findOne({ Email: email });

    if (found && found.publicId !== ownerId) {
      throw new ConflictError('User.EmailExists', 'ExceptionTitle.ValidationError');
    }
  }
}
