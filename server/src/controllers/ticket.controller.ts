import type { Request, Response } from 'express';
import { z } from 'zod';
import { HttpError, type AuthenticatedRequest } from '../middleware/auth.js';
import type { TicketService } from '../services/ticket.service.js';

const attachmentSchema = z.object({
  id: z.string().min(1),
  fileName: z.string().min(1),
  fileType: z.enum(['image', 'file']),
  fileSize: z.number().min(0),
  url: z.string().min(1),
});

const listTicketsQuerySchema = z.object({
  status: z.enum(['open', 'in_progress', 'closed']).optional(),
  assigneeId: z.string().uuid().optional(),
});

const createTicketSchema = z.object({
  customerName: z.string().trim().min(1, 'Vui lòng nhập tên khách hàng').max(200),
  customerContact: z.string().trim().max(200).optional(),
  title: z.string().trim().min(1, 'Vui lòng nhập tiêu đề yêu cầu').max(240),
  description: z.string().trim().max(5000).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  deadline: z.string().datetime().nullable().optional(),
  assigneeId: z.string().uuid('Vui lòng chọn nhân sự xử lý'),
});

const updateStatusSchema = z.object({
  status: z.enum(['open', 'in_progress']),
});

const closeTicketSchema = z.object({
  resolutionReport: z.string().trim().min(1, 'Vui lòng nhập báo cáo kết quả xử lý').max(8000),
  attachments: z.array(attachmentSchema).max(15).optional(),
});

export class TicketController {
  constructor(private readonly ticketService: TicketService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const query = listTicketsQuerySchema.parse(req.query);
    const tickets = await this.ticketService.listTickets(authReq.user, query);
    res.json({ data: tickets });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = createTicketSchema.parse(req.body);
    const ticket = await this.ticketService.createTicket(authReq.user, payload);
    res.status(201).json({ data: ticket });
  };

  updateStatus = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = updateStatusSchema.parse(req.body);
    const ticket = await this.ticketService.updateStatus(
      authReq.user,
      String(req.params.id),
      payload.status,
    );
    res.json({ data: ticket });
  };

  close = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = closeTicketSchema.parse(req.body);
    const ticket = await this.ticketService.closeTicket(
      authReq.user,
      String(req.params.id),
      payload,
    );
    res.json({ data: ticket });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    await this.ticketService.deleteTicket(String(req.params.id));
    res.status(204).send();
  };

  uploadAttachment = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    if (!req.file) {
      throw new HttpError(400, 'Vui lòng chọn tệp đính kèm');
    }
    const attachment = await this.ticketService.uploadAttachment(authReq.user, req.file);
    res.status(201).json({ data: attachment });
  };

  getAttachment = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const { filePath, isSafeImage } = await this.ticketService.getAttachmentFile(
      authReq.user,
      String(req.params.filename),
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${isSafeImage ? 'inline' : 'attachment'}; filename="${encodeURIComponent(String(req.params.filename))}"`,
    );
    res.sendFile(filePath);
  };
}
