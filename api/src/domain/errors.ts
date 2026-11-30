import type { MessageKey } from '../i18n/messages.js';

/** Expected failures, translated into HTTP responses by the error handler. */
export class BusinessError extends Error {
  readonly status: number = 400;

  constructor(
    readonly detail: MessageKey | { text: string },
    readonly title?: MessageKey | { text: string },
  ) {
    super(typeof detail === 'string' ? detail : detail.text);
    this.name = new.target.name;
  }
}

export class NotFoundError extends BusinessError {
  override readonly status = 404;

  constructor(id: string) {
    super({ text: `Resource Not Found with id: ${id}` });
  }
}

export class ConflictError extends BusinessError {
  override readonly status = 409;
}

export class UnauthorizedUserError extends BusinessError {
  override readonly status = 401;
}

/** An external service failed: not the user's fault, but not an internal error either. */
export class IntegrationError extends BusinessError {
  override readonly status = 502;

  constructor(message: string, title = 'Integration Error', options?: ErrorOptions) {
    super({ text: message }, { text: title });
    this.cause = options?.cause;
  }
}

export class NewRelicApiError extends IntegrationError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, 'NewRelic Integration Error', options);
  }
}
