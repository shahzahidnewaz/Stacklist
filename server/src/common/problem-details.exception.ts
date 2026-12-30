import { HttpException, HttpStatus } from '@nestjs/common';

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  requestId?: string;
  [key: string]: unknown;
}

export interface ProblemOptions {
  code: string;
  title: string;
  detail?: string;
  extra?: Record<string, unknown>;
}

const TYPE_BASE = 'https://stacklist.local/errors/';

export class ProblemException extends HttpException {
  readonly code: string;

  constructor(status: number, options: ProblemOptions) {
    const body: ProblemDetails = {
      type: `${TYPE_BASE}${slug(options.code)}`,
      title: options.title,
      status,
      code: options.code,
      ...(options.detail ? { detail: options.detail } : {}),
      ...options.extra,
    };

    super(body, status);
    this.code = options.code;
  }
}

function slug(code: string): string {
  return code.toLowerCase().replace(/_/g, '-');
}

export const problems = {
  validation(detail: string, extra?: Record<string, unknown>) {
    return new ProblemException(HttpStatus.BAD_REQUEST, {
      code: 'VALIDATION_FAILED',
      title: 'The request is not valid',
      detail,
      extra,
    });
  },

  currentPasswordWrong() {
    return new ProblemException(HttpStatus.BAD_REQUEST, {
      code: 'CURRENT_PASSWORD_WRONG',
      title: 'The current password is wrong',
      detail: 'The current password you entered does not match this account.',
    });
  },

  invalidCredentials() {
    return new ProblemException(HttpStatus.UNAUTHORIZED, {
      code: 'INVALID_CREDENTIALS',
      title: 'Email or password is wrong',
      detail: 'The email or password is incorrect.',
    });
  },

  unauthenticated(detail = 'A valid access token is required.') {
    return new ProblemException(HttpStatus.UNAUTHORIZED, {
      code: 'UNAUTHENTICATED',
      title: 'Not signed in',
      detail,
    });
  },

  forbiddenRole(detail?: string) {
    return new ProblemException(HttpStatus.FORBIDDEN, {
      code: 'FORBIDDEN_ROLE',
      title: 'Your role does not allow this action',
      detail,
    });
  },

  notPm(detail = 'Only a project manager may do this.') {
    return new ProblemException(HttpStatus.FORBIDDEN, {
      code: 'FORBIDDEN_ROLE',
      title: 'Only a project manager may do this',
      detail,
    });
  },

  notMember(detail = 'You are not a member of this project.') {
    return new ProblemException(HttpStatus.FORBIDDEN, {
      code: 'NOT_A_MEMBER',
      title: 'You are not a member of this project',
      detail,
    });
  },

  notAuthor(detail?: string) {
    return new ProblemException(HttpStatus.FORBIDDEN, {
      code: 'NOT_AUTHOR',
      title: 'Only the author may do this',
      detail,
    });
  },

  notFound(detail = 'The requested resource does not exist.') {
    return new ProblemException(HttpStatus.NOT_FOUND, {
      code: 'NOT_FOUND',
      title: 'Not found',
      detail,
    });
  },

  passwordResetRequired() {
    return new ProblemException(HttpStatus.FORBIDDEN, {
      code: 'PASSWORD_RESET_REQUIRED',
      title: 'Set a new password before continuing',
      detail: 'This account still uses a temporary password. Change it to continue.',
    });
  },

  unprocessable(detail: string, extra?: Record<string, unknown>) {
    return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, {
      code: 'VALIDATION_FAILED',
      title: 'The request is not valid',
      detail,
      extra,
    });
  },

  fieldImmutable(field: string) {
    return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, {
      code: 'FIELD_IMMUTABLE',
      title: 'That field cannot be changed',
      detail: `\`${field}\` cannot be changed after creation.`,
      extra: { field },
    });
  },

  assigneeNotMember(detail = 'The assignee must be a member of this project.') {
    return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, {
      code: 'ASSIGNEE_NOT_MEMBER',
      title: 'The assignee is not a member of this project',
      detail,
    });
  },

  invalidPoints(value: number) {
    return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, {
      code: 'INVALID_POINTS',
      title: 'Story points must be 1, 2, 3, 5, 8 or 13',
      detail: `${value} is not an allowed story-point value.`,
      extra: { field: 'storyPoints', allowed: [1, 2, 3, 5, 8, 13] },
    });
  },

  projectKeyTaken(key: string) {
    return new ProblemException(HttpStatus.CONFLICT, {
      code: 'PROJECT_KEY_TAKEN',
      title: 'That project key is already in use',
      detail: `A project with the key ${key} already exists.`,
      extra: { field: 'key' },
    });
  },

  projectArchived(detail = 'An archived project is read-only.') {
    return new ProblemException(HttpStatus.CONFLICT, {
      code: 'PROJECT_ARCHIVED',
      title: 'This project is archived',
      detail,
    });
  },

  versionConflict(current: unknown, changedSince: string[]) {
    return new ProblemException(HttpStatus.CONFLICT, {
      code: 'VERSION_CONFLICT',
      title: 'Someone else changed this issue first',
      detail: 'Re-apply your change on the current version.',
      extra: { issue: current, changedSince },
    });
  },

  preconditionRequired(detail = 'An If-Match header with the issue version is required.') {
    return new ProblemException(HttpStatus.PRECONDITION_REQUIRED, {
      code: 'PRECONDITION_REQUIRED',
      title: 'The If-Match header is required',
      detail,
    });
  },

  sprintEmpty() {
    return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, {
      code: 'SPRINT_EMPTY',
      title: 'The sprint has no issues',
      detail: 'Add at least one issue before starting the sprint.',
    });
  },

  activeSprintExists() {
    return new ProblemException(HttpStatus.CONFLICT, {
      code: 'ACTIVE_SPRINT_EXISTS',
      title: 'This project already has an active sprint',
      detail: 'Complete the active sprint before starting another.',
    });
  },

  sprintNotActive(detail = 'The sprint is not active.') {
    return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, {
      code: 'SPRINT_NOT_ACTIVE',
      title: 'The sprint is not active',
      detail,
    });
  },

  sprintCompleted(detail = 'A completed sprint is read-only.') {
    return new ProblemException(HttpStatus.CONFLICT, {
      code: 'SPRINT_COMPLETED',
      title: 'This sprint is completed',
      detail,
    });
  },

  issueAlreadyInSprint(detail = 'That issue is already in a sprint.') {
    return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, {
      code: 'ISSUE_ALREADY_IN_SPRINT',
      title: 'The issue is already in a sprint',
      detail,
    });
  },

  commentEditWindowExpired() {
    return new ProblemException(HttpStatus.FORBIDDEN, {
      code: 'COMMENT_EDIT_WINDOW_EXPIRED',
      title: 'The edit window has closed',
      detail: 'A comment can only be edited within 15 minutes of posting.',
    });
  },

  linkInvalid(detail = 'An issue cannot link to itself.') {
    return new ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, {
      code: 'LINK_INVALID',
      title: 'That link is not allowed',
      detail,
    });
  },

  methodNotAllowed(detail = 'Activity history is append-only and cannot be changed.') {
    return new ProblemException(HttpStatus.METHOD_NOT_ALLOWED, {
      code: 'METHOD_NOT_ALLOWED',
      title: 'That method is not allowed here',
      detail,
    });
  },

  temporarilyLocked(retryAfterSeconds: number) {
    return new ProblemException(HttpStatus.TOO_MANY_REQUESTS, {
      code: 'TEMPORARILY_LOCKED',
      title: 'Too many failed sign-in attempts',
      detail: `Try again in ${retryAfterSeconds} seconds.`,
      extra: { retryAfter: retryAfterSeconds },
    });
  },

  rateLimited(retryAfterSeconds: number) {
    return new ProblemException(HttpStatus.TOO_MANY_REQUESTS, {
      code: 'RATE_LIMITED',
      title: 'Too many requests',
      detail: `Slow down and try again in ${retryAfterSeconds} seconds.`,
      extra: { retryAfter: retryAfterSeconds },
    });
  },

  invitationAlreadyPending(detail = 'That person already has a pending invitation.') {
    return new ProblemException(HttpStatus.CONFLICT, {
      code: 'INVITATION_PENDING',
      title: 'An invitation is already pending',
      detail,
    });
  },

  needsApproval(detail = 'A project manager must approve this invitation first.') {
    return new ProblemException(HttpStatus.FORBIDDEN, {
      code: 'NEEDS_APPROVAL',
      title: 'This invitation needs approval',
      detail,
    });
  },

  timerRunning(detail = 'The timer is already running on this issue.') {
    return new ProblemException(HttpStatus.CONFLICT, {
      code: 'TIMER_RUNNING',
      title: 'The timer is already running',
      detail,
    });
  },

  timerNotRunning(detail = 'The timer is not running on this issue.') {
    return new ProblemException(HttpStatus.CONFLICT, {
      code: 'TIMER_NOT_RUNNING',
      title: 'The timer is not running',
      detail,
    });
  },

  attachmentTooLarge(detail = 'An attachment may not exceed 5 MB.') {
    return new ProblemException(HttpStatus.PAYLOAD_TOO_LARGE, {
      code: 'ATTACHMENT_TOO_LARGE',
      title: 'The attachment is too large',
      detail,
    });
  },
};
