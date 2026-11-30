import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorLogStatus } from '../../src/domain/entities.js';
import { errorEvent, projectRequest, startTestApi, userRequest, type TestApi } from './setup.js';

let api: TestApi;

beforeAll(async () => {
  api = await startTestApi();
});
afterAll(async () => {
  await api?.stop();
});

const createProject = async () =>
  (await api.client.post('/Projects').send(projectRequest()).expect(201)).body;
const createUser = async (profile = 1) => {
  const input = userRequest(profile);
  const { body } = await api.client.post('/Users').send(input).expect(201);
  return { ...input, publicId: body.publicId as string, lastUpdated: body.lastUpdated as string };
};
const errorLogsOf = async (projectId: string, extra = '') =>
  (await api.client.get(`/ErrorLogs?ProjectId=${projectId}${extra}`).expect(200)).body;
const syncProject = async (projectId: string) =>
  (await api.client.post(`/Projects/${projectId}/Errors/Sync`).expect(200)).body;
const asUser = (token: string) => request.agent(api.app).set('Authorization', `Bearer ${token}`);

describe('auth', () => {
  it.each([
    [{ email: 'invalid@example.com', password: '1233' }, 401],
    [{ email: null, password: '' }, 401],
    [{ email: { $ne: null }, password: { $ne: null } }, 400],
  ])('rejects the credentials %j', async (credentials, status) => {
    await api.anonymous.post('/Auth/Login').send(credentials).expect(status);
  });

  it.each([[{ token: '1233', refreshToken: 'invalid' }], [{ token: '', refreshToken: null }]])(
    'rejects the refresh request %j',
    async (body) => {
      await api.anonymous.post('/Auth/RefreshToken').send(body).expect(401);
    },
  );

  it('rotates the refresh token, which can only be used once', async () => {
    const user = await createUser();
    const first = await api.login(user.email, user.password);

    const second = await api.anonymous.post('/Auth/RefreshToken').send(first).expect(200);
    expect(second.body.refreshToken).not.toBe(first.refreshToken);
    await api.anonymous.post('/Auth/RefreshToken').send(first).expect(401);
    await api.anonymous.post('/Auth/RefreshToken').send(second.body).expect(200);
  });

  it('localizes the messages', async () => {
    const { body } = await api.anonymous
      .post('/Auth/Login')
      .set('Accept-Language', 'pt-BR')
      .send({ email: 'x@example.com', password: 'x' })
      .expect(401);

    expect(body).toEqual({
      title: 'Erro de Autenticação',
      notificationType: 'ERROR',
      errors: ['Usuário e senha inválidos'],
    });
  });
});

describe('users', () => {
  it('lists and filters without exposing password hashes', async () => {
    const { body } = await api.client.get('/Users?filter.Query=Test%20Admin').expect(200);

    expect(body.count).toBe(1);
    expect(body.items[0].email).toBe(api.admin.email);
    expect(body.items[0]).not.toHaveProperty('password');
  });

  it('creates, updates and deletes a user', async () => {
    const user = await createUser();
    await api.client.post('/Users').send(user).expect(409);

    const update = { name: 'Renamed', email: `${randomUUID()}@example.com`, profile: 2 };
    await api.client.put(`/Users/${user.publicId}`).send(update).expect(202);
    const { body } = await api.client.get(`/Users/${user.publicId}`).expect(200);
    expect(body).toMatchObject(update);

    await api.client.delete(`/Users/${user.publicId}`).expect(204);
    await api.client.get(`/Users/${user.publicId}`).expect(404);
    await api.client.delete(`/Users/${user.publicId}`).expect(404);
  });

  it('changes the password of the signed in user', async () => {
    const user = await createUser(2);
    const client = asUser((await api.login(user.email, user.password)).token);
    const change = { newPassword: 'new-pass', newPasswordConfirm: 'new-pass' };

    await client
      .patch('/Users/Me/Password')
      .send({ ...change, currentPassword: 'wrong' })
      .expect(400);
    await client
      .patch('/Users/Me/Password')
      .send({ ...change, currentPassword: user.password, newPasswordConfirm: 'other' })
      .expect(400);
    await client
      .patch('/Users/Me/Password')
      .send({ ...change, currentPassword: user.password })
      .expect(202);
    await api.login(user.email, 'new-pass');
  });
});

describe('authorization', () => {
  it('requires a valid token', async () => {
    await api.anonymous.get('/Projects').expect(401);
    await asUser('not-a-token').get('/Projects').expect(401);
  });

  it('limits operators to reading the knowledge base', async () => {
    const user = await createUser(2);
    const operator = asUser((await api.login(user.email, user.password)).token);

    await operator.get('/ErrorLogs').expect(200);
    await operator.get('/Projects').expect(403);
    await operator.get('/Users').expect(403);
    await operator.patch(`/ErrorLogs/${randomUUID()}/Resolve`).expect(403);
  });
});

describe('projects', () => {
  it('creates a project without ever returning the keys', async () => {
    const input = projectRequest();
    const response = await api.client.post('/Projects').send(input).expect(201);
    const { gitHubKeys, ...expected } = input;

    expect(response.body).toMatchObject({ ...expected, lastErrorSyncAt: null });
    expect(response.text).not.toContain(gitHubKeys.accessToken);
    expect(response.text).not.toContain('gitHubKeys');
    const { body } = await api.client.get(`/Projects/${response.body.publicId}`).expect(200);
    expect(body.hasGitHubKeys).toBe(true);
    await api.client.post('/Projects').send(input).expect(409);
  });

  it.each([
    { name: '' },
    { newRelicId: '' },
    { gitHubRepository: '' },
    { gitHubRepository: 'https://example.com/owner/repo' },
    { gitHubKeys: { accessToken: '' } },
    { gitHubKeys: null },
    { priorityBranch: '' },
  ])('rejects %j', async (invalid) => {
    await api.client
      .post('/Projects')
      .send({ ...projectRequest(), ...invalid })
      .expect(400);
  });

  it('filters by name, treating the term literally', async () => {
    const project = await createProject();

    const found = await api.client
      .get(`/Projects?Query=${encodeURIComponent(project.name)}`)
      .expect(200);
    expect(found.body.count).toBe(1);
    const none = await api.client.get('/Projects?Query=.*').expect(200);
    expect(none.body.count).toBe(0);
  });

  it('keeps the current keys when an update omits them', async () => {
    const project = await createProject();
    const { gitHubKeys: _omitted, ...update } = projectRequest();

    await api.client.put(`/Projects/${project.publicId}`).send(update).expect(202);
    const { body } = await api.client.get(`/Projects/${project.publicId}`).expect(200);

    expect(body).toMatchObject({ ...update, hasGitHubKeys: true });
  });

  it('returns 404 for unknown projects', async () => {
    const id = randomUUID();

    await api.client.get(`/Projects/${id}`).expect(404);
    await api.client.put(`/Projects/${id}`).send(projectRequest()).expect(404);
    await api.client.delete(`/Projects/${id}`).expect(404);
    await api.client.post(`/Projects/${id}/Errors/Sync`).expect(404);
  });
});

describe('error logs', () => {
  it('registers new errors, then updates the known ones since the last sync', async () => {
    const project = await createProject();
    const repeated = errorEvent('InvalidOperation', 'Sequence 1 is empty');
    api.errorProvider.events.set(project.newRelicId, [repeated]);
    const first = await syncProject(project.publicId);
    expect(first).toMatchObject({ eventsProcessed: 1, newErrors: 1, updatedErrors: 0 });

    api.errorProvider.events.set(project.newRelicId, [
      repeated,
      repeated,
      errorEvent('ArgumentError', 'Value cannot be null'),
    ]);
    const second = await syncProject(project.publicId);

    expect(second).toMatchObject({ newErrors: 1, updatedErrors: 1, since: first.until });
    const { items, count } = await errorLogsOf(project.publicId);
    expect(count).toBe(2);
    expect(items).toContainEqual(
      expect.objectContaining({
        errorClass: 'InvalidOperation',
        occurrences: 3,
        status: ErrorLogStatus.Recurring,
      }),
    );
    expect(items[0]).not.toHaveProperty('stackTrace');
  });

  it('shows details, filters, resolves and reopens', async () => {
    const project = await createProject();
    const event = errorEvent('SocketError', 'Connection refused');
    api.errorProvider.events.set(project.newRelicId, [event]);
    await syncProject(project.publicId);

    expect((await errorLogsOf(project.publicId, '&Query=socket')).count).toBe(1);
    expect((await errorLogsOf(project.publicId, '&Status=3')).count).toBe(0);
    const [listed] = (await errorLogsOf(project.publicId, '&Status=1')).items;

    const url = `/ErrorLogs/${listed.publicId}`;
    expect((await api.client.get(url).expect(200)).body).toMatchObject({
      stackTrace: event.stackTrace,
      newRelicErrorGroupId: 'group-1',
      firstSeenAt: event.timestamp.toISOString(),
    });

    await api.client.patch(`${url}/Resolve`).expect(202);
    await api.client.patch(`${url}/Resolve`).expect(400);
    await syncProject(project.publicId);
    expect((await api.client.get(url)).body).toMatchObject({
      status: ErrorLogStatus.Reopened,
      occurrences: 2,
    });
  });

  it('removes the knowledge base together with its project', async () => {
    const project = await createProject();
    api.errorProvider.events.set(project.newRelicId, [errorEvent('E', 'boom')]);
    await syncProject(project.publicId);

    await api.client.delete(`/Projects/${project.publicId}`).expect(204);

    expect((await errorLogsOf(project.publicId)).count).toBe(0);
  });

  it('keeps synchronizing the other projects when one fails', async () => {
    const broken = await createProject();
    const healthy = await createProject();
    const original = api.errorProvider.getErrors.bind(api.errorProvider);
    api.errorProvider.getErrors = (id, since, until) =>
      id === broken.newRelicId ? Promise.reject(new Error('boom')) : original(id, since, until);

    const result = await api.sync.syncAll();
    api.errorProvider.getErrors = original;

    expect(result.failedProjects).toEqual([broken.publicId]);
    expect(result.synchronizedProjects.map((summary) => summary.projectId)).toContain(
      healthy.publicId,
    );
  });
});

describe('infrastructure', () => {
  it('stores documents with the established layout', async () => {
    const project = await createProject();
    const document = await api.database.db.collection('Project').findOne({ Name: project.name });

    expect(document).toMatchObject({
      _id: project.publicId,
      GitHubKeys: { PrivateKey: null },
      LastErrorSyncAt: null,
    });
  });

  it('exposes health, documentation and version checks', async () => {
    await api.anonymous.get('/health').expect(200);
    await api.anonymous.get('/swagger/').expect(200);
    await api.client.get('/Projects').set('x-api-version', '2.0').expect(400);
  });
});
