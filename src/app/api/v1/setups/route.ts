import { getSetups } from '@/lib/repository';
import { listResponse } from '../access';
import { setupOut } from '../serialize';

/** Filter: id. In CSV every row carries the setup it belongs to. */
export async function GET(req: Request) {
  return listResponse(
    req,
    'setups',
    (params) => {
      const id = params.get('id');
      return getSetups()
        .filter((s) => !id || s.id === id)
        .map(setupOut);
    },
    { csvRows: (setups) => setups.flatMap((s) => s.rows.map((row) => ({ setup: s.id, ...row }))) }
  );
}
