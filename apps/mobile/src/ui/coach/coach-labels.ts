/** Turkish labels for the Koç screen. */
import type { DeclaredUse, HealthFlagCode, HealthLevel, HealthMarkerType, HealthNote } from '@/domain/coach/health';
import type { CoachAgent, TrainingRecommendation } from '@/domain/coach/orchestrator';
import type { TierMissing } from '@/domain/coach/tier';

export const LEVEL_LABELS: Record<HealthLevel, string> = { green: 'Yeşil', yellow: 'Sarı', red: 'Kırmızı' };

export const RECOMMENDATION_LABELS: Record<TrainingRecommendation, string> = {
  train: 'Planına göre antrenman',
  'train-reduced': 'Antrenman, kısıtlı yoğunlukla',
  recovery: 'Toparlanma günü',
  'rest-day': 'Planlı dinlenme günü',
};

export const AGENT_LABELS: Record<CoachAgent, string> = {
  'guvenlik-kapisi': 'Güvenlik Kapısı',
  'tibbi-yonlendirme': 'Tıbbi Yönlendirme',
  'vucut-analizi': 'Vücut Analizi',
  'antrenman-mimari': 'Antrenman Mimarı',
  beslenme: 'Beslenme',
  stak: 'Stak',
  entegrator: 'Entegratör',
  dogrulayici: 'Doğrulayıcı',
  'gorev-ustasi': 'Görev Ustası',
};

export const MARKER_LABELS: Record<HealthMarkerType, string> = {
  hematocrit: 'Hematokrit',
  'blood-pressure': 'Tansiyon (ev ölçümü)',
  alt: 'ALT',
  ast: 'AST',
  egfr: 'eGFR',
  hba1c: 'HbA1c',
  ldl: 'LDL',
  hdl: 'HDL',
};

export const FLAG_LABELS: Record<HealthFlagCode, string> = {
  hematocrit: 'Hematokrit yüksek',
  'blood-pressure': 'Tansiyon ortalaması yüksek (son 3 ölçüm)',
  alt: 'ALT referansın üstünde',
  ast: 'AST referansın üstünde',
  egfr: 'eGFR 60’ın altında',
  'egfr-drop': 'eGFR ilk değerine göre belirgin düştü',
  hba1c: 'HbA1c yüksek',
  ldl: 'LDL referansın üstünde',
  hdl: 'HDL referansın altında',
  'no-baseline': 'Kullanım beyanı var ama taban tahlil girilmedi',
  'lab-overdue': 'Kontrol tarihi 14 günden fazla geçti',
};

export const NOTE_LABELS: Record<HealthNote, string> = {
  'reference-missing': 'Bazı değerlerde laboratuvarın referans aralığı girilmedi; o değerler değerlendirilemedi.',
  'creatine-creatinine': 'Kreatin kullanıyorsan kreatinin hafif yükselip eGFR’yi düşük gösterebilir; hekimine söyle.',
};

export const DECLARED_USE_LABELS: Record<DeclaredUse, string> = {
  none: 'Kullanmıyorum',
  declared: 'Hormon/PED kullanıyorum',
  'prefer-not-to-say': 'Belirtmek istemiyorum',
};

export const TIER_MISSING_LABELS: Record<TierMissing, string> = {
  'adherence-weeks': 'Son 4 haftanın haftalık değerlendirmesi tamamlanmalı',
  'adherence-ratio': 'Son 4 haftada planlı seansların en az %75’i yapılmalı',
  safety: 'Son 14 günde ağrı veya hastalık bildirimi olmamalı',
  health: 'Sağlık göstergeleri yeşil olmalı',
  'body-weight': 'Oranlı hedefler için vücut ağırlığı ölçümü gerekli (Gelişim)',
  performance: 'Aşağıdaki hedeflerden biri son 28 günde kayıtlı bir çalışma setiyle yapılmalı',
};

export const LEVEL_COLORS = { green: '#38D39F', yellow: '#FFC24B', red: '#FF6B7A' } as const;
