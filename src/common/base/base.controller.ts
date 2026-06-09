import { Response } from 'express';

export const FORMATTED_RESPONSE = Symbol('FORMATTED_RESPONSE');

export class BaseController {
  protected sendResponse(
    res: Response,
    data: unknown,
    message = 'Success',
    statusCode = 200,
  ) {
    const body = {
      success: true,
      statusCode,
      message,
      data,
      [FORMATTED_RESPONSE]: true,
    };

    return res.status(statusCode).json(body);
  }
}
