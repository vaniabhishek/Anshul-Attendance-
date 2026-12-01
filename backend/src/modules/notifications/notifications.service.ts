import { Injectable, Logger } from '@nestjs/common';
import {
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationEventType,
  NotificationQueueStatus,
} from '@prisma/client';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../../prisma/prisma.module';
import {
  SendTestNotificationDto,
  UpsertRuleDto,
  UpsertTemplateDto,
} from './dto/notifications.dto';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  listTemplates() {
    return this.prisma.notificationTemplate.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  upsertTemplate(dto: UpsertTemplateDto) {
    return this.prisma.notificationTemplate.upsert({
      where: { code: dto.code },
      create: {
        code: dto.code,
        name: dto.name,
        channel: dto.channel,
        eventType: dto.eventType,
        dltTemplateId: dto.dltTemplateId ?? null,
        dltSenderId: dto.dltSenderId ?? null,
        subjectTemplate: dto.subjectTemplate ?? null,
        bodyTemplate: dto.bodyTemplate,
        isActive: dto.isActive ?? true,
      },
      update: {
        name: dto.name,
        channel: dto.channel,
        eventType: dto.eventType,
        dltTemplateId: dto.dltTemplateId ?? null,
        dltSenderId: dto.dltSenderId ?? null,
        subjectTemplate: dto.subjectTemplate ?? null,
        bodyTemplate: dto.bodyTemplate,
        isActive: dto.isActive ?? true,
      },
    });
  }

  listRules() {
    return this.prisma.notificationRule.findMany({
      include: { template: true },
    });
  }

  upsertRule(dto: UpsertRuleDto) {
    return this.prisma.notificationRule.upsert({
      where: { eventType: dto.eventType },
      create: {
        eventType: dto.eventType,
        enableEmail: dto.enableEmail,
        enableSms: dto.enableSms,
        sendDelayMinutes: dto.sendDelayMinutes ?? 0,
        isActive: dto.isActive ?? true,
      },
      update: {
        enableEmail: dto.enableEmail,
        enableSms: dto.enableSms,
        sendDelayMinutes: dto.sendDelayMinutes ?? 0,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async listQueueAndLogs() {
    const [queue, logs] = await Promise.all([
      this.prisma.notificationQueue.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { template: { select: { code: true, name: true } } },
      }),
      this.prisma.notificationLog.findMany({
        orderBy: { loggedAt: 'desc' },
        take: 100,
      }),
    ]);
    return { queue, logs };
  }

  private renderTemplate(
    template: string,
    vars: Record<string, string>,
  ): string {
    return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '');
  }

  async sendEmail(to: string, subject: string, text: string): Promise<string> {
    const host = process.env.SMTP_HOST ?? 'localhost';
    const port = Number(process.env.SMTP_PORT ?? 1025);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const from = process.env.SMTP_FROM ?? 'attendance@school.local';

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      ...(user && pass ? { auth: { user, pass } } : {}),
    });

    const info = await transporter.sendMail({ from, to, subject, text });
    return info.messageId ?? 'smtp-sent';
  }

  /**
   * MSG91 DLT-Compliant SMS Adapter.
   * Requires MSG91_AUTH_KEY and MSG91_SENDER_ID in env.
   */
  async sendMsg91Sms(
    mobile: string,
    body: string,
    dltTemplateId?: string | null,
  ): Promise<string> {
    const authKey = process.env.MSG91_AUTH_KEY;
    const senderId = process.env.MSG91_SENDER_ID ?? 'SCHATT';

    if (!authKey) {
      throw new Error(
        'MSG91_AUTH_KEY not configured; SMS adapter ready once credentials are added.',
      );
    }

    const resp = await fetch('https://control.msg91.com/api/v5/flow/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authkey: authKey,
      },
      body: JSON.stringify({
        template_id: dltTemplateId ?? '',
        sender: senderId,
        short_url: '0',
        recipients: [{ mobiles: mobile.replace(/\D/g, ''), message: body }],
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`MSG91 API error (${resp.status}): ${errText}`);
    }

    const data: any = await resp.json();
    return data.request_id ?? 'msg91-sent';
  }

  async sendTest(dto: SendTestNotificationDto) {
    if (dto.channel === NotificationChannel.EMAIL) {
      const msgId = await this.sendEmail(
        dto.recipientAddress,
        dto.subject ?? 'Anshul Attendance Test Notification',
        dto.message,
      );
      return { status: 'SENT', provider: 'SMTP', messageId: msgId };
    } else {
      const msgId = await this.sendMsg91Sms(
        dto.recipientAddress,
        dto.message,
        dto.dltTemplateId,
      );
      return { status: 'SENT', provider: 'MSG91', messageId: msgId };
    }
  }

  async queueAbsenceAlerts(dateStr: string) {
    const d = new Date(dateStr);
    const targetDate = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
    );

    const rule = await this.prisma.notificationRule.findUnique({
      where: { eventType: NotificationEventType.DAILY_ABSENCE },
    });

    const emailEnabled = rule ? rule.isActive && rule.enableEmail : true;
    const smsEnabled = rule ? rule.isActive && rule.enableSms : false;

    const absentees = await this.prisma.attendanceRecord.findMany({
      where: { attendanceDate: targetDate, status: 'ABSENT' },
      include: {
        student: {
          include: {
            classMaster: { select: { name: true } },
            section: { select: { name: true } },
          },
        },
      },
    });

    const emailTpl = await this.prisma.notificationTemplate.findFirst({
      where: {
        eventType: NotificationEventType.DAILY_ABSENCE,
        channel: NotificationChannel.EMAIL,
        isActive: true,
      },
    });
    const smsTpl = await this.prisma.notificationTemplate.findFirst({
      where: {
        eventType: NotificationEventType.DAILY_ABSENCE,
        channel: NotificationChannel.SMS,
        isActive: true,
      },
    });

    let queuedCount = 0;

    for (const rec of absentees) {
      const vars = {
        studentName: rec.student.fullName,
        classSection: `${rec.student.classMaster.name}-${rec.student.section.name}`,
        date: targetDate.toISOString().slice(0, 10),
        guardianName: rec.student.guardianName,
      };

      if (emailEnabled && emailTpl && rec.student.guardianEmail) {
        await this.prisma.notificationQueue.create({
          data: {
            templateId: emailTpl.id,
            channel: NotificationChannel.EMAIL,
            recipientAddress: rec.student.guardianEmail,
            studentId: rec.studentId,
            payloadVarsJson: vars,
            status: NotificationQueueStatus.PENDING,
          },
        });
        queuedCount++;
      }

      if (smsEnabled && smsTpl && rec.student.guardianMobile) {
        await this.prisma.notificationQueue.create({
          data: {
            templateId: smsTpl.id,
            channel: NotificationChannel.SMS,
            recipientAddress: rec.student.guardianMobile,
            studentId: rec.studentId,
            payloadVarsJson: vars,
            status: NotificationQueueStatus.PENDING,
          },
        });
        queuedCount++;
      }
    }

    return { queuedCount, absenteesChecked: absentees.length };
  }

  async processPendingQueue() {
    const pending = await this.prisma.notificationQueue.findMany({
      where: { status: NotificationQueueStatus.PENDING },
      take: 50,
      include: { template: true },
    });

    let sent = 0;
    let failed = 0;

    for (const item of pending) {
      const vars = (item.payloadVarsJson as Record<string, string>) ?? {};
      const body = this.renderTemplate(item.template.bodyTemplate, vars);
      const subject = item.template.subjectTemplate
        ? this.renderTemplate(item.template.subjectTemplate, vars)
        : 'School Attendance Alert';

      try {
        const providerMsgId =
          item.channel === NotificationChannel.EMAIL
            ? await this.sendEmail(item.recipientAddress, subject, body)
            : await this.sendMsg91Sms(
                item.recipientAddress,
                body,
                item.template.dltTemplateId,
              );

        await this.prisma.notificationQueue.update({
          where: { id: item.id },
          data: { status: NotificationQueueStatus.SENT },
        });
        await this.prisma.notificationLog.create({
          data: {
            queueId: item.id,
            provider: item.channel === NotificationChannel.EMAIL ? 'SMTP' : 'MSG91',
            providerMessageId: providerMsgId,
            deliveryStatus: NotificationDeliveryStatus.SENT,
          },
        });
        sent++;
      } catch (err: any) {
        this.logger.warn(`Notification ${item.id} failed: ${err?.message}`);
        await this.prisma.notificationQueue.update({
          where: { id: item.id },
          data: {
            status: NotificationQueueStatus.FAILED,
            retryCount: { increment: 1 },
          },
        });
        await this.prisma.notificationLog.create({
          data: {
            queueId: item.id,
            provider: item.channel === NotificationChannel.EMAIL ? 'SMTP' : 'MSG91',
            deliveryStatus: NotificationDeliveryStatus.FAILED,
            errorMessage: String(err?.message ?? err),
          },
        });
        failed++;
      }
    }

    return { processed: pending.length, sent, failed };
  }
}
