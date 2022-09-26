import { Request, Response } from "express";
import { Session, SessionData } from "express-session";

export interface Context {
  req: Request & {
    session: Session & Partial<SessionData> & { userID?: string };
  };
  res: Response;
}
