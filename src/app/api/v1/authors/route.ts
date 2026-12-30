import { getAllAuthors, getTrackRecord } from '@/lib/repository';
import { listResponse } from '../access';
import { authorOut } from '../serialize';

/** Best supported records first. Authors without a scored call come last. */
export async function GET(req: Request) {
  return listResponse(req, 'authors', () =>
    getAllAuthors()
      .map((a) => authorOut(a, getTrackRecord(a.id)))
      .sort((a, b) => (b.skillScore ?? -Infinity) - (a.skillScore ?? -Infinity) || a.publication.localeCompare(b.publication))
  );
}
