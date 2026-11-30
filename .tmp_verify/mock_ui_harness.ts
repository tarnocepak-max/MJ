import http from 'http';
import bcrypt from 'bcryptjs';
import { createExpressApp } from '../server.ts';
import { setSupabaseBackendClientForTesting } from '../server/supabaseClient.ts';
import { DEFAULT_ROLE_PERMISSIONS } from '../src/services/authService.ts';

async function main() {
  process.env.SUPABASE_URL = 'https://mock-verify.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_mock_verify_key_1234567890';

  const passHash = await bcrypt.hash('VerifyPassword123!', 10);

  const tables: Record<string, any[]> = {
    users: [
      {
        id: 'u-sa-verify',
        username: 'superadmin',
        email: 'superadmin@morajaws.local',
        name: 'Super Admin Verify',
        role: 'super_admin',
        password_hash: passHash,
        active: true,
        is_deleted: false,
        session_version: 1,
        contractor: 'PT Mora Solusi',
        area: 'Jakarta Pusat',
        payload: { sessionVersion: 1, passwordHash: passHash }
      },
      {
        id: 'u-disp-verify',
        username: 'dispatch',
        email: 'dispatch@morajaws.local',
        name: 'Dispatch Verify',
        role: 'dispatch',
        password_hash: passHash,
        active: true,
        is_deleted: false,
        session_version: 1,
        contractor: 'PT Mora Solusi',
        area: 'Jakarta Pusat',
        payload: { sessionVersion: 1, passwordHash: passHash }
      }
    ],
    auth_sessions: [],
    refresh_tokens: [],
    login_attempts: [],
    app_settings: [],
    global_config_versions: [],
    audit_logs: [],
    contractors: [
      { id: 'c1', name: 'PT Mora Solusi', code: 'MORA', coverage_areas: ['Jakarta Pusat', 'Jakarta Selatan'], active: true, is_deleted: false },
      { id: 'c2', name: 'PT Sinergi Fiber', code: 'SNRG', coverage_areas: ['Bandung', 'Bekasi'], active: true, is_deleted: false }
    ],
    roles: [
      { id: 'r_sa', code: 'super_admin', name: 'Superadmin', permissions: [...DEFAULT_ROLE_PERMISSIONS.super_admin], version: 1 },
      { id: 'r_disp', code: 'dispatch', name: 'Dispatch', permissions: [...DEFAULT_ROLE_PERMISSIONS.dispatch], version: 1 },
      { id: 'r_lead', code: 'leader', name: 'Leader', permissions: [...DEFAULT_ROLE_PERMISSIONS.leader], version: 1 },
      { id: 'r_inst', code: 'installer', name: 'Installer', permissions: [...DEFAULT_ROLE_PERMISSIONS.installer], version: 1 }
    ],
    work_orders: [],
    wa_templates: [],
    droplists: [],
    droplist_items: []
  };

  const makeChain = (tableName: string) => {
    if (!tables[tableName]) tables[tableName] = [];
    const filters: Array<(r: any) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitNum: number | null = null;
    let isInsert = false;
    let insertRows: any[] = [];
    let isUpsert = false;
    let upsertRows: any[] = [];
    let isUpdate = false;
    let updatePatch: any = null;
    let isDelete = false;

    const evalFilters = (rows: any[]) => rows.filter(r => filters.every(f => f(r)));

    const execute = () => {
      const tbl = tables[tableName];
      if (isInsert) {
        const inserted = insertRows.map(r => JSON.parse(JSON.stringify(r)));
        tbl.push(...inserted);
        return { data: inserted, error: null };
      }
      if (isUpsert) {
        const out: any[] = [];
        for (const r of upsertRows) {
          const clone = JSON.parse(JSON.stringify(r));
          const keyField = tableName === 'app_settings' ? 'setting_key' : 'id';
          const idx = tbl.findIndex(x => x[keyField] !== undefined && x[keyField] === clone[keyField]);
          if (idx >= 0) {
            tbl[idx] = { ...tbl[idx], ...clone };
            out.push(tbl[idx]);
          } else {
            tbl.push(clone);
            out.push(clone);
          }
        }
        return { data: out, error: null };
      }
      if (isUpdate) {
        const matched = evalFilters(tbl);
        for (const m of matched) Object.assign(m, updatePatch);
        return { data: matched, error: null };
      }
      if (isDelete) {
        const matched = evalFilters(tbl);
        tables[tableName] = tbl.filter(r => !matched.includes(r));
        return { data: matched, error: null };
      }

      let out = evalFilters(tbl);
      if (orderCol) {
        out = [...out].sort((a, b) => {
          const av = String(a?.[orderCol!] ?? '');
          const bv = String(b?.[orderCol!] ?? '');
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (limitNum !== null) out = out.slice(0, limitNum);
      return { data: out, error: null };
    };

    const chain: any = {
      select: () => chain,
      eq: (col: string, val: any) => {
        filters.push(r => String(r?.[col] ?? '') === String(val ?? ''));
        return chain;
      },
      neq: (col: string, val: any) => {
        filters.push(r => String(r?.[col] ?? '') !== String(val ?? ''));
        return chain;
      },
      in: (col: string, vals: any[]) => {
        filters.push(r => vals.includes(r?.[col]));
        return chain;
      },
      is: (col: string, val: any) => {
        filters.push(r => (r?.[col] ?? null) === val);
        return chain;
      },
      ilike: (col: string, val: string) => {
        const clean = String(val ?? '').replace(/%/g, '').toLowerCase();
        filters.push(r => String(r?.[col] ?? '').toLowerCase() === clean || String(r?.[col] ?? '').toLowerCase().includes(clean));
        return chain;
      },
      or: (expr: string) => {
        const parts = String(expr || '').split(',');
        filters.push(r => {
          return parts.some(part => {
            const m = part.trim().match(/^([^.]+)\.([^.]+)\.(.+)$/);
            if (!m) return true;
            const [, col, op, rawVal] = m;
            const val = rawVal.replace(/^"|"$/g, '');
            if (op === 'eq') return String(r?.[col] ?? '') === val;
            if (op === 'ilike') return String(r?.[col] ?? '').toLowerCase() === val.replace(/%/g, '').toLowerCase();
            return false;
          });
        });
        return chain;
      },
      gte: () => chain,
      lte: () => chain,
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return chain;
      },
      limit: (n: number) => {
        limitNum = n;
        return chain;
      },
      insert: (rows: any[]) => {
        isInsert = true;
        insertRows = Array.isArray(rows) ? rows : [rows];
        return chain;
      },
      upsert: (rows: any[]) => {
        isUpsert = true;
        upsertRows = Array.isArray(rows) ? rows : [rows];
        return chain;
      },
      update: (patch: any) => {
        isUpdate = true;
        updatePatch = patch;
        return chain;
      },
      delete: () => {
        isDelete = true;
        return chain;
      },
      maybeSingle: async () => {
        const res = execute();
        return { data: res.data?.[0] ?? null, error: null };
      },
      single: async () => {
        const res = execute();
        return {
          data: res.data?.[0] ?? null,
          error: res.data?.[0] ? null : { code: 'PGRST116', message: 'Not found' }
        };
      },
      then: (resolve: any, reject: any) => Promise.resolve(execute()).then(resolve, reject)
    };
    return chain;
  };

  setSupabaseBackendClientForTesting({
    from: (tableName: string) => makeChain(tableName),
    storage: {
      from: () => ({
        list: async () => ({ data: [], error: null })
      })
    }
  } as any);

  const httpServer = http.createServer();
  const app = await createExpressApp({ httpServer, deferVite: false });
  httpServer.on('request', app);

  await new Promise<void>((resolve) => {
    httpServer.listen(3105, '127.0.0.1', () => {
      console.log('MOCK_VERIFY_SERVER_READY http://127.0.0.1:3105');
      resolve();
    });
  });
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
