export type AppErrorType =
  | "network"
  | "timeout"
  | "unauthenticated"
  | "forbidden"
  | "bad_request"
  | "quota_exceeded"
  | "server";

export class AppError extends Error {
  type: AppErrorType;
  status?: number;

  constructor(type: AppErrorType, message: string, status?: number) {
    super(message);
    this.name = "AppError";
    this.type = type;
    this.status = status;
  }
}
