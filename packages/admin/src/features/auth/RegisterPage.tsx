import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, Globe2, MapPin, Sparkles, UserRound, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm, type FieldPath, type UseFormRegisterReturn } from 'react-hook-form';
import { Link, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/password-input';
import { Label } from '@/components/ui/label';
import { getErrorMessage } from '@/lib/errors';
import { useChoosePlanMutation, useHospitalSlugAvailableQuery, useRegisterHospitalMutation } from '@/services/api';

const schema = z.object({
  hospitalName: z.string().trim().min(2, 'Enter the hospital name').max(120),
  slug: z
    .string()
    .trim()
    .min(3, 'At least 3 characters')
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers and hyphens'),
  address: z.string().trim().max(300).optional(),
  timezone: z.string().min(1, 'Pick a timezone'),
  adminName: z.string().trim().min(2, 'Enter your name').max(120),
  adminEmail: z.email('Enter a valid email'),
  password: z.string().min(8, 'At least 8 characters'),
  plan: z.enum(['free', 'pro']),
});
type FormValues = z.infer<typeof schema>;

type Step = {
  title: string;
  label: string;
  icon: LucideIcon;
  fields: FieldPath<FormValues>[];
};

// Steps 1-3 create the hospital account when step 3 is continued. Step 4 chooses the plan for that hospital.
const STEPS: Step[] = [
  { title: 'Tell us about your hospital', label: 'Hospital', icon: Building2, fields: ['hospitalName', 'slug', 'address'] },
  { title: 'Where and when you open', label: 'Location', icon: MapPin, fields: ['timezone'] },
  { title: 'Create the admin account', label: 'Admin', icon: UserRound, fields: ['adminName', 'adminEmail', 'password'] },
  { title: 'Choose a plan', label: 'Plan', icon: Sparkles, fields: ['plan'] },
];
const ACCOUNT_STEP = 2;
const PLAN_STEP = 3;

// Drafts survive a refresh. They are kept in sessionStorage, which clears when the tab closes.
// The password is never stored. Once the account exists, the setup token is stored so the plan step can finish.
const DRAFT_KEY = 'medigrant.register-draft';

type Setup = { hospitalId: string; setupToken: string };
type Draft = { step: number; values: Partial<Omit<FormValues, 'password'>>; setup?: Setup };

function loadDraft(): Draft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

// True when this tab has a hospital whose account exists but whose plan is not chosen yet.
export function hasPendingSetup(): boolean {
  return Boolean(loadDraft()?.setup);
}

function saveDraft(draft: Draft) {
  try {
    const { password: _password, ...values } = draft.values as Partial<FormValues>;
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ step: draft.step, values, setup: draft.setup }));
  } catch {
    // Storage can be blocked. The form still works, it just cannot resume after a refresh.
  }
}

// Sign-in sends an admin whose hospital has no plan yet here. They continue at the plan step, with no re-typing.
type ResumeState = {
  hospitalId: string;
  setupToken: string;
  hospitalName: string;
  slug: string;
  adminName: string;
  adminEmail: string;
};

function resumeDraft(state: unknown): Draft | null {
  const s = state as Partial<ResumeState> | null;
  if (!s?.setupToken || !s.hospitalId) return null;
  return {
    step: PLAN_STEP,
    values: { hospitalName: s.hospitalName, slug: s.slug, adminName: s.adminName, adminEmail: s.adminEmail },
    setup: { hospitalId: s.hospitalId, setupToken: s.setupToken },
  };
}

function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear if storage is blocked.
  }
}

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

const defaultValues: FormValues = {
  hospitalName: '',
  slug: '',
  address: '',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  adminName: '',
  adminEmail: '',
  password: '',
  plan: 'free',
};

const enterAnimation = `
@keyframes reg-enter { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
.reg-enter { animation: reg-enter 320ms ease-out both; }
@media (prefers-reduced-motion: reduce) { .reg-enter { animation: none; } }
`;

function isStatus(err: unknown, status: number) {
  return typeof err === 'object' && err !== null && 'status' in err && (err as { status: unknown }).status === status;
}

// Hospital self-registration. Step 3 creates the hospital and admin account. Step 4 chooses the plan:
// Free is active straight away, and Pro goes to Stripe Checkout while the hospital stays pending.
export function RegisterPage() {
  const [register, { isLoading: registering }] = useRegisterHospitalMutation();
  const [choosePlan, { isLoading: choosing }] = useChoosePlanMutation();
  const [done, setDone] = useState(false);
  const location = useLocation();
  const [draft] = useState<Draft | null>(() => resumeDraft(location.state) ?? loadDraft());
  const [step, setStep] = useState(() => draft?.step ?? 0);
  const [setup, setSetup] = useState<Setup | null>(() => draft?.setup ?? null);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { ...defaultValues, ...draft?.values, password: '' },
  });

  // The profile link follows the hospital name until the admin edits it by hand. A saved link that differs
  // from the name counts as edited.
  const [slugTouched, setSlugTouched] = useState(() => {
    const saved = draft?.values;
    return Boolean(saved?.slug && saved.slug !== slugify(saved.hospitalName ?? ''));
  });
  const hospitalName = form.watch('hospitalName');
  useEffect(() => {
    if (!slugTouched && !setup) form.setValue('slug', slugify(hospitalName));
  }, [hospitalName, slugTouched, setup, form]);

  // Live profile-link check. Waits until typing pauses, then asks the API. Step 1 is locked once the account exists.
  const typedSlug = form.watch('slug') ?? '';
  const [settledSlug, setSettledSlug] = useState(typedSlug);
  useEffect(() => {
    const timer = setTimeout(() => setSettledSlug(typedSlug), 400);
    return () => clearTimeout(timer);
  }, [typedSlug]);
  const slugFormatOk = /^[a-z0-9-]{3,60}$/.test(settledSlug);
  const slugCheck = useHospitalSlugAvailableQuery({ slug: settledSlug }, { skip: !slugFormatOk || Boolean(setup) });
  const slugStatus: SlugStatus = setup
    ? 'hidden'
    : typedSlug !== settledSlug
      ? 'checking'
      : !slugFormatOk
        ? 'invalid'
        : slugCheck.isFetching || !slugCheck.data
          ? 'checking'
          : slugCheck.data.available
            ? 'available'
            : 'taken';

  // Save every change, so a refresh resumes where the admin was.
  useEffect(() => {
    const subscription = form.watch((values) => saveDraft({ step, setup: setup ?? undefined, values: values as Partial<FormValues> }));
    return () => subscription.unsubscribe();
  }, [form, step, setup]);

  useEffect(() => {
    saveDraft({ step, setup: setup ?? undefined, values: form.getValues() });
  }, [step, setup, form]);

  // The account is created once, when the admin step is continued. Changes after that are not saved.
  async function createAccount() {
    const v = form.getValues();
    try {
      const result = await register({
        hospitalName: v.hospitalName,
        slug: v.slug,
        timezone: v.timezone,
        address: v.address || undefined,
        adminName: v.adminName,
        adminEmail: v.adminEmail,
        password: v.password,
      }).unwrap();
      setSetup({ hospitalId: result.hospitalId, setupToken: result.setupToken });
      setStep(PLAN_STEP);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function goNext() {
    if (step === ACCOUNT_STEP && setup) {
      setStep(PLAN_STEP);
      return;
    }
    const valid = await form.trigger(STEPS[step].fields);
    if (!valid) return;
    if (step === 0 && slugStatus === 'taken') {
      toast.error('That profile link is already taken. Choose another.');
      return;
    }
    if (step === ACCOUNT_STEP) {
      await createAccount();
      return;
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function goBack() {
    setStep((s) => Math.max(s - 1, 0));
  }

  async function activate() {
    if (!setup) return;
    const plan = form.getValues('plan');
    try {
      const result = await choosePlan({ setupToken: setup.setupToken, plan }).unwrap();
      clearDraft();
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      // Free: the API has already signed the admin in. Reload so the app picks up the session and opens the dashboard.
      setDone(true);
      window.location.assign('/');
    } catch (err) {
      toast.error(getErrorMessage(err));
      // The setup link expired. Start again, keeping what the admin typed.
      if (isStatus(err, 401)) {
        setSetup(null);
        setStep(ACCOUNT_STEP);
      }
    }
  }

  function onFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (step === PLAN_STEP) void activate();
    else void goNext();
  }

  const current = STEPS[step];
  const values = form.watch();
  const locked = Boolean(setup);
  const busy = registering || choosing;
  // Back is shown only after the first step, and never once the account exists.
  const showBack = !locked && step > 0;

  return (
    <div className="min-h-screen bg-muted/30">
      <style>{enterAnimation}</style>

      <header className="relative overflow-hidden bg-gradient-to-br from-teal-600 via-emerald-600 to-cyan-600 pb-24 pt-12 text-white">
        <div className="pointer-events-none absolute -left-16 -top-16 size-64 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-24 right-0 size-80 rounded-full bg-white/10" />
        <div className="relative mx-auto max-w-2xl px-6 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-white/15 shadow-lg ring-1 ring-white/30">
            <Globe2 className="size-6" />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Bring your clinic online</h1>
          <p className="mx-auto mt-3 max-w-md text-white/85">
            Patients across the platform will find your doctors and book directly. Setup takes about two minutes.
          </p>
        </div>
      </header>

      <main className="relative mx-auto -mt-16 max-w-2xl px-4 pb-16">
        {done ? (
          <div className="reg-enter rounded-3xl bg-background p-10 text-center shadow-2xl ring-1 ring-border">
            <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="size-9" />
            </div>
            <h2 className="mt-5 text-2xl font-semibold">Your hospital is live</h2>
            <p className="mx-auto mt-2 max-w-sm text-muted-foreground">Opening your dashboard...</p>
          </div>
        ) : (
          <div className="rounded-3xl bg-background shadow-2xl ring-1 ring-border">
            <Progress step={step} />

            <form onSubmit={onFormSubmit} className="p-6 md:p-8">
              <div key={step} className="reg-enter space-y-6">
                <div>
                  <p className="text-xs font-medium uppercase tracking-widest text-emerald-700">
                    Step {step + 1} of {STEPS.length}
                  </p>
                  <h2 className="mt-1 text-xl font-semibold">{current.title}</h2>
                  {locked && step < PLAN_STEP && (
                    <p className="mt-2 text-sm text-muted-foreground">Your account is created, so these details are locked.</p>
                  )}
                </div>

                {step === 0 && (
                  <div className="space-y-5">
                    <Field label="Hospital name" error={form.formState.errors.hospitalName?.message}>
                      <Input id="hospitalName" className="h-11" placeholder="Riverside Medical Center" disabled={locked} {...form.register('hospitalName')} />
                    </Field>
                    <Field
                      label="Profile link"
                      hint="Patients will find you at this address."
                      error={form.formState.errors.slug?.message}
                    >
                      <div className="flex h-11 items-center overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring">
                        <span className="shrink-0 border-r bg-muted px-3 text-sm text-muted-foreground">/hospitals/</span>
                        <input
                          id="slug"
                          className="min-w-0 flex-1 bg-transparent px-3 text-sm outline-none disabled:opacity-60"
                          autoComplete="off"
                          disabled={locked}
                          {...form.register('slug', { onChange: () => setSlugTouched(true) })}
                        />
                      </div>
                      <SlugHint status={slugStatus} />
                    </Field>
                    <Field label="Address (optional)" error={form.formState.errors.address?.message}>
                      <Input id="address" className="h-11" placeholder="12 River Road" disabled={locked} {...form.register('address')} />
                    </Field>
                  </div>
                )}

                {step === 1 && (
                  <div className="space-y-5">
                    <Field
                      label="Timezone"
                      hint="Appointment times are kept in this timezone. Patients see their own time next to it."
                      error={form.formState.errors.timezone?.message}
                    >
                      <select
                        id="timezone"
                        className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                        disabled={locked}
                        {...form.register('timezone')}
                      >
                        {timezones.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                )}

                {step === ACCOUNT_STEP && (
                  <div className="space-y-5">
                    <Field label="Your name" error={form.formState.errors.adminName?.message}>
                      <Input id="adminName" className="h-11" autoComplete="name" disabled={locked} {...form.register('adminName')} />
                    </Field>
                    <Field label="Email" hint="You will sign in with this." error={form.formState.errors.adminEmail?.message}>
                      <Input id="adminEmail" type="email" className="h-11" autoComplete="email" disabled={locked} {...form.register('adminEmail')} />
                    </Field>
                    {!locked && (
                      <Field
                        label="Password"
                        hint="At least 8 characters. It is not saved in this browser."
                        error={form.formState.errors.password?.message}
                      >
                        <PasswordInput id="password" className="h-11" autoComplete="new-password" {...form.register('password')} />
                      </Field>
                    )}
                  </div>
                )}

                {step === PLAN_STEP && (
                  <div className="space-y-6">
                    <div className="grid gap-4 md:grid-cols-2">
                      <PlanCard
                        value="free"
                        title="Free"
                        price="$0"
                        note="Active straight away"
                        points={['Up to 2 doctors', 'Patient booking site', 'Staff and schedules']}
                        register={form.register('plan')}
                        selected={values.plan === 'free'}
                      />
                      <PlanCard
                        value="pro"
                        title="Pro"
                        price="$29"
                        note="per month, paid with Stripe"
                        points={['Unlimited doctors', 'Website chat widget for your site', 'Priority support']}
                        register={form.register('plan')}
                        selected={values.plan === 'pro'}
                        highlight
                      />
                    </div>
                    <Summary values={values} />
                  </div>
                )}
              </div>

              <div className={`mt-8 flex items-center gap-3 border-t pt-6 ${showBack ? 'justify-between' : 'justify-end'}`}>
                {showBack && (
                  <Button type="button" variant="ghost" onClick={goBack} disabled={busy} className="h-11">
                    <ArrowLeft /> Back
                  </Button>
                )}
                {step < PLAN_STEP ? (
                  <Button type="submit" disabled={busy} className="h-11 px-6">
                    {registering ? 'Creating your account...' : 'Continue'} {!registering && <ArrowRight />}
                  </Button>
                ) : (
                  <Button type="button" onClick={activate} disabled={busy} className="h-11 px-6">
                    {choosing ? 'Setting up...' : values.plan === 'pro' ? 'Continue to payment' : 'Activate free plan'}
                  </Button>
                )}
              </div>
            </form>
          </div>
        )}

        {!done && !locked && (
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Already registered?{' '}
            <Link to="/" className="font-medium text-foreground underline-offset-4 hover:underline">
              Sign in
            </Link>
          </p>
        )}
      </main>
    </div>
  );
}

type SlugStatus = 'hidden' | 'invalid' | 'checking' | 'available' | 'taken';

// What the live check says about the profile link, shown above the field.
function SlugHint({ status }: { status: SlugStatus }) {
  const hint: Record<SlugStatus, { label: string; className: string } | null> = {
    hidden: null,
    invalid: null,
    checking: { label: 'Checking...', className: 'text-muted-foreground' },
    available: { label: 'Available', className: 'text-emerald-700' },
    taken: { label: 'Already taken. Choose another profile link.', className: 'text-destructive' },
  };
  const current = hint[status];
  if (!current) return null;
  return <p className={`text-xs font-medium ${current.className}`}>{current.label}</p>;
}

function Progress({ step }: { step: number }) {
  return (
    <ol className="grid grid-cols-4 gap-2 border-b px-6 py-5 md:px-8">
      {STEPS.map((s, index) => {
        const done = index < step;
        const active = index === step;
        const Icon = s.icon;
        return (
          <li key={s.label} className="flex flex-col items-center gap-2 text-center">
            <span
              className={[
                'flex size-10 items-center justify-center rounded-full border-2 transition-colors',
                done && 'border-emerald-600 bg-emerald-600 text-white',
                active && 'border-emerald-600 bg-emerald-50 text-emerald-700 shadow-md shadow-emerald-600/20',
                !done && !active && 'border-muted bg-background text-muted-foreground',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {done ? <Check className="size-5" /> : <Icon className="size-5" />}
            </span>
            <span className={`text-xs font-medium ${active ? 'text-foreground' : 'text-muted-foreground'}`}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label className="text-sm font-medium">{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function PlanCard({
  value,
  title,
  price,
  note,
  points,
  register,
  selected,
  highlight,
}: {
  value: 'free' | 'pro';
  title: string;
  price: string;
  note: string;
  points: string[];
  register: UseFormRegisterReturn<'plan'>;
  selected: boolean;
  highlight?: boolean;
}) {
  return (
    <label
      className={[
        'relative flex cursor-pointer flex-col gap-3 rounded-2xl border-2 p-5 transition',
        selected ? 'border-emerald-600 bg-emerald-50/60 shadow-lg shadow-emerald-600/10' : 'border-border hover:border-emerald-300',
      ].join(' ')}
    >
      <input type="radio" value={value} className="sr-only" {...register} />
      {highlight && (
        <span className="absolute -top-3 right-4 rounded-full bg-gradient-to-r from-teal-600 to-cyan-600 px-3 py-0.5 text-xs font-medium text-white">
          Most popular
        </span>
      )}
      <div className="flex items-center justify-between">
        <span className="text-lg font-semibold">{title}</span>
        <span
          className={`flex size-6 items-center justify-center rounded-full border-2 ${
            selected ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-muted-foreground/40'
          }`}
        >
          {selected && <Check className="size-3.5" />}
        </span>
      </div>
      <div>
        <span className="text-3xl font-semibold tracking-tight">{price}</span>
        <p className="text-xs text-muted-foreground">{note}</p>
      </div>
      <ul className="space-y-1.5 text-sm text-muted-foreground">
        {points.map((p) => (
          <li key={p} className="flex items-center gap-2">
            <Check className="size-4 text-emerald-600" />
            {p}
          </li>
        ))}
      </ul>
    </label>
  );
}

// What will be created, shown before the admin chooses a plan. The password is not shown.
function Summary({ values }: { values: Partial<FormValues> }) {
  const rows: [string, string | undefined][] = [
    ['Hospital', values.hospitalName],
    ['Profile link', values.slug ? `/hospitals/${values.slug}` : undefined],
    ['Timezone', values.timezone],
    ['Admin', values.adminName && values.adminEmail ? `${values.adminName} · ${values.adminEmail}` : undefined],
  ];
  return (
    <div className="rounded-2xl bg-muted/50 p-5">
      <p className="mb-3 text-sm font-semibold">Review</p>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="truncate font-medium">{value || '—'}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
