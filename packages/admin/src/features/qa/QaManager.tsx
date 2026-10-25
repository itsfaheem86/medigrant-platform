import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { getErrorMessage } from '@/lib/errors';
import { QaRow } from '@/services/api';

const schema = z.object({
  question: z.string().trim().min(3, 'Enter a question').max(300),
  answer: z.string().trim().min(1, 'Enter an answer').max(2000),
});
type FormValues = z.infer<typeof schema>;

type Props = {
  entries: QaRow[];
  isLoading: boolean;
  canEdit: boolean;
  saving: boolean;
  onCreate: (values: FormValues) => Promise<unknown>;
  onUpdate: (id: string, values: FormValues) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
  emptyText?: string;
};

// The Q&A table and its add/edit dialog. Hospital Q&A and platform Q&A both use it, each with its own API calls.
export function QaManager({ entries, isLoading, canEdit, saving, onCreate, onUpdate, onDelete, emptyText }: Props) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<QaRow | null>(null);
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { question: '', answer: '' } });

  function openCreate() {
    setEditing(null);
    form.reset({ question: '', answer: '' });
    setDialogOpen(true);
  }

  function openEdit(row: QaRow) {
    setEditing(row);
    form.reset({ question: row.question, answer: row.answer });
    setDialogOpen(true);
  }

  async function onSave(values: FormValues) {
    try {
      if (editing) {
        await onUpdate(editing.id, values);
        toast.success('Entry updated');
      } else {
        await onCreate(values);
        toast.success('Entry added');
      }
      setDialogOpen(false);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function handleDelete(id: string) {
    try {
      await onDelete(id);
      toast.success('Entry deleted');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex justify-end">
          <Button onClick={openCreate}>
            <Plus /> Add entry
          </Button>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit entry' : 'New entry'}</DialogTitle>
            <DialogDescription>Write it the way you would want a patient to read it.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit(onSave)}>
            <div className="space-y-2">
              <Label htmlFor="question">Question</Label>
              <Input id="question" {...form.register('question')} />
              {form.formState.errors.question && (
                <p className="text-xs text-destructive">{form.formState.errors.question.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="answer">Answer</Label>
              <Textarea id="answer" rows={4} {...form.register('answer')} />
              {form.formState.errors.answer && (
                <p className="text-xs text-destructive">{form.formState.errors.answer.message}</p>
              )}
            </div>
            <DialogFooter>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save entry'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Card>
        <CardContent className="pt-6">
          {isLoading && <Skeleton className="h-40" />}
          {!isLoading && entries.length === 0 && (
            <p className="py-12 text-center text-sm text-muted-foreground">{emptyText ?? 'No entries yet.'}</p>
          )}
          {entries.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[35%]">Question</TableHead>
                  <TableHead>Answer</TableHead>
                  {canEdit && <TableHead className="w-28 text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="align-top font-medium">{e.question}</TableCell>
                    <TableCell className="align-top whitespace-pre-line text-muted-foreground">{e.answer}</TableCell>
                    {canEdit && (
                      <TableCell className="align-top text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" onClick={() => openEdit(e)} aria-label="Edit entry">
                            <Pencil className="size-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => handleDelete(e.id)} aria-label="Delete entry">
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </TableCell>
                    )}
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
