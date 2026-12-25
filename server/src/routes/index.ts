import { Router } from 'express';
import { requireAuth, requireBoss } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rate-limit.js';
import { uploadSharedSingle, uploadSingle } from '../middleware/upload.js';
import { AuthService } from '../services/auth.service.js';
import { UserService } from '../services/user.service.js';
import { ProjectService } from '../services/project.service.js';
import { TaskService } from '../services/task.service.js';
import { TaskAttachmentService } from '../services/task-attachment.service.js';
import { ChatService } from '../services/chat.service.js';
import { NotificationService } from '../services/notification.service.js';
import { AnalyticsService } from '../services/analytics.service.js';
import { ReleaseService } from '../services/release.service.js';
import { DailyReportService } from '../services/daily-report.service.js';
import { TicketService } from '../services/ticket.service.js';
import { SharedFolderService } from '../services/shared-folder.service.js';
import { SharedFileService } from '../services/shared-file.service.js';
import { AuthController } from '../controllers/auth.controller.js';
import { UserController } from '../controllers/user.controller.js';
import { ProjectController } from '../controllers/project.controller.js';
import { ProjectMemberController } from '../controllers/project-member.controller.js';
import { TaskController } from '../controllers/task.controller.js';
import { TaskAttachmentController } from '../controllers/task-attachment.controller.js';
import { ConversationController } from '../controllers/conversation.controller.js';
import { MessageController } from '../controllers/message.controller.js';
import { NotificationController } from '../controllers/notification.controller.js';
import { AnalyticsController } from '../controllers/analytics.controller.js';
import { ReleaseController } from '../controllers/release.controller.js';
import { DailyReportController } from '../controllers/daily-report.controller.js';
import { TicketController } from '../controllers/ticket.controller.js';
import { SharedFolderController } from '../controllers/shared-folder.controller.js';
import { SharedFileController } from '../controllers/shared-file.controller.js';

export function createApiRouter(): Router {
  const router = Router();

  const authService = new AuthService();
  const userService = new UserService();
  const projectService = new ProjectService();
  const taskService = new TaskService(projectService);
  const taskAttachmentService = new TaskAttachmentService(projectService);
  const chatService = new ChatService(projectService, taskService);
  const notificationService = new NotificationService();
  const analyticsService = new AnalyticsService();
  const releaseService = new ReleaseService();
  const dailyReportService = new DailyReportService();
  const ticketService = new TicketService();
  const sharedFolderService = new SharedFolderService();
  const sharedFileService = new SharedFileService();

  const authController = new AuthController(authService);
  const userController = new UserController(userService);
  const projectController = new ProjectController(projectService);
  const projectMemberController = new ProjectMemberController(projectService);
  const taskController = new TaskController(taskService);
  const taskAttachmentController = new TaskAttachmentController(taskAttachmentService);
  const conversationController = new ConversationController(chatService);
  const messageController = new MessageController(chatService);
  const notificationController = new NotificationController(notificationService);
  const analyticsController = new AnalyticsController(analyticsService);
  const releaseController = new ReleaseController(releaseService);
  const dailyReportController = new DailyReportController(dailyReportService);
  const ticketController = new TicketController(ticketService);
  const sharedFolderController = new SharedFolderController(sharedFolderService);
  const sharedFileController = new SharedFileController(sharedFileService);

  router.get('/releases/latest.json', releaseController.latest);
  router.get('/releases/assets/:assetId', releaseController.downloadAsset);

  router.get('/analytics/overview', requireAuth, analyticsController.overview);

  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 15,
    message: 'Quá nhiều lần thử đăng nhập, vui lòng thử lại sau 15 phút',
  });

  router.post('/auth/login', loginLimiter, authController.login);
  router.get('/auth/me', requireAuth, authController.me);
  router.post('/auth/change-password', requireAuth, authController.changePassword);

  router.get('/users', requireAuth, userController.list);
  router.post('/users', requireAuth, requireBoss, userController.create);
  router.patch('/users/:id', requireAuth, requireBoss, userController.update);
  router.patch('/users/:id/password', requireAuth, requireBoss, userController.resetPassword);
  router.delete('/users/:id', requireAuth, requireBoss, userController.remove);

  router.get('/projects', requireAuth, projectController.list);
  router.post('/projects', requireAuth, requireBoss, projectController.create);
  router.get('/projects/:id', requireAuth, projectController.getById);
  router.patch('/projects/:id', requireAuth, projectController.update);
  router.delete('/projects/:id', requireAuth, requireBoss, projectController.remove);
  router.patch('/projects/:id/stage', requireAuth, projectController.updateStage);
  router.get('/projects/:id/stage-logs', requireAuth, projectController.listStageLogs);

  router.post('/projects/:id/members', requireAuth, requireBoss, projectMemberController.add);
  router.patch(
    '/projects/:id/members/:userId',
    requireAuth,
    requireBoss,
    projectMemberController.updateRole,
  );
  router.delete(
    '/projects/:id/members/:userId',
    requireAuth,
    requireBoss,
    projectMemberController.remove,
  );

  router.get('/projects/:id/tasks', requireAuth, taskController.listByProject);
  router.post('/projects/:id/tasks', requireAuth, taskController.create);
  router.get('/tasks/my-tasks', requireAuth, taskController.listMine);
  router.patch('/tasks/:id', requireAuth, taskController.update);
  router.delete('/tasks/:id', requireAuth, taskController.remove);
  router.get('/tasks/:id/attachments', requireAuth, taskAttachmentController.list);
  router.post(
    '/tasks/:id/attachments',
    requireAuth,
    uploadSingle,
    taskAttachmentController.upload,
  );
  router.delete('/tasks/:id/attachments/:attachmentId', requireAuth, taskAttachmentController.remove);

  router.get('/conversations', requireAuth, conversationController.list);
  router.post('/conversations/direct', requireAuth, conversationController.openDirect);
  router.get('/conversations/:id/messages', requireAuth, conversationController.listMessages);
  router.post('/conversations/:id/messages', requireAuth, conversationController.sendMessage);
  router.post(
    '/conversations/:id/attachments',
    requireAuth,
    uploadSingle,
    conversationController.uploadAttachment,
  );
  router.get(
    '/conversations/:id/attachments/:filename',
    requireAuth,
    conversationController.getAttachment,
  );
  router.patch('/conversations/:id/read', requireAuth, conversationController.markRead);

  router.post('/messages/:id/reactions', requireAuth, messageController.toggleReaction);
  router.patch('/messages/:id/pin', requireAuth, messageController.togglePin);
  router.patch('/messages/:id/recall', requireAuth, messageController.recall);
  router.post('/messages/:id/convert-to-task', requireAuth, messageController.convertToTask);

  router.get('/notifications', requireAuth, notificationController.list);
  router.patch('/notifications/read-all', requireAuth, notificationController.markAllRead);
  router.patch('/notifications/:id/read', requireAuth, notificationController.markRead);
  router.delete('/notifications', requireAuth, notificationController.deleteAll);
  router.delete('/notifications/:id', requireAuth, notificationController.delete);

  router.get('/daily-reports', requireAuth, dailyReportController.list);
  router.put('/daily-reports', requireAuth, dailyReportController.upsert);
  router.post(
    '/daily-reports/attachments',
    requireAuth,
    uploadSingle,
    dailyReportController.uploadAttachment,
  );
  router.get(
    '/daily-reports/attachments/:filename',
    requireAuth,
    dailyReportController.getAttachment,
  );

  router.get('/tickets', requireAuth, ticketController.list);
  router.post('/tickets', requireAuth, requireBoss, ticketController.create);
  router.patch('/tickets/:id/status', requireAuth, ticketController.updateStatus);
  router.post('/tickets/:id/close', requireAuth, ticketController.close);
  router.delete('/tickets/:id', requireAuth, requireBoss, ticketController.remove);
  router.post(
    '/tickets/attachments',
    requireAuth,
    uploadSingle,
    ticketController.uploadAttachment,
  );
  router.get(
    '/tickets/attachments/:filename',
    requireAuth,
    ticketController.getAttachment,
  );

  router.get('/shared-folders', requireAuth, sharedFolderController.list);
  router.get('/shared-folders/:id/breadcrumbs', requireAuth, sharedFolderController.getBreadcrumbs);
  router.post('/shared-folders', requireAuth, sharedFolderController.create);
  router.patch('/shared-folders/:id', requireAuth, sharedFolderController.rename);
  router.delete('/shared-folders/:id', requireAuth, sharedFolderController.remove);

  router.get('/shared-files', requireAuth, sharedFileController.list);
  router.post('/shared-files', requireAuth, uploadSharedSingle, sharedFileController.upload);
  router.get('/shared-files/:id/download', requireAuth, sharedFileController.download);
  router.patch('/shared-files/:id', requireAuth, sharedFileController.update);
  router.delete('/shared-files/:id', requireAuth, sharedFileController.remove);

  return router;
}
