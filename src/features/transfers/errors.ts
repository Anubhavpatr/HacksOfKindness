import type { DraftFieldErrors } from "./validation";

const messages = {
  invalid: "Check the draft fields and try again. Only the three editable fields are accepted.",
  invalid_id: "Invalid transfer ID.",
  not_found: "Transfer draft not found.",
  conflict: "This transfer is no longer a draft and cannot be edited.",
  unavailable: "Transfers are temporarily unavailable. Please try again.",
} as const;

export class TransferError extends Error {
  constructor(
    public readonly code: keyof typeof messages,
    public readonly fieldErrors?: DraftFieldErrors,
  ) {
    super(messages[code]);
    this.name = "TransferError";
  }
}
