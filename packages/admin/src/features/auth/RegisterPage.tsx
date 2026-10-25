import { zodResolver } from '@hookform/resolvers/zod';
import { Stethoscope } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm, type UseFormRegisterReturn } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getErrorMessage } from '@/lib/errors';
import { useRegisterHospitalMutation } from '@/services/api';

const schema = z.object({
  hospitalName: z.string().trim().min(2, 'Enter the hospital name').max(120),
  slug: z
    .string()
    .trim()
    .min(3, 'At least 3 characters')
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers and hyphens'),
  timezone: z.string().min(1, 'Pick a timezone'),
  address: z.string().trim().max(300).optional(),
  adminName: z.string().trim().min(2, 'Enter your name').max(120),
  adminEmail: z.email('Enter a valid email'),
  password: z.string().min(10, 'At least 10 characters'),
  plan: z.enum(['free', 'pro']),
});
type FormValues = z.infer<typeof schema>;

// Lowercase, hyphen-separated, accents removed. Matches the API's slug rule.
const slugify = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

const timezones = (() => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return [Intl.DateTimeFormat().resolvedOptions().timeZone];
  }
})();

// Hospital self-registration. Free is active straight away. Pro goes to Stripe Checkout, and the hospital
// stays pending until the webhook confirms payment.
export function RegisterPage() {
  const [register, { isLoading }] = useRegisterHospitalMutation();
  const [done, setDone] = useState(false);
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      hospitalName: '',
      slug: '',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      address: '',
      adminName: '',
      adminEmail: '',
      password: '',
      plan: 'free',
    },
  });

  // The profile link follows the hospital name until the admin edits it by hand.
  const hospitalName = form.watch('hospitalName');
  const [slugTouched, setSlugTouched] = useState(false);
  useEffect(() => {
    if (!slugTouched) form.setValue('slug', slugify(hospitalName), { shouldValidate: false });
  }, [hospitalName, slugTouched, form]);

  async function onSubmit(values: FormValues) {
    try {
      const result = await register({ ...values, address: values.address || undefined }).unwrap();
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      setDone(true);
      toast.success('Hospital created. Sign in with your admin email.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Stethoscope className="size-5" />
          </div>
          <h1 className="text-xl font-semibold">Register your hospital</h1>
          <p className="text-sm text-muted-foreground">Set up your clinic on Medigrant in a few minutes.</p>
        </div>

        {done ? (
          <Card>
            <CardHeader>
              <CardTitle>You are set up</CardTitle>
              <CardDescription>Your free plan is active. Sign in with the admin email you just used.</CardDescription>
            </CardHeader>
            <CardFooter>
              <Button asChild className="w-full">
                <Link to="/">Go to sign in</Link>
              </Button>
            </CardFooter>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Hospital</CardTitle>
              <CardDescription>How patients will find you.</CardDescription>
            </CardHeader>
            <form onSubmit={form.handleSubmit(onSubmit)}>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="hospitalName">Hospital name</Label>
                  <Input id="hospitalName" {...form.register('hospitalName')} />
                  {form.formState.errors.hospitalName && (
                    <p className="text-xs text-destructive">{form.formState.errors.hospitalName.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="slug">Profile link</Label>
                  <div className="flex items-center overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring">
                    <span className="shrink-0 border-r bg-muted px-3 py-2 text-sm text-muted-foreground">/hospitals/</span>
                    <input
                      id="slug"
                      className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none"
                      autoComplete="off"
                      {...form.register('slug', { onChange: () => setSlugTouched(true) })}
                    />
                  </div>
                  {form.formState.errors.slug && (
                    <p className="text-xs text-destructive">{form.formState.errors.slug.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="timezone">Timezone</Label>
                  <select
                    id="timezone"
                    className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    {...form.register('timezone')}
                  >
                    {timezones.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-muted-foreground">Appointment times are kept in this timezone.</p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="address">Address (optional)</Label>
                  <Input id="address" {...form.register('address')} />
                </div>

                <h2 className="pt-2 text-sm font-semibold">Admin account</h2>
                <div className="space-y-2">
                  <Label htmlFor="adminName">Your name</Label>
                  <Input id="adminName" autoComplete="name" {...form.register('adminName')} />
                  {form.formState.errors.adminName && (
                    <p className="text-xs text-destructive">{form.formState.errors.adminName.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="adminEmail">Email</Label>
                  <Input id="adminEmail" type="email" autoComplete="email" {...form.register('adminEmail')} />
                  {form.formState.errors.adminEmail && (
                    <p className="text-xs text-destructive">{form.formState.errors.adminEmail.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input id="password" type="password" autoComplete="new-password" {...form.register('password')} />
                  {form.formState.errors.password && (
                    <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>
                  )}
                </div>

                <h2 className="pt-2 text-sm font-semibold">Plan</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <PlanOption
                    value="free"
                    title="Free"
                    price="$0"
                    points={['Up to 2 doctors', 'Active straight away']}
                    register={form.register('plan')}
                  />
                  <PlanOption
                    value="pro"
                    title="Pro"
                    price="$29 / month"
                    points={['Unlimited doctors', 'Website chat widget', 'Pay with Stripe']}
                    register={form.register('plan')}
                  />
                </div>
              </CardContent>
              <CardFooter className="flex-col gap-3">
                <Button type="submit" className="w-full" disabled={isLoading}>
                  {isLoading ? 'Creating your hospital...' : 'Create hospital'}
                </Button>
                <p className="text-sm text-muted-foreground">
                  Already registered?{' '}
                  <Link to="/" className="font-medium text-foreground underline-offset-4 hover:underline">
                    Sign in
                  </Link>
                </p>
              </CardFooter>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}

function PlanOption({
  value,
  title,
  price,
  points,
  register,
}: {
  value: 'free' | 'pro';
  title: string;
  price: string;
  points: string[];
  register: UseFormRegisterReturn<'plan'>;
}) {
  return (
    <label className="flex cursor-pointer flex-col gap-2 rounded-lg border p-4 has-[:checked]:border-primary has-[:checked]:ring-1 has-[:checked]:ring-primary">
      <div className="flex items-center justify-between">
        <span className="font-semibold">{title}</span>
        <input type="radio" value={value} className="size-4 accent-primary" {...register} />
      </div>
      <span className="text-sm text-muted-foreground">{price}</span>
      <ul className="space-y-1 text-xs text-muted-foreground">
        {points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </label>
  );
}
