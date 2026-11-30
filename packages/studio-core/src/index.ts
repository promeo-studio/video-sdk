export * from "./ports.js";
export * from "./changes.js";
export class StudioError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "StudioError";
  }
}
export * from "./editor-services.js";
