import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarClock, Plus, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/errors';
import { Role, useCreateStaffMutation, useSetStaffActiveMutation, useStaffQuery } from '@/services/api';
import { DoctorEditor } from './DoctorEditor';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(120),
  email: z.email('Enter a valid email'),
  password: z.string().min(8, 'At least 8 characters'),
  role: z.enum(['doctor', 'manager', 'front_desk']),
  displayName: z.string().trim().max(120).optional(),
});
type FormValues = z.infer<typeof schema>;

const ROLE_LABEL: Record<Role, string> = {
  hospital_admin: 'Admin',
  manager: 'Manager',
  front_desk: 'Front desk',
  doctor: 'Doctor',
  owner: 'Owner',
};

export function StaffPage({ role, currentUserId }: { role: Role; currentUserId: string }) {
  const { data: staff = [], isLoading } = useStaffQuery();
  const [createStaff, createState] = useCreateStaffMutation();
  const [setActive, setActiveState] = useSetStaffActiveMutation();
  const [addOpen, setAddOpen] = useState(false);
  const [editingDoctorId, setEditingDoctorId] = useState<string | null>(null);
  const [pendingDeactivate, setPendingDeactivate] = useState<{ id: string; name: string } | null>(null);
  const canManage = role === 'hospital_admin';
  const editing = staff.find((s) => s.doctor?.id === editingDoctorId) ?? null;

  // Returns whether the change was saved, so the confirmation closes only on success.
  async function toggleActive(id: string, active: boolean): Promise<boolean> {
    try {
      await setActive({ id, active }).unwrap();
      toast.success(active ? 'Reactivated' : 'Deactivated. They can no longer sign in.');
      return true;
    } catch (err) {
      toast.error(getErrorMessage(err));
      return false;
    }
  }

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { role: 'doctor', name: '', email: '', password: '' } });
  const selectedRole = form.watch('role');

  async function onCreate(values: FormValues) {
    try {
      await createStaff(values).unwrap();
      toast.success(`${values.name} added`);
      form.reset({ role: 'doctor', name: '', email: '', password: '', displayName: '' });
      setAddOpen(false);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff & doctors"
        description="Everyone who signs in to your clinic. Doctors appear to patients by their public name."
        actions={
          canManage && (
            <Dialog open={addOpen} onOpenChange={setAddOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus /> Add person
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add a person</DialogTitle>
                  <DialogDescription>They sign in with this email and the temporary password.</DialogDescription>
                </DialogHeader>
                <form className="space-y-4" onSubmit={form.handleSubmit(onCreate)}>
                  <div className="space-y-2">
                    <Label htmlFor="name">Full name</Label>
                    <Input id="name" {...form.register('name')} />
                    {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Email</Label>
                    <Input id="email" type="email" {...form.register('email')} />
                    {form.formState.errors.email && <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="password">Temporary password</Label>
                    <Input id="password" type="password" {...form.register('password')} />
                    {form.formState.errors.password && <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label>Role</Label>
                    <Controller
                      control={form.control}
                      name="role"
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="doctor">Doctor</SelectItem>
                            <SelectItem value="manager">Manager</SelectItem>
                            <SelectItem value="front_desk">Front desk officer</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </div>
                  {selectedRole === 'doctor' && (
                    <div className="space-y-2">
                      <Label htmlFor="displayName">Public name</Label>
                      <Input id="displayName" placeholder="Dr. Jane Doe" {...form.register('displayName')} />
                    </div>
                  )}
                  <DialogFooter>
                    <Button type="submit" disabled={createState.isLoading}>
                      {createState.isLoading ? 'Adding...' : 'Add person'}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          )
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>People</CardTitle>
          <CardDescription>{staff.length} in total</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Public name</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {staff.map((s) => {
                  const inactive = s.deactivatedAt !== null;
                  return (
                    <TableRow key={s.id} className={inactive ? 'text-muted-foreground' : undefined}>
                      <TableCell className="font-medium">{s.name}</TableCell>
                      <TableCell className="text-muted-foreground">{s.email}</TableCell>
                      <TableCell>
                        <Badge variant={s.role === 'doctor' ? 'default' : 'secondary'}>{ROLE_LABEL[s.role]}</Badge>
                      </TableCell>
                      <TableCell>{s.doctor?.displayName ?? '-'}</TableCell>
                      <TableCell>
                        <Badge variant={inactive ? 'outline' : 'secondary'}>{inactive ? 'Deactivated' : 'Active'}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          {canManage && s.doctor && (
                            <Button variant="outline" size="sm" onClick={() => setEditingDoctorId(s.doctor!.id)}>
                              <CalendarClock /> Edit
                            </Button>
                          )}
                          {canManage && s.id !== currentUserId &&
                            (inactive ? (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-teal-200 text-teal-700 hover:bg-teal-50 hover:text-teal-800"
                                disabled={setActiveState.isLoading}
                                onClick={() => toggleActive(s.id, true)}
                              >
                                <UserCheck /> Reactivate
                              </Button>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                                disabled={setActiveState.isLoading}
                                onClick={() => setPendingDeactivate({ id: s.id, name: s.name })}
                              >
                                <UserX /> Deactivate
                              </Button>
                            ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Sheet open={editingDoctorId !== null} onOpenChange={(open) => !open && setEditingDoctorId(null)}>
        <SheetContent className="w-full overflow-y-auto data-[side=right]:sm:max-w-[50vw]">
          <SheetHeader className="border-b">
            <SheetDescription className="text-xs font-medium uppercase tracking-wide text-teal-700">Doctor schedule</SheetDescription>
            <SheetTitle className="text-xl">{editing?.doctor?.displayName ?? editing?.name ?? 'Schedule'}</SheetTitle>
            <SheetDescription>Public profile, booking rules, and availability.</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-0">
            {editingDoctorId && <DoctorEditor doctorId={editingDoctorId} />}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={pendingDeactivate !== null} onOpenChange={(open) => !open && setPendingDeactivate(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserX className="size-5 text-rose-600" />
              Deactivate {pendingDeactivate?.name}?
            </DialogTitle>
            <DialogDescription>They will not be able to sign in until you reactivate them.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingDeactivate(null)} disabled={setActiveState.isLoading}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={setActiveState.isLoading}
              onClick={async () => {
                if (pendingDeactivate && (await toggleActive(pendingDeactivate.id, false))) setPendingDeactivate(null);
              }}
            >
              Deactivate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
