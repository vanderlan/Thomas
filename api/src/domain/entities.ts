export interface BaseEntity {
  publicId: string;
  createdAt: Date;
  lastUpdated: Date;
}

export const Role = { Admin: 'admin', Operator: 'operator' } as const;
export type RoleName = (typeof Role)[keyof typeof Role];

export const UserProfile = { Admin: 1, Operator: 2 } as const;
export type UserProfile = (typeof UserProfile)[keyof typeof UserProfile];

export function roleOf(profile: UserProfile): RoleName {
  return profile === UserProfile.Admin ? Role.Admin : Role.Operator;
}

export const ErrorLogStatus = { New: 1, Recurring: 2, Resolved: 3, Reopened: 4 } as const;
export type ErrorLogStatus = (typeof ErrorLogStatus)[keyof typeof ErrorLogStatus];

export interface User extends BaseEntity {
  name: string;
  email: string;
  profile: UserProfile;
  password: string;
}

export interface RefreshToken extends BaseEntity {
  refreshtoken: string;
  email: string;
}

export interface GitHubKeys {
  accessToken: string;
  privateKey: string | null;
}

/** A project of the portfolio, whose errors are collected from NewRelic. */
export interface Project extends BaseEntity {
  name: string;
  description: string | null;
  /** Either the entity GUID or the numeric APM application id. */
  newRelicId: string;
  /** In the "owner/repository" format. */
  gitHubRepository: string;
  gitHubKeys: GitHubKeys;
  /** The base branch of the future Pull Requests. */
  priorityBranch: string;
  /** Upper bound of the last synchronized window; null while never synchronized. */
  lastErrorSyncAt: Date | null;
}

/** Groups every occurrence of the same error (fingerprint) of a project. */
export interface ErrorLog extends BaseEntity {
  projectId: string;
  fingerprint: string;
  errorClass: string;
  /** Message, stack trace and transaction are those of the most recent occurrence. */
  message: string | null;
  stackTrace: string | null;
  transactionName: string | null;
  newRelicErrorGroupId: string | null;
  status: ErrorLogStatus;
  occurrences: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
  resolvedAt: Date | null;
}

export type NewEntity<T extends BaseEntity> = Omit<T, keyof BaseEntity>;

export interface NewRelicErrorEvent {
  timestamp: Date;
  errorClass: string | null;
  message: string | null;
  transactionName: string | null;
  stackTrace: string | null;
  errorGroupId: string | null;
}

export interface ErrorProvider {
  getErrors(
    newRelicId: string,
    since: Date,
    until: Date,
    signal?: AbortSignal,
  ): Promise<NewRelicErrorEvent[]>;
}

export interface PagedList<T> {
  items: T[];
  count: number;
}
