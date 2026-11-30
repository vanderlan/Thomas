import type { ErrorLogSyncConfig } from '../config.js';
import {
  ErrorLogStatus,
  type ErrorProvider,
  type NewRelicErrorEvent,
  type Project,
} from '../domain/entities.js';
import { registerOccurrences } from '../domain/error-log.js';
import { NotFoundError } from '../domain/errors.js';
import { computeFingerprint, UNKNOWN_ERROR_CLASS } from '../domain/fingerprint.js';
import type { Repositories } from '../infra/mongo/database.js';
import type { Logger } from '../logger.js';

export interface SyncSummary {
  projectId: string;
  projectName: string;
  since: Date;
  until: Date;
  eventsProcessed: number;
  newErrors: number;
  updatedErrors: number;
}

export type SyncListener = (summary: SyncSummary) => void | Promise<void>;

export class ErrorSyncService {
  constructor(
    private readonly repositories: Repositories,
    private readonly errorProvider: ErrorProvider,
    private readonly config: ErrorLogSyncConfig,
    private readonly logger: Logger,
    /**
     * Extension point of the pipeline: the future GitHub integration (deciding whether to open
     * a Pull Request) plugs in here.
     */
    private readonly onSynchronized: SyncListener = (summary) =>
      logger.info({ summary }, 'Project errors synchronized'),
    private readonly now: () => Date = () => new Date(),
  ) {}

  async syncProject(projectId: string, signal?: AbortSignal): Promise<SyncSummary> {
    const project = await this.repositories.projects.getById(projectId);
    if (!project) throw new NotFoundError(projectId);

    const { since, until } = this.window(project);
    const events = await this.errorProvider.getErrors(project.newRelicId, since, until, signal);
    const counts = await this.updateKnowledgeBase(project.publicId, events);

    // Only the sync marker is written, so edits made while NewRelic was queried are preserved.
    await this.repositories.projects.collection.updateOne(
      { _id: project.publicId },
      { $set: { LastErrorSyncAt: until, LastUpdated: this.now() } },
    );

    const summary: SyncSummary = {
      projectId: project.publicId,
      projectName: project.name,
      since,
      until,
      eventsProcessed: events.length,
      ...counts,
    };
    await this.onSynchronized(summary);

    return summary;
  }

  /** Each project is isolated: a failure does not stop the others. */
  async syncAll(signal?: AbortSignal) {
    const projects = await this.repositories.projects.find({}, { CreatedAt: 1 });
    const synchronizedProjects: SyncSummary[] = [];
    const failedProjects: string[] = [];

    for (const project of projects) {
      signal?.throwIfAborted();

      try {
        synchronizedProjects.push(await this.syncProject(project.publicId, signal));
      } catch (error) {
        if (signal?.aborted) throw error;
        this.logger.error(
          { err: error, projectId: project.publicId },
          'Error when synchronizing the errors of a project',
        );
        failedProjects.push(project.publicId);
      }
    }

    return { synchronizedProjects, failedProjects };
  }

  /** Each execution collects since the previous one; the first one uses the lookback window. */
  private window(project: Project): { since: Date; until: Date } {
    const until = this.now();
    const since =
      project.lastErrorSyncAt ??
      new Date(until.getTime() - this.config.initialLookbackMinutes * 60_000);

    return { since: since > until ? until : since, until };
  }

  private async updateKnowledgeBase(projectId: string, events: NewRelicErrorEvent[]) {
    const groups = Map.groupBy(events, (event) =>
      computeFingerprint(event.errorClass, event.message),
    );
    const known = new Map(
      (
        await this.repositories.errorLogs.find({
          ProjectId: projectId,
          Fingerprint: { $in: [...groups.keys()] },
        })
      ).map((errorLog) => [errorLog.fingerprint, errorLog]),
    );
    let newErrors = 0;
    let updatedErrors = 0;

    for (const [fingerprint, group] of groups) {
      const occurrences = group.toSorted((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
      const first = occurrences[0]!;
      const latest = occurrences.at(-1)!;
      const sample = {
        message: latest.message,
        stackTrace: latest.stackTrace,
        transactionName: latest.transactionName,
        newRelicErrorGroupId: latest.errorGroupId,
      };
      const errorLog = known.get(fingerprint);

      if (errorLog) {
        registerOccurrences(errorLog, occurrences.length, latest.timestamp, sample);
        await this.repositories.errorLogs.update(errorLog);
        updatedErrors++;
      } else {
        await this.repositories.errorLogs.add({
          ...sample,
          projectId,
          fingerprint,
          errorClass: latest.errorClass?.trim() || UNKNOWN_ERROR_CLASS,
          status: ErrorLogStatus.New,
          occurrences: occurrences.length,
          firstSeenAt: first.timestamp,
          lastSeenAt: latest.timestamp,
          resolvedAt: null,
        });
        newErrors++;
      }
    }

    return { newErrors, updatedErrors };
  }
}
