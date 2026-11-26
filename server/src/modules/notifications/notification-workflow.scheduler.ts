import type { NotificationWorkflowService } from './notification-workflow.service.js';
import type { Logger } from '../../common/logger/logger.js';

export class NotificationWorkflowScheduler {
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;
  private readonly workerId: string;

  constructor(
    private readonly workflowService: NotificationWorkflowService,
    private readonly logger: Logger,
    private readonly intervalMs: number = 5000,
  ) {
    this.workerId = `worker-${process.pid}-${Math.random().toString(36).substring(2, 9)}`;
  }

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.logger.info({ workerId: this.workerId, intervalMs: this.intervalMs }, 'Notification workflow scheduler started');

    this.timer = setInterval(async () => {
      try {
        const processed = await this.workflowService.processDueRequests(this.workerId);
        if (processed > 0) {
          this.logger.debug({ processed, workerId: this.workerId }, 'Processed due blood requests');
        }
      } catch (err) {
        this.logger.error({ err, workerId: this.workerId }, 'Unhandled scheduler iteration error');
      }
    }, this.intervalMs);
  }

  stop(): void {
    if (!this.isRunning) return;
    this.isRunning = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.logger.info({ workerId: this.workerId }, 'Notification workflow scheduler stopped');
  }
}
