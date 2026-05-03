export class AppError extends Error {
  public readonly isOperational: boolean;

  constructor(
    public override message: string,
    public statusCode = 400,
    isOperational = true,
  ) {
    super(message);
    this.isOperational = isOperational;

    Object.setPrototypeOf(this, AppError.prototype);
  }
}
