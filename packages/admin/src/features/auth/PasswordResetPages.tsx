import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Globe2, MailCheck } from 'lucide-react';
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

// Both pages share the sign-in look: a gradient header and a floating card.
function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="relative overflow-hidden bg-gradient-to-br from-teal-600 via-emerald-600 to-cyan-600 pb-24 pt-14 text-white">
        <div className="pointer-events-none absolute -left-16 -top-16 size-64 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-24 right-0 size-80 rounded-full bg-white/10" />
        <div className="relative mx-auto max-w-md px-6 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-white/15 shadow-lg ring-1 ring-white/30">
            <Globe2 className="size-6" />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-white/85">{subtitle}</p>
        </div>
      </header>
      <main className="relative mx-auto -mt-16 max-w-md px-4 pb-16">
        <div className="rounded-3xl bg-background p-8 shadow-2xl ring-1 ring-border">{children}</div>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          <Link to="/" className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline">
            <ArrowLeft className="size-3.5" /> Back to sign in
          </Link>
        </p>
      </main>
    </div>
  );
}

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
