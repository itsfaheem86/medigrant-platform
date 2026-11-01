import type { ReactNode } from 'react';
import type { Role } from '@/services/api';

// Renders children only for the listed roles. The API enforces the same rules; this keeps the UI consistent.
export function RoleGate({ roles, role, children }: { roles: Role[]; role: Role; children: ReactNode }) {
  if (!roles.includes(role)) {
    return <p className="text-sm text-muted-foreground">This page is not available for your role.</p>;
  }
  return <>{children}</>;
}
