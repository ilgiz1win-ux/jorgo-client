import { fetchBikeRepairs } from './bikeRepairs';
import { fetchJobs } from './masterJobs';
import { bishkekDay, fetchShifts, isMine } from './masterWork';
import { supabase } from './supabase';
import type { Master } from '../data/content';

// 052: точкадагы экран — ким жумушта, бүгүн канча саат иштеди, канча иш кылды.
// Акча суммалары, кардарлар, чектер экранга чыкпайт.
export type BoardMaster = { id: string; name: string; photoUrl: string; specialty: string; branch: string; working: boolean; firstIn?: string; lastOut?: string; minutes: number; jobs: number };

export async function fetchBoard(branch: string, masters: Master[]): Promise<BoardMaster[]> {
  if (supabase) {
    const { data, error } = await supabase.rpc('screen_board', { p_branch: branch });
    if (error) throw new Error(/screen_board|function|schema cache/.test(error.message) ? 'SQL иштетиле элек (052_branch_screen.sql)' : error.message);
    return ((data as (BoardMaster & { firstIn: string | null; lastOut: string | null })[]) ?? []).map((m) => ({ ...m, firstIn: m.firstIn ?? undefined, lastOut: m.lastOut ?? undefined }));
  }
  // Демо: ушул түзмөктөгү маалымат
  const today = bishkekDay();
  const [shifts, jobs, repairs] = await Promise.all([fetchShifts(today), fetchJobs(today), fetchBikeRepairs().catch(() => [])]);
  return masters
    .filter((m) => (m.active || shifts.some((s) => s.masterId === m.id && s.day === today)) && (!branch || m.branch === branch))
    .map((m) => {
      const sh = shifts.filter((s) => s.masterId === m.id && s.day === today);
      const minutes = sh.reduce((s, x) => s + Math.max(0, Math.round(((x.endedAt ? Date.parse(x.endedAt) : Date.now()) - Date.parse(x.startedAt)) / 60000)), 0);
      const ends = sh.map((s) => s.endedAt).filter(Boolean) as string[];
      return {
        id: m.id,
        name: m.name,
        photoUrl: m.photoUrl ?? '',
        specialty: m.specialty,
        branch: m.branch,
        working: sh.some((s) => !s.endedAt),
        firstIn: sh.map((s) => s.startedAt).sort()[0],
        lastOut: ends.sort().pop(),
        minutes,
        jobs: jobs.filter((j) => j.masterId === m.id && j.day === today).length + repairs.filter((r) => isMine(r, m) && bishkekDay(new Date(r.createdAt)) === today).length,
      };
    })
    .sort((a, b) => Number(b.working) - Number(a.working) || (a.firstIn ?? 'z').localeCompare(b.firstIn ?? 'z'));
}
