const messages = {
  invalid_input: "Provide 1–6,000 characters of synthetic notes and explicitly confirm they are synthetic.",
  invalid_json: "Provide a valid JSON handover request.",
  too_large: "The handover request must be 48 KiB or smaller.",
  cross_origin: "Cross-origin writes are not allowed.",
  unsupported_type: "Use application/json for handover requests.",
  request_timeout: "The handover request took too long to read. Please try again.",
  not_configured: "Live handover structuring is not configured.",
  provider_failed: "The handover provider is unavailable. Please try again.",
  provider_timeout: "The handover provider took too long. Please try again.",
  invalid_output: "The provider did not return a supported extractive handover. Review the source notes and try again.",
} as const;

export type HandoverErrorCode = keyof typeof messages;

export class HandoverError extends Error {
  constructor(public readonly code: HandoverErrorCode) {
    super(messages[code]);
    this.name = "HandoverError";
  }
}

export const HANDOVER_ERROR_STATUS: Record<HandoverErrorCode, number> = {
  invalid_input: 400, invalid_json: 400, too_large: 413,
  cross_origin: 403, unsupported_type: 415, request_timeout: 408,
  not_configured: 503, provider_failed: 502, provider_timeout: 504, invalid_output: 502,
};
