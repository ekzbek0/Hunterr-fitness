/**
 * Koç orchestrator ("Şef"): a fixed, code-defined pipeline of rule-based
 * agents (no LLM, no network; AVCI stays offline and free). Every agent reads
 * only its slice of the input and writes its own part of the output; the trace
 * records what each one decided. The result is ADVICE for today: it never
 * changes the accepted program (plan changes still need preview + acceptance,
 * load increases still go through progression.ts and the weekly review).
 * Pure and deterministic: same input, same output.
 *
 * Not on the device by design: Tanıma is the confirmed profile form, Koç
 * Monitörü is the existing weekly review + progression proposals, and the
 * Değerlendirici (system-wide learning) needs consented aggregate data that an
 * offline single-user app does not collect.
 */
import type { CoreSuggestion } from '@/domain/training/readiness';

import { evaluateHealth, type DeclaredUse, type HealthEvaluation, type HealthMarker } from './health';
import { mesocycleWeek, type MesocycleWeek } from './mesocycle';
import { containsDoseOrProtocol } from './risk-cards';
import { coachSafety, type CoachSafety } from './safety';
import { supplementAdvice, type SupplementAdvice, type SupplementId } from './supplements';

export const COACH_PIPELINE = [
  'guvenlik-kapisi',
  'tibbi-yonlendirme',
  'vucut-analizi',
  'antrenman-mimari',
  'beslenme',
  'stak',
  'entegrator',
  'dogrulayici',
  'gorev-ustasi',
] as const;
export type CoachAgent = (typeof COACH_PIPELINE)[number];

export interface CoachNutritionTargets {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** Protein eaten so far today (from the meal log), when logged. */
  proteinTodayG?: number | null;
}

export interface CoachInput {
  today: string;
  /** Rule outcome of today's check-in; null = no check-in yet. */
  checkin: CoreSuggestion | null;
  health: { markers: readonly HealthMarker[]; declaredUse: DeclaredUse; nextLabDue: string | null };
  /** Local date the PPL plan was accepted (mesocycle start); null = no coach plan. */
  pplStartedOn: string | null;
  /** Today's planned session, if any. */
  plannedToday: { title: string; exerciseCount: number } | null;
  weightKg: number | null;
  tier: { tier: number; next: { tier: number; name: string } | null };
  supplements: readonly SupplementId[];
  nutrition: CoachNutritionTargets | null;
}

export type TrainingRecommendation = 'train' | 'train-reduced' | 'recovery' | 'rest-day';

export interface CoachOutput {
  trace: { agent: CoachAgent; summary: string }[];
  safety: CoachSafety;
  health: HealthEvaluation;
  medical: { showRiskCards: boolean; showLabCalendar: boolean };
  body: { weightKg: number | null; tier: number };
  training: { recommendation: TrainingRecommendation; mesocycle: MesocycleWeek | null; guidance: string[] };
  nutrition: (CoachNutritionTargets & { proteinRemainingG: number | null }) | null;
  supplements: SupplementAdvice[];
  quests: { suggestedHabits: string[] };
  validator: { ok: boolean; issues: string[] };
}

export function runCoach(input: CoachInput): CoachOutput {
  const trace: CoachOutput['trace'] = [];
  const log = (agent: CoachAgent, summary: string) => trace.push({ agent, summary });

  // 1. Güvenlik Kapısı: the only agent that can stop the flow.
  const health = evaluateHealth({ ...input.health, today: input.today });
  const safety = coachSafety(input.checkin, health);
  log('guvenlik-kapisi', `${safety.level}/${safety.mode}`);

  // 2. Tıbbi Yönlendirme: information and doctor referral only, never a protocol.
  const declared = input.health.declaredUse === 'declared';
  const medical = { showRiskCards: declared, showLabCalendar: declared || input.health.markers.length > 0 };
  log('tibbi-yonlendirme', declared ? 'risk kartları + tahlil takvimi' : 'beyan yok');

  // 3. Vücut Analizi: what the user measured; no estimates from photos.
  const body = { weightKg: input.weightKg, tier: input.tier.tier };
  log('vucut-analizi', `K${body.tier}${body.weightKg === null ? ', kilo yok' : ''}`);

  // 4. Antrenman Mimarı: today's recommendation + mesocycle guidance.
  const mesocycle = input.pplStartedOn ? mesocycleWeek(input.pplStartedOn, input.today) : null;
  const guidance: string[] = [];
  let recommendation: TrainingRecommendation;
  if (safety.mode === 'pause-training') {
    recommendation = 'recovery';
    guidance.push('Yapılandırılmış antrenman bugün duruyor: hafif yürüyüş ve hareketlilik. Toparlanma ana görevi aynı ödülü verir.');
  } else if (!input.plannedToday) {
    recommendation = 'rest-day';
    guidance.push('Bugün planlı seans yok: dinlenme veya 30-40 dk hafif tempolu yürüyüş.');
  } else if (safety.mode === 'recovery-offered' || safety.mode === 'reduce') {
    recommendation = safety.mode === 'reduce' ? 'train-reduced' : 'recovery';
    guidance.push(
      safety.mode === 'reduce'
        ? `Sarı sinyal: her sette en az RIR ${safety.rirFloor}, maksimal ve nefes tutmalı ağır kaldırış yok, yük artışı donduruldu.`
        : 'Kontrolün toparlanma öneriyor: dinlenmeyi seç ya da çalışma setlerini yaklaşık %25 azalt.',
    );
  } else {
    recommendation = 'train';
    guidance.push(`${input.plannedToday.title}: ${input.plannedToday.exerciseCount} hareket, planına göre.`);
  }
  // A safety RIR floor replaces the week guidance so the screen never shows two different RIR targets.
  if (mesocycle && recommendation !== 'recovery' && recommendation !== 'rest-day' && safety.rirFloor === null) {
    guidance.push(`Mezo döngü haftası ${mesocycle.week}/5: ${mesocycle.rirGuide}.`);
  }
  if (safety.checkinMissing) guidance.push('Önce günlük kontrolü yap: kontrol olmadan yük artışı açılmaz.');
  log('antrenman-mimari', recommendation);

  // 5. Beslenme: user-set targets only (computed from their weight + goal).
  const nutrition = input.nutrition
    ? {
        ...input.nutrition,
        proteinRemainingG:
          input.nutrition.proteinTodayG === undefined || input.nutrition.proteinTodayG === null
            ? null
            : Math.max(0, input.nutrition.proteinG - input.nutrition.proteinTodayG),
      }
    : null;
  log('beslenme', nutrition ? `${nutrition.kcal} kcal` : 'hedef yok');

  // 6. Stak: chosen legal supplements, bounded by the evidence table.
  const supplements = input.supplements.map((id) => supplementAdvice(id, { weightKg: input.weightKg, health: health.level }));
  log('stak', supplements.map((s) => `${s.id}${s.allowed ? '' : ' (yok)'}`).join(', ') || 'boş');

  // 7. Entegratör: rule-based conflict resolution (safety > health > goal > preference).
  if (mesocycle?.deload && recommendation === 'train') {
    guidance.push('Deload haftası: kalori hedefini düşürme, uykuya öncelik ver.');
  }
  if (mesocycle && !mesocycle.deload && mesocycle.week >= 3 && input.nutrition && input.weightKg && input.nutrition.kcal < input.weightKg * 30) {
    guidance.push('Kalori açığı + zirve haftası: setleri hedef RIR’ın altına indirme.');
  }
  log('entegrator', `${guidance.length} öneri`);

  // 8. Doğrulayıcı: schema + deterministic bounds + dose/protocol filter.
  const issues: string[] = [];
  for (const g of guidance) if (containsDoseOrProtocol(g)) issues.push(`doz/protokol kalıbı: ${g}`);
  for (const s of supplements) if (s.id === 'caffeine' && /\d+-(\d+) mg/.test(s.dose) && Number(/\d+-(\d+) mg/.exec(s.dose)![1]) > 400) {
    issues.push('kafein üst sınırı');
  }
  const safeGuidance = guidance.filter((g) => !containsDoseOrProtocol(g));
  log('dogrulayici', issues.length === 0 ? 'geçti' : `${issues.length} sorun`);

  // 9. Görev Ustası: habit suggestions for the two optional slots (XP unchanged: 15 each).
  const suggestedHabits: string[] = [];
  if (nutrition) suggestedHabits.push('protein');
  if (supplements.some((s) => s.id === 'creatine' && s.allowed)) suggestedHabits.push('creatine');
  if (safety.readinessReasons.includes('short-sleep')) suggestedHabits.push('sleep7');
  log('gorev-ustasi', suggestedHabits.join(', ') || 'mevcut alışkanlıklar');

  return {
    trace,
    safety,
    health,
    medical,
    body,
    training: { recommendation, mesocycle, guidance: safeGuidance },
    nutrition,
    supplements,
    quests: { suggestedHabits },
    validator: { ok: issues.length === 0, issues },
  };
}
