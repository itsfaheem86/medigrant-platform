import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Globe2, Mail, Lock } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/password-input';
import { Label } from '@/components/ui/label';
import { getErrorMessage } from '@/lib/errors';
import { homeFor } from '@/lib/home';
import { useLoginMutation } from '@/services/api';

const schema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
});
type FormValues = z.infer<typeof schema>;

// Sign-in in the same visual language as hospital registration: gradient header, floating card.
export function LoginPage() {
  const [login, { isLoading, error }] = useLoginMutation();
  const navigate = useNavigate();
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="relative overflow-hidden bg-gradient-to-br from-teal-600 via-emerald-600 to-cyan-600 pb-24 pt-14 text-white">
        <div className="pointer-events-none absolute -left-16 -top-16 size-64 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-24 right-0 size-80 rounded-full bg-white/10" />
        <div className="relative mx-auto max-w-md px-6 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-white/15 shadow-lg ring-1 ring-white/30">
            <Globe2 className="size-6" />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">Medigrant</h1>
          <p className="mt-2 text-white/85">Sign in to run your clinic</p>
        </div>
      </header>

      <main className="relative mx-auto -mt-16 max-w-md px-4 pb-16">
        <div className="rounded-3xl bg-background p-8 shadow-2xl ring-1 ring-border">
          <div className="mb-6">
            <h2 className="text-xl font-semibold">Welcome back</h2>
            <p className="mt-1 text-sm text-muted-foreground">Use the email and password your hospital gave you.</p>
          </div>

          <form
            className="space-y-5"
            onSubmit={form.handleSubmit(async (values) => {
              // The API sets the session cookie and returns the role. Go straight to that role's home page. Going to "/"
              // would use the signed-in user cached from before, which can still be the previous account's role.
              await login(values)
                .unwrap()
                .then((session) => navigate(homeFor(session.role), { replace: true }))
                .catch((err: { data?: { code?: string } }) => {
                  // The hospital exists but has no plan yet. Continue at the plan step of registration.
                  if (err.data?.code === 'PLAN_REQUIRED') navigate('/register', { state: err.data });
                });
            })}
          >
            <div className="space-y-2">
              <Label htmlFor="email" className="text-sm font-medium">Email</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="email" type="email" autoComplete="username" className="h-11 pl-9" placeholder="you@hospital.com" {...form.register('email')} />
              </div>
              {form.formState.errors.email && <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm font-medium">Password</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <PasswordInput id="password" autoComplete="current-password" className="h-11 pl-9" {...form.register('password')} />
              </div>
              {form.formState.errors.password && <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>}
              <div className="text-right">
                <Link to="/forgot-password" className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                  Forgot password?
                </Link>
              </div>
            </div>

            {error && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
                {getErrorMessage(error)}
              </p>
            )}

            <Button type="submit" className="h-11 w-full text-base" disabled={isLoading}>
              {isLoading ? 'Signing in...' : 'Sign in'} {!isLoading && <ArrowRight />}
            </Button>
          </form>
        </div>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          New to Medigrant?{' '}
          <Link to="/register" className="font-medium text-foreground underline-offset-4 hover:underline">
            Register your hospital
          </Link>
        </p>
      </main>
    </div>
  );
}
