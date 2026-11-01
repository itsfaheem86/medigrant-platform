// Who is making the query. Matches the app.role values the RLS policies check.
export type TenantRole = 'owner' | 'staff' | 'public' | 'registration' | 'booking';

export type TenantContext = {
  role: TenantRole;
  hospitalId?: string | null;
};

export type AuthUser = {
  sub: string;
  role: 'owner' | 'hospital_admin' | 'manager' | 'doctor' | 'front_desk';
  hospitalId: string | null;
};

// Owner sees everything. Every other logged-in user is scoped to their hospital.
export function tenantFromUser(user: AuthUser): TenantContext {
  if (user.role === 'owner') return { role: 'owner' };
  return { role: 'staff', hospitalId: user.hospitalId };
}
