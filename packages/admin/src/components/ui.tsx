import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

export function Card({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }) {
  const styles = {
    primary: 'bg-[var(--brand)] text-white hover:opacity-90',
    ghost: 'text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50',
    danger: 'bg-rose-600 text-white hover:opacity-90',
  }[variant];
  return (
    <button
      {...props}
      className={`rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50 ${styles} ${className}`}
    />
  );
}

export function Input({ label, error, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="text-slate-700">{label}</span>
      <input
        {...props}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-[var(--brand)]"
      />
      {error && <span className="text-xs text-rose-700">{error}</span>}
    </label>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  const message = getErrorMessage(error);
  if (!message) return null;
  return <p className="text-sm text-rose-700" role="alert">{message}</p>;
}

// The API returns { message } on errors. RTK Query wraps it in error.data.
export function getErrorMessage(error: unknown): string | null {
  if (!error) return null;
  const data = (error as { data?: { message?: string | string[] } }).data;
  if (data?.message) return Array.isArray(data.message) ? data.message.join(', ') : data.message;
  return 'Something went wrong. Please try again.';
}
