import type { GitHubKeys, PagedList, Project } from '../domain/entities.js';
import { ConflictError, NotFoundError } from '../domain/errors.js';
import type { Repositories } from '../infra/mongo/database.js';
import { contains, type PageRequest } from '../infra/mongo/repository.js';

export interface ProjectInput {
  name: string;
  description: string | null;
  newRelicId: string;
  gitHubRepository: string;
  priorityBranch: string;
}

/** The GitHub keys are write-only: they are never part of a response. */
function toResponse({ gitHubKeys: _secret, ...project }: Project) {
  return project;
}

function trimmed(input: ProjectInput): ProjectInput {
  return {
    name: input.name.trim(),
    description: input.description,
    newRelicId: input.newRelicId.trim(),
    gitHubRepository: input.gitHubRepository.trim(),
    priorityBranch: input.priorityBranch.trim(),
  };
}

export class ProjectService {
  constructor(private readonly repositories: Repositories) {}

  async list(
    filter: PageRequest & { query?: string },
  ): Promise<PagedList<ReturnType<typeof toResponse>>> {
    const { items, count } = await this.repositories.projects.paginate(
      filter.query?.trim() ? { Name: contains(filter.query) } : {},
      filter,
    );

    return { items: items.map(toResponse), count };
  }

  async get(id: string) {
    const project = await this.require(id);

    return { ...toResponse(project), hasGitHubKeys: !!project.gitHubKeys?.accessToken?.trim() };
  }

  async create(input: ProjectInput, gitHubKeys: GitHubKeys) {
    const values = trimmed(input);
    await this.ensureNameIsFree(values.name);

    return toResponse(
      await this.repositories.projects.add({ ...values, gitHubKeys, lastErrorSyncAt: null }),
    );
  }

  /** The keys are only replaced when informed, so clients need not resend secrets. */
  async update(id: string, input: ProjectInput, gitHubKeys: GitHubKeys | null): Promise<void> {
    const project = await this.require(id);
    const values = trimmed(input);
    await this.ensureNameIsFree(values.name, id);

    await this.repositories.projects.update({
      ...project,
      ...values,
      gitHubKeys: gitHubKeys ?? project.gitHubKeys,
    });
  }

  /** The knowledge base of the project is removed together with it. */
  async delete(id: string): Promise<void> {
    await this.require(id);
    await this.repositories.errorLogs.collection.deleteMany({ ProjectId: id });
    await this.repositories.projects.delete(id);
  }

  private async require(id: string): Promise<Project> {
    const project = await this.repositories.projects.getById(id);
    if (!project) throw new NotFoundError(id);
    return project;
  }

  private async ensureNameIsFree(name: string, ownerId?: string): Promise<void> {
    const found = await this.repositories.projects.findOne({ Name: name });

    if (found && found.publicId !== ownerId) {
      throw new ConflictError('Project.NameExists', 'ExceptionTitle.ValidationError');
    }
  }
}
