import React, { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';
import { apiRequest } from '@/services/api';

interface QueueItem {
  id: string;
  channel: string;
  recipientAddress: string;
  status: string;
  retryCount: number;
  createdAt: string;
  template: { code: string; name: string };
}

export const NotificationsPage: React.FC<{ embeddedChannel?: 'EMAIL' | 'SMS' }> = ({
  embeddedChannel,
}) => {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [channel, setChannel] = useState<'EMAIL' | 'SMS'>(embeddedChannel ?? 'EMAIL');
  const [recipient, setRecipient] = useState('');
  const [message, setMessage] = useState('Dear Parent, your ward attendance was marked today.');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (embeddedChannel) setChannel(embeddedChannel);
  }, [embeddedChannel]);

  const loadQueue = async () => {
    const res = await apiRequest<{ queue: QueueItem[] }>('/notifications/queue');
    setQueue(res.queue);
  };

  useEffect(() => {
    loadQueue().catch(() => {});
  }, []);

  const handleQueueAbsence = async () => {
    const res = await apiRequest<{ queuedCount: number; absenteesChecked: number }>(
      '/notifications/queue-absence',
      { method: 'POST' },
    );
    setFeedback(`Checked ${res.absenteesChecked} absentees, queued ${res.queuedCount} alerts.`);
    await loadQueue();
  };

  const handleDispatch = async () => {
    const res = await apiRequest<{ processed: number; sent: number; failed: number }>(
      '/notifications/dispatch',
      { method: 'POST' },
    );
    setFeedback(`Dispatched ${res.processed} items (Sent: ${res.sent}, Failed: ${res.failed}).`);
    await loadQueue();
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/notifications/test', {
        method: 'POST',
        body: JSON.stringify({ channel, recipientAddress: recipient, message }),
      });
      setFeedback(`Test ${channel} dispatched to ${recipient}`);
    } catch (err: any) {
      setFeedback(`Test ${channel} error: ${err?.message}`);
    }
  };

  const visibleQueue = embeddedChannel
    ? queue.filter((q) => q.channel === embeddedChannel)
    : queue;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {embeddedChannel === 'EMAIL'
              ? 'Email (SMTP) Notifications'
              : embeddedChannel === 'SMS'
                ? 'SMS (MSG91 DLT) Notifications'
                : 'Email (SMTP) & MSG91 DLT SMS Notifications'}
          </h1>
          <p className="text-sm text-slate-500">
            Absence alerts, retry queue, and delivery test console.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleQueueAbsence}>
            Queue Today&apos;s Absence Alerts
          </Button>
          <Button onClick={handleDispatch}>
            <Send className="h-4 w-4" />
            Dispatch Pending Queue
          </Button>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
          {feedback}
        </div>
      )}

      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-800">
          Send Test Notification
        </h2>
        <form
          onSubmit={handleSendTest}
          className={`grid gap-3 ${embeddedChannel ? 'md:grid-cols-3' : 'md:grid-cols-4'}`}
        >
          {!embeddedChannel && (
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as 'EMAIL' | 'SMS')}
              className="rounded-lg border px-3 py-2 text-sm"
            >
              <option value="EMAIL">Email (SMTP)</option>
              <option value="SMS">SMS (MSG91 DLT)</option>
            </select>
          )}
          <Input
            placeholder={channel === 'EMAIL' ? 'parent@example.com' : '919876543210'}
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            required
          />
          <Input
            placeholder="Message body"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            required
          />
          <Button type="submit">Send Test</Button>
        </form>
      </Card>

      <DataTable
        rows={visibleQueue}
        keyExtractor={(q) => q.id}
        totalLabel="Total Queued"
        columns={[
          {
            key: 'channel',
            header: 'Channel',
            render: (q) => <Badge tone={q.channel === 'EMAIL' ? 'blue' : 'slate'}>{q.channel}</Badge>,
          },
          { key: 'recipient', header: 'Recipient', render: (q) => q.recipientAddress },
          { key: 'tpl', header: 'Template', render: (q) => q.template?.name ?? q.template?.code },
          {
            key: 'status',
            header: 'Status',
            render: (q) => (
              <Badge
                tone={
                  q.status === 'SENT' ? 'green' : q.status === 'FAILED' ? 'red' : 'amber'
                }
              >
                {q.status}
              </Badge>
            ),
            footerSummary: (rows) =>
              `Sent: ${rows.filter((r) => r.status === 'SENT').length} | Pending: ${rows.filter((r) => r.status === 'PENDING').length}`,
          },
          {
            key: 'retries',
            header: 'Retries',
            render: (q) => q.retryCount,
            footerSummary: (rows) => rows.reduce((a, r) => a + r.retryCount, 0),
          },
        ]}
      />
    </div>
  );
};
