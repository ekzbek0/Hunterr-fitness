/**
 * Koç "Stak": legal, evidence-graded supplements only (IOC 2018 consensus,
 * ISSN creatine and caffeine position stands; see docs/SOURCES.md). Doses stay
 * inside the published ranges; weight-based numbers are computed only when the
 * user entered a body weight. Prescription or banned substances are never in
 * this list: those go to the risk cards and a doctor. Food first: a
 * supplement only covers what meals do not. Pure.
 */
import type { HealthLevel } from './health';

export type SupplementId =
  | 'creatine'
  | 'caffeine'
  | 'protein'
  | 'beta-alanine'
  | 'nitrate'
  | 'bicarbonate'
  | 'vitamin-d'
  | 'carbohydrate'
  | 'omega-3';

export interface Supplement {
  id: SupplementId;
  name: string;
  evidence: 'A' | 'B' | 'C';
  /** Dose text when no body weight is known. */
  dose: string;
  timing: string;
  caution: string;
}

export const SUPPLEMENTS: readonly Supplement[] = [
  { id: 'creatine', name: 'Kreatin monohidrat', evidence: 'A', dose: '3-5 g/gün', timing: 'Her gün, saat fark etmez; döngü gerekmez',
    caution: '1-2 kg su tutulumu normal. Kreatinin değerini hafif yükseltebilir; tahlilde hekime söyle.' },
  { id: 'caffeine', name: 'Kafein', evidence: 'A', dose: '3-6 mg/kg, günde en fazla 400 mg', timing: 'Antrenmandan 30-60 dk önce; yatmadan en az 6 saat önce',
    caution: 'Çarpıntı, ritim sorunu, yüksek tansiyon veya kötü uykuda önerilmez.' },
  { id: 'protein', name: 'Protein tozu (whey veya bitkisel)', evidence: 'A', dose: 'Toplam protein 1,6-2,2 g/kg/gün', timing: '3-5 öğüne yay; toz yalnız yemekle kapanmayan açık için',
    caution: 'Böbrek hastalığında hekime sor.' },
  { id: 'beta-alanine', name: 'Beta-alanin', evidence: 'B', dose: '3,2-6,4 g/gün, 0,8-1,6 g bölünmüş', timing: 'En az 4 hafta her gün',
    caution: 'Karıncalanma zararsızdır; küçük bölünmüş doz azaltır.' },
  { id: 'nitrate', name: 'Diyet nitratı (pancar suyu)', evidence: 'B', dose: '6-8 mmol nitrat (yaklaşık 370-500 mg)', timing: 'Egzersizden 2-3 saat önce',
    caution: 'Antibakteriyel gargara etkiyi azaltır.' },
  { id: 'bicarbonate', name: 'Sodyum bikarbonat', evidence: 'B', dose: '0,2-0,3 g/kg', timing: '60-180 dk önce, karbonhidratlı öğünle',
    caution: 'Mide-bağırsak sorunu sık; tansiyon yüksekse önerilmez. Önce antrenmanda dene.' },
  { id: 'vitamin-d', name: 'D vitamini', evidence: 'B', dose: '1000-2000 IU/gün; hekimsiz 4000 IU üstü yok', timing: 'Yağlı öğünle',
    caution: 'Tercihen kan düzeyi (25-OH D) ölçülünce.' },
  { id: 'carbohydrate', name: 'Karbonhidrat (spor içeceği, jel)', evidence: 'A', dose: '60-150 dk eforda 30-60 g/saat', timing: 'Efor sırasında',
    caution: 'Bağırsak antrenmanla alıştırılır.' },
  { id: 'omega-3', name: 'Omega-3 (EPA + DHA)', evidence: 'C', dose: '1-2 g/gün', timing: 'Öğünle',
    caution: 'Kan sulandırıcı kullanıyorsan hekime sor.' },
];

export const supplementById = (id: string) => SUPPLEMENTS.find((s) => s.id === id);

export interface SupplementAdvice {
  id: SupplementId;
  name: string;
  allowed: boolean;
  dose: string;
  timing: string;
  note: string;
}

const STIMULANT_BLOCK = new Set<SupplementId>(['caffeine', 'bicarbonate']);

export function supplementAdvice(id: SupplementId, ctx: { weightKg: number | null; health: HealthLevel }): SupplementAdvice {
  const s = supplementById(id);
  if (!s) throw new RangeError(`unknown supplement ${id}`);
  let dose = s.dose;
  const kg = ctx.weightKg;
  if (kg !== null && Number.isFinite(kg) && kg > 0) {
    if (id === 'caffeine') dose = `${Math.min(400, Math.round(kg * 3))}-${Math.min(400, Math.round(kg * 6))} mg`;
    if (id === 'protein') dose = `Toplam ${Math.round(kg * 1.6)}-${Math.round(kg * 2.2)} g/gün (besinle birlikte)`;
    if (id === 'bicarbonate') dose = `${Math.round(kg * 0.2)}-${Math.round(kg * 0.3)} g`;
  }
  // Yellow/red health (blood pressure, rhythm, lab flags): no stimulants or sodium loading.
  const allowed = !(STIMULANT_BLOCK.has(id) && ctx.health !== 'green');
  return {
    id,
    name: s.name,
    allowed,
    dose,
    timing: s.timing,
    note: allowed ? s.caution : 'Sağlık göstergelerin sarı/kırmızıyken önerilmez. Hekiminle konuş.',
  };
}
