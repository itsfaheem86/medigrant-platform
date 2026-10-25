import { PageHeader } from '@/components/page-header';
import { useCreateQaMutation, useDeleteQaMutation, useQaQuery, useUpdateQaMutation } from '@/services/api';
import { QaManager } from './QaManager';

// Q&A the hospital's patient-facing assistant uses to answer questions about services.
export function QaPage({ canEdit }: { canEdit: boolean }) {
  const { data: entries = [], isLoading } = useQaQuery();
  const [createQa, createState] = useCreateQaMutation();
  const [updateQa, updateState] = useUpdateQaMutation();
  const [deleteQa] = useDeleteQaMutation();

  return (
    <div className="space-y-6">
      <PageHeader title="Q&A" description="Answers the assistant can give patients about your services." />
      <QaManager
        entries={entries}
        isLoading={isLoading}
        canEdit={canEdit}
        saving={createState.isLoading || updateState.isLoading}
        onCreate={(values) => createQa(values).unwrap()}
        onUpdate={(id, values) => updateQa({ id, ...values }).unwrap()}
        onDelete={(id) => deleteQa(id).unwrap()}
      />
    </div>
  );
}
