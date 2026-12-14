import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { wmTasksApi } from '../api/wmTasks';
import { useAuth } from '../auth/AuthContext';
import { WM_NAV } from '../layout/nav';
import { WmShell } from './WmShell';

export default function WmHomePage() {
  const nav = useNavigate();
  const { canAny, user } = useAuth();
  const items = WM_NAV.filter((i) => canAny(...i.perms));
  // what is waiting for this operator: picked orders to confirm as shipped, pallets the office asked to count again
  const pending = useQuery({ queryKey: ['wm-pending'], queryFn: wmTasksApi.pending, refetchInterval: 60_000, staleTime: 10_000 });
  const badge: Record<string, number> = { '/wm/ship': pending.data?.to_ship ?? 0, '/wm/recount': pending.data?.recount_orders ?? 0 };
  return (
    <WmShell title="Modo almacén" backTo="/" step={`Operador: ${user?.full_name ?? ''}`}>
      {items.length === 0 ? (
        <div className="py-12 text-center text-xl text-slate-300">Tu rol no tiene operaciones de piso asignadas.</div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.map((i) => (
            <button key={i.to} type="button" onClick={() => nav(i.to)} data-testid={`wm-nav-${i.to.split('/').pop()}`} className="relative flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl bg-slate-800 text-white active:bg-sky-700">
              {(badge[i.to] ?? 0) > 0 && (
                <span className="absolute right-2 top-2 grid h-9 min-w-9 place-items-center rounded-full bg-amber-400 px-2 text-lg font-black text-amber-950" data-testid={`wm-badge-${i.to.split('/').pop()}`}>
                  {badge[i.to]}
                </span>
              )}
              <span className="text-4xl leading-none">{i.icon}</span>
              <span className="text-xl font-black uppercase tracking-wide">{i.label}</span>
            </button>
          ))}
        </div>
      )}
    </WmShell>
  );
}
