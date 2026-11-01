'use client';

// Red asterisk for required fields. The form footer explains it.
export function Required() {
  return <span className="ml-0.5 text-destructive" aria-hidden="true">*</span>;
}
