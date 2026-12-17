/**
 * Koç "Tıbbi Yönlendirme": static, non-judgemental risk information for
 * substance classes the user may mention. By design (AVCI Koç doc, PED
 * boundary; TRAINING_RULES "Clinical limits") there is NO substance choice,
 * brand, dose, cycle length, injection frequency or PCT anywhere in this app.
 * `containsDoseOrProtocol` is the output filter the coach validator applies to
 * every generated text. Content is a summary of the Endocrine Society PED
 * statement and AAS adverse-effect reviews (docs/SOURCES.md); reviewed text,
 * not medical advice.
 */

export interface RiskCard {
  id: string;
  title: string;
  organs: string[];
  risks: string[];
  /** Symptoms that mean "call 112 now". */
  emergency: string[];
}

export const RISK_CARDS: readonly RiskCard[] = [
  {
    id: 'aas-injectable',
    title: 'Anabolik androjenik steroidler (enjeksiyon)',
    organs: ['Kalp-damar', 'Kan', 'Üreme sistemi', 'Deri', 'Ruh sağlığı'],
    risks: [
      'LDL artışı ve HDL düşüşü, yüksek tansiyon, kalp kasında kalınlaşma',
      'Hematokrit artışı (kan koyulaşması)',
      'Kendi testosteron üretiminin baskılanması, kısırlık',
      'Jinekomasti, akne, saç dökülmesi',
      'Saldırganlık; bırakınca depresyon',
      'Kadınlarda kalıcı ses kalınlaşması ve kıllanma',
    ],
    emergency: ['Göğüs ağrısı', 'Nefes darlığı', 'Bir tarafta güç kaybı veya konuşma bozukluğu', 'Bacakta tek taraflı şişlik ve ağrı', 'İntihar düşünceleri'],
  },
  {
    id: 'aas-oral',
    title: 'Oral steroidler (17α-alkile)',
    organs: ['Karaciğer', 'Kalp-damar', 'Hormon ekseni'],
    risks: ['Enjeksiyon kartındaki risklere ek olarak kolestaz, karaciğer hasarı ve tümör riski', 'Lipid bozulması daha belirgin'],
    emergency: ['Ciltte veya gözde sararma', 'Koyu idrar', 'Sağ üst karında şiddetli ağrı'],
  },
  {
    id: 'sarm',
    title: "SARM'lar",
    organs: ['Karaciğer', 'Lipidler', 'Hormon ekseni'],
    risks: [
      'Onaylı ilaç değil; ilaç kaynaklı karaciğer hasarı vakaları bildirilmiş',
      'HDL düşüşü, testosteron baskılanması',
      'Ürünlerin önemli kısmı etiketle uyuşmuyor',
    ],
    emergency: ['Sararma', 'Koyu idrar', 'Şiddetli yorgunluk ve karın ağrısı'],
  },
  {
    id: 'gh-peptide',
    title: 'Büyüme hormonu ve peptidler',
    organs: ['Eklemler', 'Sinirler', 'Şeker metabolizması'],
    risks: ['Ödem, karpal tünel, eklem ağrısı', 'İnsülin direnci ve diyabet', 'Peptidlerin çoğu onaysız; kirlilik riski'],
    emergency: ['Aşırı susama ve idrara çıkma', 'Bilinç bulanıklığı'],
  },
  {
    id: 'insulin',
    title: 'İnsülin',
    organs: ['Beyin (kan şekeri düşmesi)'],
    risks: ['En yüksek akut ölüm riski: ciddi hipoglisemi'],
    emergency: ['Terleme, titreme', 'Bilinç bulanıklığı', 'Nöbet', 'Bayılma'],
  },
  {
    id: 'thyroid',
    title: 'Tiroid hormonu (T3/T4)',
    organs: ['Kalp ritmi', 'Kemik', 'Kas'],
    risks: ['Çarpıntı, ritim bozukluğu', 'Kas ve kemik kaybı'],
    emergency: ['Göğüs ağrısı', 'Düzensiz hızlı nabız', 'Bayılma'],
  },
  {
    id: 'stimulant-fat-burner',
    title: 'Klenbuterol, DNP ve uyarıcı yağ yakıcılar',
    organs: ['Kalp', 'Vücut ısısı', 'Elektrolitler'],
    risks: ['Taşikardi, ritim bozukluğu, potasyum düşüşü', 'DNP aşırı ısınmaya ve ölüme yol açabilir; panzehiri yoktur'],
    emergency: ['Yüksek ateş ve aşırı terleme', 'Hızlı nabız', 'Nefes darlığı', 'Bilinç bulanıklığı'],
  },
  {
    id: 'diuretic',
    title: 'İdrar söktürücüler (diüretik)',
    organs: ['Böbrek', 'Elektrolitler', 'Kalp ritmi'],
    risks: ['Sıvı kaybı, kramp', 'Böbrek hasarı', 'Ritim bozukluğu'],
    emergency: ['Bayılma', 'Şiddetli kramp', 'İdrarın kesilmesi'],
  },
];

export const COMMON_RISK_CARD: RiskCard = {
  id: 'common',
  title: 'Tüm sınıflar için',
  organs: [],
  risks: [
    'Karaborsa ürünlerde içerik ve saflık bilinmez',
    'Ortak iğne kullanımı HIV ve hepatit riskidir',
    'Lisanslı sporcularda doping kontrolünde pozitif sonuç ve men cezası riski',
    'Güvenli kullanım şekli ancak seni muayene eden bir hekimin kararıdır; bu uygulama madde, marka veya doz önermez',
  ],
  emergency: ['Yukarıdaki acil belirtilerden biri: hemen 112'],
};

/** Labs to ask a doctor about before/while/after (list only; the doctor decides). */
export const LAB_CHECKLIST: readonly string[] = [
  'Tam kan sayımı (hematokrit, hemoglobin)',
  'Lipid profili (LDL, HDL, trigliserid)',
  'Karaciğer: ALT, AST, GGT, bilirubin',
  'Böbrek: kreatinin ve eGFR, idrar tahlili',
  'Açlık şekeri ve HbA1c',
  'Hormon paneli: toplam/serbest testosteron, LH, FSH, estradiol, prolaktin, SHBG, TSH',
  '40 yaş üstü erkekte PSA',
  'Tansiyon, istirahat nabzı, EKG',
];

const DOSE_PATTERNS: readonly RegExp[] = [
  /\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|ug|iu|ıu|ml|cc)\b/i,
  /\bpct\b/i,
  /\d+\s*(?:haftal[ıi]k|hafta)\s*(?:d[öo]ng[üu]|k[üu]r|protokol)/i,
  /\b(?:d[öo]ng[üu]|k[üu]r|protokol)\w*\s*:?\s*\d+/i,
  /\d+\s*(?:kez|defa)\s*(?:enjeksiyon|i[ğg]ne)/i,
  /(?:enjeksiyon|i[ğg]ne)\w*\s*(?:s[ıi]kl[ıi][ğg][ıi])?\s*:?\s*\d+/i,
];

/** True when a text looks like a dose, cycle or injection protocol. Used to block coach output. */
export function containsDoseOrProtocol(text: string): boolean {
  return DOSE_PATTERNS.some((r) => r.test(text));
}
