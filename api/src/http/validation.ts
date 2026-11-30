import type { Request } from 'express';
import { z } from 'zod';
import { ErrorLogStatus, UserProfile } from '../domain/entities.js';
import { translate, type Locale, type MessageKey } from '../i18n/messages.js';

export class ValidationError extends Error {
  constructor(readonly errors: Record<string, string[]>) {
    super('One or more validation errors occurred.');
  }
}

/**
 * Request bodies are checked for type first. Besides catching bad input, this blocks MongoDB
 * operator injection (an object such as {"$ne": null} where a string is expected).
 */
const optionalText = z.string().nullish();

export const schemas = {
  login: z.object({ email: optionalText, password: optionalText }),
  refresh: z.object({ token: optionalText, refreshToken: optionalText }),
  user: z.object({
    name: optionalText,
    email: optionalText,
    password: optionalText,
    profile: z.number().nullish(),
  }),
  password: z.object({
    currentPassword: optionalText,
    newPassword: optionalText,
    newPasswordConfirm: optionalText,
  }),
  project: z.object({
    name: optionalText,
    description: optionalText,
    newRelicId: optionalText,
    gitHubRepository: optionalText,
    gitHubKeys: z.object({ accessToken: optionalText, privateKey: optionalText }).nullish(),
    priorityBranch: optionalText,
  }),
};

export function parseBody<T extends z.ZodType>(schema: T, req: Request): z.infer<T> {
  const result = schema.safeParse(req.body ?? {});

  if (!result.success) {
    const errors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      (errors[issue.path.join('.') || 'body'] ??= []).push(issue.message);
    }
    throw new ValidationError(errors);
  }

  return result.data;
}

class Rules {
  private readonly errors: Record<string, string[]> = {};

  constructor(private readonly locale: Locale) {}

  check(valid: boolean, property: string, message: MessageKey): void {
    if (!valid) (this.errors[property] ??= []).push(translate(message, this.locale));
  }

  required(value: string | null | undefined, property: string, message: MessageKey): void {
    this.check(!!value?.trim(), property, message);
  }

  assert(): void {
    if (Object.keys(this.errors).length > 0) throw new ValidationError(this.errors);
  }
}

export const GITHUB_REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

type ProjectBody = z.infer<typeof schemas.project>;

export function validateProject(body: ProjectBody, keysRequired: boolean, locale: Locale) {
  const rules = new Rules(locale);
  rules.required(body.name, 'Name', 'Project.EmptyName');
  rules.required(body.newRelicId, 'NewRelicId', 'Project.EmptyNewRelicId');
  rules.required(body.gitHubRepository, 'GitHubRepository', 'Project.EmptyGitHubRepository');
  rules.check(
    !body.gitHubRepository?.trim() || GITHUB_REPOSITORY.test(body.gitHubRepository.trim()),
    'GitHubRepository',
    'Project.InvalidGitHubRepository',
  );
  rules.check(!keysRequired || !!body.gitHubKeys, 'GitHubKeys', 'Project.EmptyGitHubKeys');
  if (body.gitHubKeys) {
    rules.required(
      body.gitHubKeys.accessToken,
      'GitHubKeys.AccessToken',
      'Project.EmptyGitHubAccessToken',
    );
  }
  rules.required(body.priorityBranch, 'PriorityBranch', 'Project.EmptyPriorityBranch');
  rules.assert();

  return {
    input: {
      name: body.name!,
      description: body.description ?? null,
      newRelicId: body.newRelicId!,
      gitHubRepository: body.gitHubRepository!,
      priorityBranch: body.priorityBranch!,
    },
    gitHubKeys: body.gitHubKeys
      ? {
          accessToken: body.gitHubKeys.accessToken!,
          privateKey: body.gitHubKeys.privateKey ?? null,
        }
      : null,
  };
}

type UserBody = z.infer<typeof schemas.user>;

export function validateUser(body: UserBody, passwordRequired: boolean, locale: Locale) {
  const rules = new Rules(locale);
  rules.required(body.name, 'Name', 'User.EmptyName');
  rules.required(body.email, 'Email', 'User.EmptyEmail');
  if (passwordRequired) rules.required(body.password, 'Password', 'User.EmptyPassword');
  rules.assert();

  const profile = Object.values(UserProfile).find((value) => value === body.profile);
  if (profile === undefined) {
    throw new ValidationError({ Profile: ['The profile must be 1 (admin) or 2 (operator).'] });
  }

  return { name: body.name!, email: body.email!, password: body.password ?? '', profile };
}

export function validatePasswordChange(body: z.infer<typeof schemas.password>, locale: Locale) {
  const rules = new Rules(locale);
  rules.required(body.currentPassword, 'CurrentPassword', 'User.EmptyPassword');
  rules.required(body.newPassword, 'NewPassword', 'User.InvalidNewPassword');
  rules.required(
    body.newPasswordConfirm,
    'NewPasswordConfirm',
    'User.EmptyNewPasswordConfirmation',
  );
  rules.check(
    body.newPassword === body.newPasswordConfirm,
    'NewPassword',
    'User.PasswordConfirmationDifferent',
  );
  rules.assert();

  return { currentPassword: body.currentPassword!, newPassword: body.newPassword! };
}

/** Query parameters are matched case insensitively, with an optional "filter." prefix. */
export function parseFilter(req: Request) {
  const values = new Map<string, string>();
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value === 'string') values.set(key.toLowerCase().replace(/^filter\./, ''), value);
  }

  const positive = (name: string, fallback: number): number => {
    const raw = values.get(name);
    if (!raw) return fallback;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1 || value > 1_000_000) {
      throw new ValidationError({ [name]: [`The value "${raw}" is not valid.`] });
    }
    return value;
  };

  const rawStatus = values.get('status')?.toLowerCase();
  const status = Object.entries(ErrorLogStatus).find(
    ([name, value]) => name.toLowerCase() === rawStatus || String(value) === rawStatus,
  )?.[1];
  if (rawStatus && status === undefined) {
    throw new ValidationError({ status: [`The value "${rawStatus}" is not valid.`] });
  }

  return {
    page: positive('page', 1),
    quantity: positive('quantity', 10),
    query: values.get('query'),
    projectId: values.get('projectid'),
    status,
  };
}
