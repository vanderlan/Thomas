type Operation = Record<string, unknown>;

function operation(
  tag: string,
  parameters: string[] = [],
  body?: Record<string, string>,
): Operation {
  return {
    tags: [tag],
    ...(tag === 'Auth' && { security: [] }),
    parameters: parameters.map((name) => ({
      name,
      in: name === 'id' ? 'path' : 'query',
      required: name === 'id',
      schema: { type: 'string' },
    })),
    ...(body && {
      requestBody: {
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: Object.fromEntries(
                Object.entries(body).map(([name, type]) => [name, { type }]),
              ),
            },
          },
        },
      },
    }),
    responses: { default: { description: 'See the README' } },
  };
}

export const openApiDocument = {
  openapi: '3.0.3',
  info: { title: 'Thomas API', version: 'v1' },
  components: {
    securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
  },
  security: [{ bearer: [] }],
  paths: {
    '/Auth/Login': {
      post: operation('Auth', [], { email: 'string', password: 'string' }),
    },
    '/Auth/RefreshToken': {
      post: operation('Auth', [], { token: 'string', refreshToken: 'string' }),
    },
    '/Users': {
      get: operation('Users', ['Page', 'Quantity', 'Query']),
      post: operation('Users', [], {
        name: 'string',
        email: 'string',
        password: 'string',
        profile: 'integer',
      }),
    },
    '/Users/{id}': {
      get: operation('Users', ['id']),
      put: operation('Users', ['id'], { name: 'string', email: 'string', profile: 'integer' }),
      delete: operation('Users', ['id']),
    },
    '/Users/Me/Password': {
      patch: operation('Users', [], {
        currentPassword: 'string',
        newPassword: 'string',
        newPasswordConfirm: 'string',
      }),
    },
    '/Projects': {
      get: operation('Projects', ['Page', 'Quantity', 'Query']),
      post: operation('Projects', [], {
        name: 'string',
        description: 'string',
        newRelicId: 'string',
        gitHubRepository: 'string',
        gitHubKeys: 'object',
        priorityBranch: 'string',
      }),
    },
    '/Projects/{id}': {
      get: operation('Projects', ['id']),
      put: operation('Projects', ['id'], {
        name: 'string',
        description: 'string',
        newRelicId: 'string',
        gitHubRepository: 'string',
        gitHubKeys: 'object',
        priorityBranch: 'string',
      }),
      delete: operation('Projects', ['id']),
    },
    '/Projects/{id}/Errors/Sync': {
      post: operation('Projects', ['id']),
    },
    '/ErrorLogs': {
      get: operation('ErrorLogs', ['Page', 'Quantity', 'Query', 'ProjectId', 'Status']),
    },
    '/ErrorLogs/{id}': {
      get: operation('ErrorLogs', ['id']),
    },
    '/ErrorLogs/{id}/Resolve': {
      patch: operation('ErrorLogs', ['id']),
    },
  },
};
