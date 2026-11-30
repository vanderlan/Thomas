import { MongoClient, MongoServerError, type Db } from 'mongodb';
import type { Config } from '../../config.js';
import {
  UserProfile,
  type ErrorLog,
  type Project,
  type RefreshToken,
  type User,
} from '../../domain/entities.js';
import { sha512 } from '../../domain/hash.js';
import type { Logger } from '../../logger.js';
import { Repository } from './repository.js';

export interface Repositories {
  users: Repository<User>;
  refreshTokens: Repository<RefreshToken>;
  projects: Repository<Project>;
  errorLogs: Repository<ErrorLog>;
}

export interface Database {
  db: Db;
  repositories: Repositories;
  close(): Promise<void>;
}

export async function connectDatabase(mongo: Config['mongo']): Promise<Database> {
  const client = new MongoClient(mongo.uri, { ignoreUndefined: false });
  await client.connect();
  const db = client.db(mongo.database ?? undefined);

  return {
    db,
    repositories: {
      users: new Repository<User>(db, 'User'),
      refreshTokens: new Repository<RefreshToken>(db, 'RefreshToken'),
      projects: new Repository<Project>(db, 'Project'),
      errorLogs: new Repository<ErrorLog>(db, 'ErrorLog'),
    },
    close: () => client.close(),
  };
}

export function isDuplicateKey(error: unknown): boolean {
  return error instanceof MongoServerError && error.code === 11000;
}

/** There are no migrations: indexes and the first administrator are ensured on every startup. */
export async function initializeDatabase(
  { repositories }: Database,
  admin: Config['admin'],
  logger: Logger,
): Promise<void> {
  const { users, refreshTokens, projects, errorLogs } = repositories;

  await users.collection.createIndex({ Email: 1 }, { name: 'IX_User_Email', unique: true });
  await refreshTokens.collection.createIndex(
    { Email: 1 },
    { name: 'IX_RefreshToken_Email', unique: true },
  );
  await refreshTokens.collection.createIndex(
    { Refreshtoken: 1 },
    { name: 'IX_RefreshToken_Refreshtoken', unique: true },
  );
  await projects.collection.createIndex({ Name: 1 }, { name: 'IX_Project_Name', unique: true });
  await errorLogs.collection.createIndex(
    { ProjectId: 1, Fingerprint: 1 },
    { name: 'IX_ErrorLog_ProjectId_Fingerprint', unique: true },
  );
  await errorLogs.collection.createIndex(
    { ProjectId: 1, LastSeenAt: -1 },
    { name: 'IX_ErrorLog_ProjectId_LastSeenAt' },
  );

  if ((await users.collection.countDocuments({}, { limit: 1 })) > 0) {
    return;
  }

  if (!admin) {
    logger.warn('There are no users. Set ADMIN_EMAIL and ADMIN_PASSWORD to create the first one.');
    return;
  }

  try {
    await users.add({
      email: admin.email,
      name: admin.name,
      password: sha512(admin.password),
      profile: UserProfile.Admin,
    });
    logger.info('The administrator user was created');
  } catch (error) {
    if (!isDuplicateKey(error)) {
      throw error;
    }
  }
}
