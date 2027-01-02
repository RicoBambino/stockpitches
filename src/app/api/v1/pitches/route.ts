import { getAllCompanies } from '@/lib/repository';
import type { ScreenerFilters } from '@/lib/types';
import { listResponse } from '../access';
import { companyOut } from '../serialize';

/** The first endpoint we published. It lists companies, and keeps its address, filters and field names. */
export async function GET(req: Request) {
  return listResponse(
    req,
    'companies',
    (params) => {
      const filters: ScreenerFilters = {
        q: params.get('q') ?? undefined,
        country: params.get('country') ?? undefined,
        sector: params.get('sector') ?? undefined,
        theme: params.get('theme') ?? undefined,
        stance: (params.get('stance') as ScreenerFilters['stance']) ?? undefined,
        sort: (params.get('sort') as ScreenerFilters['sort']) ?? 'conviction',
      };
      return getAllCompanies(filters).map(companyOut);
    },
    { totalAs: 'totalCompanies' }
  );
}
