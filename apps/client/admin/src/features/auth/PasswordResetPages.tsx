import { zodResolver } from '@hookform/resolvers/zod';
import { MailCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getErrorMessage } from '@/lib/errors';
import { useForgotPasswordMutation, useResetPasswordMutation } from '@/services/api';
import { AuthShell } from '@/features/auth/components/auth-shell';

const forgotSchema = z.object({ email: z.email('Enter a valid email') });
type ForgotValues = z.infer<typeof forgotSchema>;

// Step 1. The reply is the same whether or not the email has an account.
export function ForgotPasswordPage() {
  const [forgot, { isLoading }] = useForgotPasswordMutation();
  const [sent, setSent] = useState(false);
  const form = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });

  async function onSubmit(values: ForgotValues) {
    try {
      await forgot(values).unwrap();
      setSent(true);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  if (sent) {
    return (
      <AuthShell title="Check your email" subtitle="If an account exists for that address, a reset link is on its way.">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex size-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <MailCheck className="size-7" />
          </div>
          <p className="text-sm text-muted-foreground">The link expires in one hour and works once.</p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Forgot your password?" subtitle="Enter your email and we will send you a reset link.">
      <form className="space-y-5" onSubmit={form.handleSubmit(onSubmit)}>
        <div className="space-y-2">
          <Label htmlFor="email" className="text-sm font-medium">Email</Label>
          <Input id="email" type="email" autoComplete="username" className="h-11" {...form.register('email')} />
          {form.formState.errors.email && <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>}
        </div>
        <Button type="submit" className="h-11 w-full" disabled={isLoading}>
          {isLoading ? 'Sending...' : 'Send reset link'}
        </Button>
      </form>
    </AuthShell>
  );
}

const resetSchema = z
  .object({
    password: z.string().min(8, 'At least 8 characters'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: 'The passwords do not match', path: ['confirm'] });
type ResetValues = z.infer<typeof resetSchema>;

// Step 2. Opened from the emailed link, which carries the token.
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [reset, { isLoading }] = useResetPasswordMutation();
  const form = useForm<ResetValues>({ resolver: zodResolver(resetSchema), defaultValues: { password: '', confirm: '' } });

  if (!token) {
    return (
      <AuthShell title="Link not valid" subtitle="This reset link is incomplete.">
        <Button asChild className="h-11 w-full">
          <Link to="/forgot-password">Request a new link</Link>
        </Button>
      </AuthShell>
    );
  }

  async function onSubmit(values: ResetValues) {
    try {
      await reset({ token, password: values.password }).unwrap();
      toast.success('Your password is updated. Sign in with the new one.');
      navigate('/', { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <AuthShell title="Choose a new password" subtitle="At least 8 characters.">
      <form className="space-y-5" onSubmit={form.handleSubmit(onSubmit)}>
        <div className="space-y-2">
          <Label htmlFor="password" className="text-sm font-medium">New password</Label>
          <PasswordInput id="password" autoComplete="new-password" className="h-11" {...form.register('password')} />
          {form.formState.errors.password && <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm" className="text-sm font-medium">Confirm new password</Label>
          <PasswordInput id="confirm" autoComplete="new-password" className="h-11" {...form.register('confirm')} />
          {form.formState.errors.confirm && <p className="text-xs text-destructive">{form.formState.errors.confirm.message}</p>}
        </div>
        <Button type="submit" className="h-11 w-full" disabled={isLoading}>
          {isLoading ? 'Saving...' : 'Save new password'}
        </Button>
      </form>
    </AuthShell>
  );
}
