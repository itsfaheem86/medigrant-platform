import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { getErrorMessage } from '@/lib/errors';
import { useCreateQaMutation, useDeleteQaMutation, useQaQuery } from '@/services/api';

const schema = z.object({
  question: z.string().trim().min(3, 'Enter a question').max(300),
  answer: z.string().trim().min(1, 'Enter an answer').max(2000),
});
type FormValues = z.infer<typeof schema>;

// Q&A the hospital's patient-facing assistant uses to answer questions about services.
export function QaPage({ canEdit }: { canEdit: boolean }) {
  const { data: entries = [], isLoading } = useQaQuery();
  const [createQa, createState] = useCreateQaMutation();
  const [deleteQa] = useDeleteQaMutation();
  const [open, setOpen] = useState(false);
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { question: '', answer: '' } });

  async function onCreate(values: FormValues) {
    try {
      await createQa(values).unwrap();
      toast.success('Entry added');
      form.reset({ question: '', answer: '' });
      setOpen(false);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function onDelete(id: string) {
    try {
      await deleteQa(id).unwrap();
      toast.success('Entry deleted');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Q&A"
        description="Answers the assistant can give patients about your services."
        actions={
          canEdit && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus /> Add entry
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>New entry</DialogTitle>
                  <DialogDescription>Write it the way you would want a patient to read it.</DialogDescription>
                </DialogHeader>
                <form className="space-y-4" onSubmit={form.handleSubmit(onCreate)}>
                  <div className="space-y-2">
                    <Label htmlFor="question">Question</Label>
                    <Input id="question" {...form.register('question')} />
                    {form.formState.errors.question && <p className="text-xs text-destructive">{form.formState.errors.question.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="answer">Answer</Label>
                    <Textarea id="answer" rows={4} {...form.register('answer')} />
                    {form.formState.errors.answer && <p className="text-xs text-destructive">{form.formState.errors.answer.message}</p>}
                  </div>
                  <DialogFooter>
                    <Button type="submit" disabled={createState.isLoading}>
                      {createState.isLoading ? 'Saving...' : 'Save entry'}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          )
        }
      />

      {isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      )}

      {!isLoading && entries.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">No entries yet.</CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {entries.map((e) => (
          <Card key={e.id}>
            <CardHeader>
              <CardTitle className="text-base">{e.question}</CardTitle>
              {canEdit && (
                <CardDescription className="flex justify-end">
                  <Button variant="ghost" size="sm" onClick={() => onDelete(e.id)} aria-label="Delete entry">
                    <Trash2 /> Delete
                  </Button>
                </CardDescription>
              )}
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-line text-sm text-muted-foreground">{e.answer}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
