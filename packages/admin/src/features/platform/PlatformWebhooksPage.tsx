import { RotateCcw, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/errors';
import { usePlatformWebhookEventsQuery, useResolveWebhookEventMutation, useRetryWebhookEventMutation } from '@/services/api';

// Owner view: Stripe events that were not applied cleanly. Review means a second live subscription for one hospital,
// kept out on purpose for a person to decide. Failed means Stripe will retry it.
export function PlatformWebhooksPage() {
  const { data: events = [], isLoading, error } = usePlatformWebhookEventsQuery();
  const [retry, retryState] = useRetryWebhookEventMutation();
  const [resolve, resolveState] = useResolveWebhookEventMutation();
  const busy = retryState.isLoading || resolveState.isLoading;

  async function onRetry(id: string) {
    try {
      const result = await retry(id).unwrap();
      if (result.status === 'failed') toast.error(`Still failing: ${result.error ?? 'unknown error'}`);
      else toast.success(`Event ${result.status}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function onResolve(id: string) {
    try {
      await resolve(id).unwrap();
      toast.success('Marked resolved');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Webhook events" description="Stripe events that need a look before anyone acts on them." />

      <Card>
        <CardHeader>
          <CardTitle>Needs attention</CardTitle>
          <CardDescription>
            Review: a second live subscription, kept out on purpose. Failed: Stripe will retry these. Read the error before
            acting.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading && <Skeleton className="h-40" />}
          {error && <p className="text-sm text-destructive">{getErrorMessage(error)}</p>}
          {!isLoading && !error && events.length === 0 && <p className="text-sm text-muted-foreground">Nothing needs a look.</p>}
          {!isLoading && !error && events.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Received</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead className="w-28">Status</TableHead>
                  <TableHead className="text-right">Attempts</TableHead>
                  <TableHead>Error</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.map((e) => (
                  <TableRow key={e.stripeEventId}>
                    <TableCell>{new Date(e.receivedAt).toLocaleString()}</TableCell>
                    <TableCell>
                      <p className="font-medium">{e.eventType}</p>
                      <p className="font-mono text-xs text-muted-foreground">{e.stripeEventId}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={e.status === 'review' ? 'secondary' : 'destructive'} className="capitalize">
                        {e.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{e.attempts}</TableCell>
                    <TableCell className="max-w-md whitespace-normal text-xs text-muted-foreground">{e.error ?? '-'}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        {e.status === 'failed' && (
                          <Button variant="outline" size="sm" disabled={busy} onClick={() => onRetry(e.stripeEventId)}>
                            <RotateCcw /> Retry
                          </Button>
                        )}
                        <Button variant="outline" size="sm" disabled={busy} onClick={() => onResolve(e.stripeEventId)}>
                          <CheckCircle2 /> Mark resolved
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
