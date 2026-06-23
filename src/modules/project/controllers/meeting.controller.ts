import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { SubscriptionPlan } from '../../organization/entities/subscription.entity.js';
import { MeetingService } from '../services/meeting.service.js';

export class MeetingController extends BaseController {
  constructor(private readonly service = new MeetingService()) {
    super();
  }

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const plan =
        (req.subscription?.plan as SubscriptionPlan) || SubscriptionPlan.FREE;
      const result = await this.service.createMeeting({
        title: req.body.title,
        description: req.body.description,
        projectId: req.params.projectId as string,
        organizationId: req.organizationId as string,
        createdBy: req.user!.id,
        scheduledAt: req.body.scheduledAt
          ? new Date(req.body.scheduledAt)
          : undefined,
        plan,
        invitedUserIds: req.body.invitedUserIds,
      });
      return this.sendResponse(res, result, 'Meeting created', 201);
    } catch (err) {
      return next(err);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string) || 0;
      const limit = parseInt(req.query.limit as string) || 20;
      const result = await this.service.listByProject(
        req.params.projectId as string,
        req.organizationId as string,
        page,
        limit,
      );
      return this.sendResponse(res, result, 'Meetings fetched');
    } catch (err) {
      return next(err);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getById(
        req.params.meetingId as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Meeting fetched');
    } catch (err) {
      return next(err);
    }
  };

  getParticipants = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getLiveParticipants(
        req.params.meetingId as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Live participants');
    } catch (err) {
      return next(err);
    }
  };

  updateNotes = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.updateNotes(
        req.params.meetingId as string,
        req.organizationId as string,
        req.user!.id,
        req.body.notes,
      );
      return this.sendResponse(res, result, 'Notes updated');
    } catch (err) {
      return next(err);
    }
  };

  generateToken = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.generateToken({
        meetingId: req.params.meetingId as string,
        userId: req.user!.id,
        userName: req.user!.name || req.user!.email,
        organizationId: req.organizationId as string,
      });
      return this.sendResponse(res, result, 'Token generated');
    } catch (err) {
      return next(err);
    }
  };

  end = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.endMeeting(
        req.params.meetingId as string,
        req.organizationId as string,
        req.user!.id,
      );
      return this.sendResponse(res, result, 'Meeting ended');
    } catch (err) {
      return next(err);
    }
  };

  cancel = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.cancelMeeting(
        req.params.meetingId as string,
        req.organizationId as string,
        req.user!.id,
      );
      return this.sendResponse(res, result, 'Meeting cancelled');
    } catch (err) {
      return next(err);
    }
  };

  leave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.leaveMeeting(
        req.params.meetingId as string,
        req.organizationId as string,
        req.user!.id,
      );
      return this.sendResponse(res, result, 'Left meeting');
    } catch (err) {
      return next(err);
    }
  };

  startRecording = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.startRecording(
        req.params.meetingId as string,
        req.organizationId as string,
        req.user!.id,
      );
      return this.sendResponse(res, result, 'Recording started');
    } catch (err) {
      return next(err);
    }
  };

  stopRecording = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.stopRecording(
        req.params.meetingId as string,
        req.organizationId as string,
        req.params.egressId as string,
      );
      return this.sendResponse(res, result, 'Recording stopped');
    } catch (err) {
      return next(err);
    }
  };

  exportIcal = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const meeting = await this.service.getById(
        req.params.meetingId as string,
        req.organizationId as string,
      );
      if (!meeting) return next(new Error('Meeting not found'));

      const start = meeting.scheduledAt
        ? new Date(meeting.scheduledAt)
        : new Date();
      const end = new Date(start.getTime() + 60 * 60 * 1000);

      const fmt = (d: Date) =>
        d.toISOString().replace(/[-:]/g, '').replace('.000', '');

      const ical = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//ClientSync//Meeting//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:REQUEST',
        'BEGIN:VEVENT',
        `UID:${meeting.id}@clientsync`,
        `DTSTAMP:${fmt(new Date())}`,
        `DTSTART:${fmt(start)}`,
        `DTEND:${fmt(end)}`,
        `SUMMARY:${(meeting.title || 'Meeting').replace(/,/g, '\\,')}`,
        meeting.agenda
          ? `DESCRIPTION:${meeting.agenda.replace(/\n/g, '\\n').replace(/,/g, '\\,')}`
          : '',
        `STATUS:${meeting.status === 'CANCELLED' ? 'CANCELLED' : 'CONFIRMED'}`,
        'END:VEVENT',
        'END:VCALENDAR',
      ]
        .filter(Boolean)
        .join('\r\n');

      const filename = `meeting-${meeting.id}.ics`;
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename}"`,
      );
      return res.status(200).send(ical);
    } catch (err) {
      return next(err);
    }
  };

  invite = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.inviteUser(
        req.params.meetingId as string,
        req.organizationId as string,
        req.user!.id,
        req.body.userId,
      );
      return this.sendResponse(res, result, 'Invitation sent');
    } catch (err) {
      return next(err);
    }
  };

  updateActionItems = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const result = await this.service.updateActionItems(
        req.params.meetingId as string,
        req.organizationId as string,
        req.body.actionItems,
      );
      return this.sendResponse(res, result, 'Action items updated');
    } catch (err) {
      return next(err);
    }
  };

  convertActionItemToTask = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const result = await this.service.convertActionItemToTask(
        req.params.meetingId as string,
        req.params.itemId as string,
        req.organizationId as string,
        req.user!.id,
      );
      return this.sendResponse(
        res,
        result,
        'Action item converted to task',
        201,
      );
    } catch (err) {
      return next(err);
    }
  };
}
