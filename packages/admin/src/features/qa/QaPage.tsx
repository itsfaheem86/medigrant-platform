import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Card, ErrorText, Input } from '../../components/ui';
import { useCreateQaMutation, useDeleteQaMutation, useQaQuery } from '../../services/api';

const schema = z.object({
  question: z.string().trim().min(3, 'Enter a question').max(300),
  answer: z.string().trim().min(1, 'Enter an answer').max(2000),
});
type FormValues = z.infer<typeof schema>;

// Q&A the hospital's patient-facing assistant uses to answer questions about services.
export function QaPage({ canEdit }: { canEdit: boolean }) {
  const { data: entries = [], isLoading, error } = useQaQuery();
  const [createQa, createState] = useCreateQaMutation();
  const [deleteQa, deleteState] = useDeleteQaMutation();
  const form = useForm<FormValues>({ resolver: zodResolver(schema) });

  return (
    <div className="space-y-6">
      <Card title="Questions and answers">
        {isLoading && <p className="text-slate-500">Loading...</p>}
        {!isLoading && entries.length === 0 && <p className="text-sm text-slate-500">No entries yet.</p>}
        <ErrorText error={error ?? deleteState.error} />
        <ul className="divide-y divide-slate-100">
          {entries.map((e) => (
            <li key={e.id} className="flex items-start justify-between gap-4 py-3">
              <div>
                <p className="font-medium">{e.question}</p>
                <p className="text-sm text-slate-600">{e.answer}</p>
              </div>
              {canEdit && (
                <Button variant="ghost" onClick={() => deleteQa(e.id)} disabled={deleteState.isLoading}>
                  Delete
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Card>

      {canEdit && (
        <Card title="Add an entry">
          <form className="space-y-4" onSubmit={form.handleSubmit(async (v) => {
            await createQa(v).unwrap().then(() => form.reset()).catch(() => undefined);
          })}>
            <Input label="Question" error={form.formState.errors.question?.message} {...form.register('question')} />
            <label className="block space-y-1 text-sm">
              <span className="text-slate-700">Answer</span>
              <textarea rows={3} {...form.register('answer')} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              {form.formState.errors.answer && <span className="text-xs text-rose-700">{form.formState.errors.answer.message}</span>}
            </label>
            <ErrorText error={createState.error} />
            <Button type="submit" disabled={createState.isLoading}>Add entry</Button>
          </form>
        </Card>
      )}
    </div>
  );
}
