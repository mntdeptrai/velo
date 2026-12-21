import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { attachSocketServer } from './socket/index.js';
import { startReminderJobs } from './jobs/reminder.job.js';

const app = createApp();
const server = http.createServer(app);
server.requestTimeout = 30 * 60 * 1000;

attachSocketServer(server);
startReminderJobs();

server.listen(env.port, () => {
  console.log(`Velo server listening on http://localhost:${env.port}`);
});
