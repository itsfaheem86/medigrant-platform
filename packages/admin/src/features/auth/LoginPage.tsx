import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Card, ErrorText, Input } from '../../components/ui';
import { useLoginMutation } from '../../services/api';

const schema = z.object({
  email: z.string().trim().email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
});
type FormValues = z.infer<typeof schema>;

export function LoginPage() {
  const [login, { isLoading, error }] = useLoginMutation();
  const form = useForm<FormValues>({ resolver: zodResolver(schema) });

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm">
        <Card title="Sign in to Medigrant">
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit(async (values) => {
              // The session cookie is set by the API. A successful login refreshes /auth/me in App.
              await login(values).unwrap().catch(() => undefined);
            })}
          >
            <Input label="Email" type="email" autoComplete="username" error={form.formState.errors.email?.message} {...form.register('email')} />
            <Input label="Password" type="password" autoComplete="current-password" error={form.formState.errors.password?.message} {...form.register('password')} />
            <ErrorText error={error} />
            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
