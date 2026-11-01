import { PageHeader } from '@/components/page-header';
import { QaManager } from '@/features/qa/QaManager';
import {
  useCreatePlatformQaMutation,
  useDeletePlatformQaMutation,
  usePlatformQaQuery,
  useUpdatePlatformQaMutation,
} from '@/services/api';

// Owner only. Platform-wide answers the marketplace assistant uses for every hospital.
export function PlatformQaPage() {
  const { data: entries = [], isLoading } = usePlatformQaQuery();
  const [createQa, createState] = useCreatePlatformQaMutation();
  const [updateQa, updateState] = useUpdatePlatformQaMutation();
  const [deleteQa] = useDeletePlatformQaMutation();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketplace Q&A"
        description="Platform-wide answers the marketplace assistant uses for every hospital."
      />
      <QaManager
        entries={entries}
        isLoading={isLoading}
        canEdit
        saving={createState.isLoading || updateState.isLoading}
        onCreate={(values) => createQa(values).unwrap()}
        onUpdate={(id, values) => updateQa({ id, ...values }).unwrap()}
        onDelete={(id) => deleteQa(id).unwrap()}
        emptyText="No marketplace Q&A yet."
      />
    </div>
  );
}
