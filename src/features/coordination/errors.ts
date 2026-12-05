const messages = {
  invalid: "Check the coordination request, ID, role and review confirmation.",
  invalid_json: "Provide a valid JSON coordination request.",
  cross_origin: "Cross-origin writes are not allowed.",
  not_found: "Coordinated transfer not found.",
  request_timeout: "The coordination request took too long to read. Please try again.",
  conflict: "The transfer or task has changed or cannot make this transition. Reload and review it.",
  too_large: "The coordination request body is too large.",
  unsupported_type: "Use application/json for coordination requests.",
  unavailable: "Coordination is temporarily unavailable. Please try again.",
} as const;
export class CoordinationError extends Error {
  constructor(public readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "CoordinationError";
  }
}
export const COORDINATION_ERROR_STATUS: Record<keyof typeof messages, number> = {
  invalid: 400, invalid_json: 400, cross_origin: 403, not_found: 404,
  request_timeout: 408, conflict: 409, too_large: 413, unsupported_type: 415, unavailable: 503,
};
