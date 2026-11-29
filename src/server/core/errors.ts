/**
 * Domain errors → stable i18n codes (`errors.<code>`). Never leak internals to the client (docs/12 §5).
 */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    readonly params: Record<string, string | number> = {},
    readonly status = 422,
  ) {
    super(code);
    this.name = 'DomainError';
  }
}

/** Optimistic-concurrency conflict (docs/14 §1): record changed since it was read. */
export class ConflictError extends DomainError {
  constructor(readonly current?: unknown) {
    super('conflict', {}, 409);
    this.name = 'ConflictError';
  }
}

export class StepUpRequiredError extends DomainError {
  constructor() {
    super('stepUpRequired', {}, 401);
    this.name = 'StepUpRequiredError';
  }
}

export class PlanLimitError extends DomainError {
  constructor(kind: 'students' | 'branches' | 'storage', limit: number) {
    super('planLimit', { kind, limit }, 402);
  }
}
