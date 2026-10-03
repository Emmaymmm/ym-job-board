/** Errors the UI knows how to explain; the message is translated from `code`. */
export const ERROR_CODES = [
  'no_key',
  'rate_limit',
  'refusal',
  'timeout',
  'unreachable',
  'not_found',
  'no_json',
  'bad_json',
  'bad_shape',
  'no_header',
  'not_backup',
  'not_json',
  'google_unavailable',
  'google_retry',
  'google_denied',
  'google_expired',
  'google_no_client',
  'demo_unsupported',
  'missing_jd',
  'missing_resume',
  'missing_facts',
  'export_failed',
  'bad_result',
  'transcription_unavailable',
  'unsupported_file',
  'missing_question',
  // Sprint 6B — recording & transcription
  'transcription_failed',
  'file_too_large',
  'unsupported_media',
  'empty_file',
  'media_missing',
  'permission_denied',
  'no_device',
  'device_busy',
  'device_lost',
  'storage_full',
  'recorder_error',
  'unsupported',
  'insecure',
] as const
export type ErrorCode = (typeof ERROR_CODES)[number]

export const isErrorCode = (v: unknown): v is ErrorCode => (ERROR_CODES as readonly unknown[]).includes(v)

export class CodedError extends Error {
  code: ErrorCode
  constructor(code: ErrorCode, message?: string) {
    super(message ?? code)
    this.code = code
  }
}
