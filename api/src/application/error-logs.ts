import { ErrorLogStatus, type ErrorLog, type PagedList } from '../domain/entities.js';
import { BusinessError, NotFoundError } from '../domain/errors.js';
import type { Repositories } from '../infra/mongo/database.js';
import { contains, type PageRequest } from '../infra/mongo/repository.js';

export interface ErrorLogFilter extends PageRequest {
  projectId?: string;
  status?: ErrorLogStatus;
  query?: string;
}

/** The listing omits the heavy details. */
function toListItem({ stackTrace: _s, newRelicErrorGroupId: _g, ...item }: ErrorLog) {
  return item;
}

export class ErrorLogService {
  constructor(private readonly repositories: Repositories) {}

  async list(filter: ErrorLogFilter): Promise<PagedList<ReturnType<typeof toListItem>>> {
    const query = filter.query?.trim() ? contains(filter.query) : null;
    const { items, count } = await this.repositories.errorLogs.paginate(
      {
        ...(filter.projectId?.trim() && { ProjectId: filter.projectId }),
        ...(filter.status !== undefined && { Status: filter.status }),
        ...(query && { $or: [{ ErrorClass: query }, { Message: query }] }),
      },
      filter,
      { LastSeenAt: -1 },
    );

    return { items: items.map(toListItem), count };
  }

  async get(id: string): Promise<ErrorLog> {
    const errorLog = await this.repositories.errorLogs.getById(id);
    if (!errorLog) throw new NotFoundError(id);
    return errorLog;
  }

  async resolve(id: string): Promise<void> {
    const errorLog = await this.get(id);

    if (errorLog.status === ErrorLogStatus.Resolved) {
      throw new BusinessError('ErrorLog.AlreadyResolved', 'ExceptionTitle.ValidationError');
    }

    await this.repositories.errorLogs.update({
      ...errorLog,
      status: ErrorLogStatus.Resolved,
      resolvedAt: new Date(),
    });
  }
}
