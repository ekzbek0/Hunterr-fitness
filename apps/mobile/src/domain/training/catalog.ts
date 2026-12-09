/**
 * Original exercise catalog (content version 2: v1 + Koç PPL entries). Each entry is one
 * progression series: changing the exercise or its equipment is a different
 * series. How-to text is short original guidance; no video URLs are invented.
 */
import type { Equipment, Limitation } from './profile';

export const CATALOG_VERSION = 2;

export type Pattern =
  | 'horizontal-push'
  | 'vertical-push'
  | 'horizontal-pull'
  | 'vertical-pull'
  | 'squat'
  | 'hinge'
  | 'single-leg'
  | 'triceps'
  | 'biceps'
  | 'lateral-raise'
  | 'calves'
  | 'core'
  // Catalog v2 (Koç PPL): isolation patterns for the A/B push-pull-legs template.
  | 'chest-fly'
  | 'rear-delt'
  | 'knee-extension'
  | 'knee-flexion';

/**
 * total: whole implement; per-dumbbell: one hand's dumbbell; bodyweight: added
 * load only; band: elastic resistance, never expressed or progressed as kg/lb.
 */
export type LoadConvention = 'total' | 'per-dumbbell' | 'bodyweight' | 'band';

export interface Exercise {
  id: string;
  name: string;
  pattern: Pattern;
  /** All items are required. */
  equipment: Equipment[];
  loadConvention: LoadConvention;
  /** Declared limitations that exclude this exercise. */
  restrictedBy: Limitation[];
  howTo: string;
}

export const EXERCISES: readonly Exercise[] = [
  { id: 'bb-bench-press', name: 'Halter bench press', pattern: 'horizontal-push', equipment: ['barbell', 'bench'], loadConvention: 'total', restrictedBy: ['wrist-loading'],
    howTo: 'Kürek kemiklerini sıkıştır, ayakları yere bas. Barı göğsün alt kısmına kontrollü indir, dirsekler gövdeyle yaklaşık 45°.' },
  { id: 'db-bench-press', name: 'Dambıl bench press', pattern: 'horizontal-push', equipment: ['dumbbell', 'bench'], loadConvention: 'per-dumbbell', restrictedBy: [],
    howTo: 'Dambılları göğüs hizasından yukarı it; omuzlar sehpada sabit, hareket ağrısız aralıkta kalsın.' },
  { id: 'machine-chest-press', name: 'Makinede göğüs press', pattern: 'horizontal-push', equipment: ['machine'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Koltuk yüksekliğini tutamaçlar göğüs ortasına gelecek şekilde ayarla; itişte dirsekleri kilitlemeden uzat.' },
  { id: 'push-up', name: 'Şınav', pattern: 'horizontal-push', equipment: ['bodyweight'], loadConvention: 'bodyweight', restrictedBy: ['wrist-loading'],
    howTo: 'Gövde düz bir çizgi; göğsü yere yaklaştırıp it. Zor gelirse elleri yüksek bir yüzeye koy.' },
  { id: 'db-shoulder-press', name: 'Dambıl omuz press', pattern: 'vertical-push', equipment: ['dumbbell'], loadConvention: 'per-dumbbell', restrictedBy: ['overhead'],
    howTo: 'Karın sıkı, belini aşırı kavislendirme. Dambılları kulak hizasından baş üstüne it.' },
  { id: 'bb-overhead-press', name: 'Ayakta halter omuz press', pattern: 'vertical-push', equipment: ['barbell'], loadConvention: 'total', restrictedBy: ['overhead', 'spinal-loading'],
    howTo: 'Kalça ve karın sıkı; barı yüzüne yakın düz bir çizgide baş üstüne it.' },
  { id: 'bb-row', name: 'Halter row', pattern: 'horizontal-pull', equipment: ['barbell'], loadConvention: 'total', restrictedBy: ['spinal-loading'],
    howTo: 'Kalçadan öne eğil, sırt nötr. Barı karnına doğru çek, kürek kemiklerini birleştir.' },
  { id: 'db-one-arm-row', name: 'Tek kol dambıl row', pattern: 'horizontal-pull', equipment: ['dumbbell', 'bench'], loadConvention: 'per-dumbbell', restrictedBy: [],
    howTo: 'Bir el ve diz sehpada. Dambılı kalçana doğru çek; gövdeni döndürme.' },
  { id: 'cable-row', name: 'Kablolu oturarak row', pattern: 'horizontal-pull', equipment: ['cable'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Göğüs dik, tutamağı karnına çek; geri bırakırken omuzları öne savurma.' },
  { id: 'band-row', name: 'Lastikle row', pattern: 'horizontal-pull', equipment: ['bands'], loadConvention: 'band', restrictedBy: [],
    howTo: 'Lastiği sabit bir noktaya bağla; dirsekleri geriye çekerek kürek kemiklerini birleştir.' },
  { id: 'pull-up', name: 'Barfiks', pattern: 'vertical-pull', equipment: ['pullup-bar'], loadConvention: 'bodyweight', restrictedBy: [],
    howTo: 'Omuzları aşağı çekerek başla; göğsü bara yaklaştır. Gerekirse lastik desteği kullan.' },
  { id: 'lat-pulldown', name: 'Lat pulldown', pattern: 'vertical-pull', equipment: ['cable'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Barı köprücük kemiğine doğru çek; gövdeyi geriye savurma.' },
  { id: 'bb-back-squat', name: 'Halter squat', pattern: 'squat', equipment: ['barbell'], loadConvention: 'total', restrictedBy: ['spinal-loading', 'deep-knee-flexion'],
    howTo: 'Bar üst sırtta, ayaklar omuz genişliğinde. Kalçayı geri ve aşağı indir, dizler ayak uçlarıyla aynı yönde.' },
  { id: 'goblet-squat', name: 'Goblet squat', pattern: 'squat', equipment: ['dumbbell'], loadConvention: 'total', restrictedBy: ['deep-knee-flexion'],
    howTo: 'Tek dambılı göğüs önünde tut; gövde dik, ağrısız derinliğe kadar çömel.' },
  { id: 'leg-press', name: 'Leg press', pattern: 'squat', equipment: ['machine'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Bel sırtlıkta kalsın; platformu topuklarla it, dizleri kilitleme. Derinliği ağrısız aralıkta tut.' },
  { id: 'box-squat-bw', name: 'Sandalyeye otur-kalk', pattern: 'squat', equipment: ['bodyweight'], loadConvention: 'bodyweight', restrictedBy: [],
    howTo: 'Bir sandalyeye kontrollü otur ve topuklarla iterek kalk. Yüksekliği konforlu seç.' },
  { id: 'bb-rdl', name: 'Halter Romanian deadlift', pattern: 'hinge', equipment: ['barbell'], loadConvention: 'total', restrictedBy: ['spinal-loading'],
    howTo: 'Dizler hafif bükük, kalçayı geriye it; bar bacaklara yakın, sırt nötr.' },
  { id: 'db-rdl', name: 'Dambıl Romanian deadlift', pattern: 'hinge', equipment: ['dumbbell'], loadConvention: 'per-dumbbell', restrictedBy: [],
    howTo: 'Dambıllar bacak önünde; kalçadan menteşe yap, arka bacakta gerilme hissedince geri dön.' },
  { id: 'glute-bridge', name: 'Kalça köprüsü', pattern: 'hinge', equipment: ['bodyweight'], loadConvention: 'bodyweight', restrictedBy: [],
    howTo: 'Sırtüstü, dizler bükülü. Topuklarla iterek kalçayı kaldır, üstte kalçayı sık.' },
  { id: 'db-split-squat', name: 'Dambıl split squat', pattern: 'single-leg', equipment: ['dumbbell'], loadConvention: 'per-dumbbell', restrictedBy: ['deep-knee-flexion'],
    howTo: 'Bir ayak önde bir ayak geride; arka dizi yere doğru indir, gövde dik.' },
  { id: 'step-up-bw', name: 'Basamağa çıkış', pattern: 'single-leg', equipment: ['bodyweight'], loadConvention: 'bodyweight', restrictedBy: [],
    howTo: 'Alçak bir basamağa öndeki ayakla it ve çık; kontrollü in.' },
  { id: 'cable-pushdown', name: 'Kablolu triceps pushdown', pattern: 'triceps', equipment: ['cable'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Dirsekler gövdenin yanında sabit; tutamağı aşağı itip kontrollü bırak.' },
  { id: 'db-overhead-extension', name: 'Dambıl baş üstü triceps', pattern: 'triceps', equipment: ['dumbbell'], loadConvention: 'total', restrictedBy: ['overhead'],
    howTo: 'Tek dambılı iki elle baş üstünde tut; dirsekleri sabit tutarak başın arkasına indir.' },
  { id: 'bench-dip', name: 'Sehpada dips', pattern: 'triceps', equipment: ['bench'], loadConvention: 'bodyweight', restrictedBy: ['wrist-loading'],
    howTo: 'Eller sehpada, kalça sehpaya yakın; dirsekleri geriye bükerek in, omuz ağrısı olursa aralığı kısalt.' },
  { id: 'db-curl', name: 'Dambıl biceps curl', pattern: 'biceps', equipment: ['dumbbell'], loadConvention: 'per-dumbbell', restrictedBy: [],
    howTo: 'Dirsekler gövde yanında; dambılları savurmadan kaldır ve yavaş indir.' },
  { id: 'band-curl', name: 'Lastikle biceps curl', pattern: 'biceps', equipment: ['bands'], loadConvention: 'band', restrictedBy: [],
    howTo: 'Lastiğin ortasına bas; dirsekleri sabit tutarak çek.' },
  { id: 'db-lateral-raise', name: 'Dambıl yana açış', pattern: 'lateral-raise', equipment: ['dumbbell'], loadConvention: 'per-dumbbell', restrictedBy: [],
    howTo: 'Dirsekler hafif bükük; dambılları omuz hizasına kadar yana kaldır.' },
  { id: 'calf-raise', name: 'Ayakta baldır kaldırma', pattern: 'calves', equipment: ['bodyweight'], loadConvention: 'bodyweight', restrictedBy: [],
    howTo: 'Parmak uçlarında yüksel, üstte kısa dur ve yavaşça in.' },
  { id: 'dead-bug', name: 'Dead bug', pattern: 'core', equipment: ['bodyweight'], loadConvention: 'bodyweight', restrictedBy: [],
    howTo: 'Sırtüstü, bel yere yakın. Karşı kol ve bacağı yavaşça uzatıp geri getir.' },
  // ---- catalog v2: entries used by the Koç PPL A/B template ----
  { id: 'incline-db-press', name: 'Eğimli dambıl press', pattern: 'horizontal-push', equipment: ['dumbbell', 'bench'], loadConvention: 'per-dumbbell', restrictedBy: [],
    howTo: 'Sehpayı 30-45° eğime ayarla. Dambılları üst göğüs hizasından yukarı it; alt noktada sıçratmadan kontrollü dur.' },
  { id: 'incline-smith-press', name: 'Eğimli smith press', pattern: 'horizontal-push', equipment: ['machine', 'bench'], loadConvention: 'total', restrictedBy: ['wrist-loading'],
    howTo: 'Sehpa 30° eğimde, bar üst göğse iner. Kürekler sıkı; barı 2-3 saniyede indir, sıçratmadan it.' },
  { id: 'machine-shoulder-press', name: 'Makinede omuz press', pattern: 'vertical-push', equipment: ['machine'], loadConvention: 'total', restrictedBy: ['overhead'],
    howTo: 'Tutamaçlar omuz hizasında başlasın; belini sırtlıktan ayırmadan yukarı it, dirsekleri kilitleme.' },
  { id: 'cable-lateral-raise', name: 'Kablolu yana açış', pattern: 'lateral-raise', equipment: ['cable'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Makaraya yan dur, tutamağı karşı elle tut. Dirsek hafif bükük, kolu omuz hizasına kadar yana kaldır.' },
  { id: 'cable-overhead-triceps', name: 'Kablolu baş üstü triceps', pattern: 'triceps', equipment: ['cable'], loadConvention: 'total', restrictedBy: ['overhead'],
    howTo: 'Makaraya sırtını dön, halatı baş arkasında tut. Dirsekleri sabit tutarak kolları öne-yukarı uzat.' },
  { id: 'ez-skullcrusher', name: 'EZ bar skullcrusher', pattern: 'triceps', equipment: ['barbell', 'bench'], loadConvention: 'total', restrictedBy: ['wrist-loading'],
    howTo: 'Sırtüstü yat, barı alnın arkasına doğru dirseklerden bükerek indir; dirsekler dışa açılmasın.' },
  { id: 'cable-fly', name: 'Kablolu göğüs açış (fly)', pattern: 'chest-fly', equipment: ['cable'], loadConvention: 'total', restrictedBy: [],
    howTo: 'İki makaranın ortasında dur, dirsekler hafif bükük. Kolları önde birleştir, açarken omuz önünde zorlanma hissi olmasın.' },
  { id: 'chest-supported-tbar-row', name: 'Göğüs destekli T-bar row', pattern: 'horizontal-pull', equipment: ['machine'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Göğsü pede yasla; tutamakları karnına doğru çek, kürek kemiklerini birleştirip kontrollü bırak.' },
  { id: 'machine-row', name: 'Göğüs destekli makine row', pattern: 'horizontal-pull', equipment: ['machine'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Koltuğu tutamaklar göğüs hizasına gelecek şekilde ayarla; dirsekleri geriye çek, omuzları kulaktan uzak tut.' },
  { id: 'single-arm-cable-row', name: 'Tek kol kablo row', pattern: 'horizontal-pull', equipment: ['cable'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Gövde sabit, tutamağı kalçana doğru çek; gövdeni döndürerek yükü savurma.' },
  { id: 'neutral-pulldown', name: 'Nötr tutuş pulldown', pattern: 'vertical-pull', equipment: ['cable'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Avuçlar birbirine bakar. Tutamağı üst göğse çek, yukarıda omuzları kontrollü bırak.' },
  { id: 'straight-arm-pulldown', name: 'Düz kol pulldown', pattern: 'vertical-pull', equipment: ['cable'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Kollar neredeyse düz, barı kalçana doğru yay çizerek indir; gövdeyi sallama.' },
  { id: 'face-pull', name: 'Face pull', pattern: 'rear-delt', equipment: ['cable'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Halatı yüz hizasına çek, elleri kulakların yanına aç; omuzları yukarı kaldırma.' },
  { id: 'reverse-pec-deck', name: 'Ters pec deck', pattern: 'rear-delt', equipment: ['machine'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Göğüs pede yaslı; kolları yana açarak arka omzu çalıştır, kürekleri sıkıştırmadan kontrollü dön.' },
  { id: 'incline-db-curl', name: 'Eğimli sehpada dambıl curl', pattern: 'biceps', equipment: ['dumbbell', 'bench'], loadConvention: 'per-dumbbell', restrictedBy: [],
    howTo: 'Sehpa 45-60° eğimde, kollar aşağı sarkar. Dirseği öne getirmeden dambılları kaldır, yavaş indir.' },
  { id: 'hammer-curl', name: 'Hammer curl', pattern: 'biceps', equipment: ['dumbbell'], loadConvention: 'per-dumbbell', restrictedBy: [],
    howTo: 'Avuçlar birbirine bakar; dirsekler gövde yanında sabit, dambılları savurmadan kaldır.' },
  { id: 'ez-bar-curl', name: 'EZ bar curl', pattern: 'biceps', equipment: ['barbell'], loadConvention: 'total', restrictedBy: [],
    howTo: 'EZ barı açılı tutamaktan kavra; dirsekleri sabit tutarak kaldır, belinden destek alma.' },
  { id: 'cable-curl', name: 'Kablolu curl', pattern: 'biceps', equipment: ['cable'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Alt makarada düz bar veya halat; dirsekler gövde yanında, tepede kısa sıkıştır.' },
  { id: 'hack-squat', name: 'Hack squat', pattern: 'squat', equipment: ['machine'], loadConvention: 'total', restrictedBy: ['deep-knee-flexion'],
    howTo: 'Sırt pede tam yaslı, ayaklar platformun ortasında. Ağrısız derinliğe in, nefesi tutmadan kontrollü it.' },
  { id: 'bulgarian-split-squat', name: 'Bulgar split squat', pattern: 'single-leg', equipment: ['dumbbell', 'bench'], loadConvention: 'per-dumbbell', restrictedBy: ['deep-knee-flexion'],
    howTo: 'Arka ayak sehpada. Öndeki ayakla dengede kal, arka dizi yere doğru indir; her bacak ayrı sayılır.' },
  { id: 'hip-thrust', name: 'Hip thrust', pattern: 'hinge', equipment: ['barbell', 'bench'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Üst sırt sehpada, bar kalçada (pedli). Topuklarla it, üstte kalçayı sık; belini aşırı kavislendirme.' },
  { id: 'back-extension', name: 'Back extension', pattern: 'hinge', equipment: ['machine'], loadConvention: 'bodyweight', restrictedBy: [],
    howTo: 'Kalça pedin üst kenarında. Kalçadan menteşe yap, gövde bacaklarla düz çizgiye gelene kadar kalk; aşırı geriye eğilme.' },
  { id: 'leg-extension', name: 'Leg extension', pattern: 'knee-extension', equipment: ['machine'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Diz eklemi makinenin eksenine hizalı. Bacakları uzat, tepede kısa dur, yavaşça indir.' },
  { id: 'lying-leg-curl', name: 'Yüzüstü leg curl', pattern: 'knee-flexion', equipment: ['machine'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Kalça pede bastırılı; topukları kalçaya doğru çek, kontrollü uzat.' },
  { id: 'seated-leg-curl', name: 'Oturarak leg curl', pattern: 'knee-flexion', equipment: ['machine'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Uyluk pedi sıkı; topukları aşağı-geri çek, dönüşte ağırlığı bırakma.' },
  { id: 'seated-calf-raise', name: 'Oturarak baldır', pattern: 'calves', equipment: ['machine'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Ped dizlerin üstünde; topukları tam aşağı indirip parmak uçlarında yüksel, tepede kısa dur.' },
  { id: 'machine-calf-raise', name: 'Makinede ayakta baldır', pattern: 'calves', equipment: ['machine'], loadConvention: 'total', restrictedBy: ['spinal-loading'],
    howTo: 'Omuz pedleri altında dik dur; tam aralıkta yüksel ve yavaş in, dizleri kilitleme.' },
  { id: 'cable-crunch', name: 'Kablolu crunch', pattern: 'core', equipment: ['cable'], loadConvention: 'total', restrictedBy: [],
    howTo: 'Dizlerin üstünde, halat başın yanında. Kalçayı sabit tutarak omurgayı bük, kontrollü geri dön.' },
  { id: 'db-fly', name: 'Dambıl fly', pattern: 'chest-fly', equipment: ['dumbbell', 'bench'], loadConvention: 'per-dumbbell', restrictedBy: [],
    howTo: 'Dirsekler hafif bükük; dambılları göğüs gerilene kadar yana aç, omuz önünde batma olursa aralığı kısalt.' },
  { id: 'band-pull-apart', name: 'Lastikle pull-apart', pattern: 'rear-delt', equipment: ['bands'], loadConvention: 'band', restrictedBy: [],
    howTo: 'Lastiği omuz genişliğinde tut; kolları yana açarak göğse getir, omuzları aşağıda tut.' },
  { id: 'db-rear-delt-raise', name: 'Öne eğik dambıl arka omuz', pattern: 'rear-delt', equipment: ['dumbbell'], loadConvention: 'per-dumbbell', restrictedBy: [],
    howTo: 'Kalçadan öne eğil, sırt nötr. Dambılları yana açarak arka omzu çalıştır, savurma.' },
  { id: 'nordic-curl-assisted', name: 'Destekli nordic curl', pattern: 'knee-flexion', equipment: ['bodyweight'], loadConvention: 'bodyweight', restrictedBy: [],
    howTo: 'Ayak bileklerini sabitle; gövdeyi dizlerden öne kontrollü indir, ellerle yere destek alıp geri it. Kısa aralıkla başla.' },
];

export function exerciseById(id: string): Exercise | undefined {
  return EXERCISES.find((e) => e.id === id);
}

export function isAvailable(ex: Exercise, equipment: readonly Equipment[], limitations: readonly Limitation[]): boolean {
  return ex.equipment.every((e) => equipment.includes(e)) && !ex.restrictedBy.some((l) => limitations.includes(l));
}

/** Alternatives keep the movement pattern and respect equipment and limitations. */
export function alternativesFor(
  exerciseId: string,
  equipment: readonly Equipment[],
  limitations: readonly Limitation[],
): Exercise[] {
  const ex = exerciseById(exerciseId);
  if (!ex) return [];
  return EXERCISES.filter((e) => e.pattern === ex.pattern && e.id !== ex.id && isAvailable(e, equipment, limitations));
}

/**
 * Which user-confirmed equipment increment applies to an exercise. Dumbbell
 * increments are the step between single dumbbells (applies per dumbbell).
 * Bands have no load increment: resistance is not kilograms.
 */
export const INCREMENT_KEYS = ['barbell', 'dumbbell', 'machine', 'cable', 'added-weight'] as const;
export type IncrementKey = (typeof INCREMENT_KEYS)[number];

export function incrementKeyFor(ex: Exercise): IncrementKey | null {
  if (ex.loadConvention === 'band') return null;
  if (ex.equipment.includes('barbell')) return 'barbell';
  if (ex.equipment.includes('dumbbell')) return 'dumbbell';
  if (ex.equipment.includes('machine')) return 'machine';
  if (ex.equipment.includes('cable')) return 'cable';
  if (ex.loadConvention === 'bodyweight') return 'added-weight';
  return null;
}
