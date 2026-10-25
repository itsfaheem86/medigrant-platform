import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Card, ErrorText, Input } from '../../components/ui';
import { Role, useCreateStaffMutation, useStaffQuery } from '../../services/api';
import { DoctorEditor } from './DoctorEditor';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(120),
  email: z.string().trim().email('Enter a valid email'),
  password: z.string().min(10, 'At least 10 characters'),
  role: z.enum(['manager', 'doctor']),
  displayName: z.string().trim().max(120).optional(),
});
type FormValues = z.infer<typeof schema>;

const ROLE_LABEL: Record<Role, string> = { hospital_admin: 'Admin', manager: 'Manager', doctor: 'Doctor', owner: 'Owner' };

export function StaffPage({ role }: { role: Role }) {
  const { data: staff = [], isLoading } = useStaffQuery();
  const [createStaff, createState] = useCreateStaffMutation();
  const [editingDoctorId, setEditingDoctorId] = useState<string | null>(null);
  const canManage = role === 'hospital_admin';

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { role: 'doctor' } });
  const selectedRole = form.watch('role');

  return (
    <div className="space-y-6">
      <Card title="Staff and doctors">
        {isLoading && <p className="text-slate-500">Loading...</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-slate-500">
              <tr>
                <th className="py-2 font-medium">Name</th>
                <th className="py-2 font-medium">Email</th>
                <th className="py-2 font-medium">Role</th>
                <th className="py-2 font-medium">Public name</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staff.map((s) => (
                <tr key={s.id}>
                  <td className="py-2">{s.name}</td>
                  <td className="py-2">{s.email}</td>
                  <td className="py-2">{ROLE_LABEL[s.role]}</td>
                  <td className="py-2">{s.doctor?.displayName ?? '-'}</td>
                  <td className="py-2 text-right">
                    {canManage && s.doctor && (
                      <Button variant="ghost" onClick={() => setEditingDoctorId(s.doctor!.id)}>
                        Schedule
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {canManage && editingDoctorId && <DoctorEditor doctorId={editingDoctorId} />}

      {canManage && (
        <Card title="Add a staff member">
          <form
            className="grid gap-4 md:grid-cols-2"
            onSubmit={form.handleSubmit(async (values) => {
              await createStaff(values).unwrap().then(() => form.reset({ role: 'doctor' })).catch(() => undefined);
            })}
          >
            <Input label="Full name" error={form.formState.errors.name?.message} {...form.register('name')} />
            <Input label="Email" type="email" error={form.formState.errors.email?.message} {...form.register('email')} />
            <Input label="Temporary password" type="password" error={form.formState.errors.password?.message} {...form.register('password')} />
            <label className="block space-y-1 text-sm">
              <span className="text-slate-700">Role</span>
              <select {...form.register('role')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="doctor">Doctor</option>
                <option value="manager">Manager</option>
              </select>
            </label>
            {selectedRole === 'doctor' && (
              <Input label="Public name (shown to patients)" placeholder="Dr. Jane Doe" {...form.register('displayName')} />
            )}
            <div className="md:col-span-2 space-y-3">
              <ErrorText error={createState.error} />
              <Button type="submit" disabled={createState.isLoading}>
                {createState.isLoading ? 'Adding...' : 'Add'}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
