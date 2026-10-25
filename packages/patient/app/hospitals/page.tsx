import { getJson, Hospital } from '@/lib/api';

export default async function HospitalsPage() {
  const hospitals = await getJson<Hospital[]>('/patient/hospitals');

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Hospitals</h1>
      <ul className="grid gap-4 sm:grid-cols-2">
        {hospitals.map((h) => (
          <li key={h.id} className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
            <p className="font-medium">{h.name}</p>
            {h.address && <p className="text-sm text-slate-600">{h.address}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
