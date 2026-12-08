/*
 * Baza wiedzy o ochronie przed hałasem — źródło dla RAG (Retrieval-Augmented Generation).
 *
 * Każdy wpis to krótka, sprawdzona porada w trzech językach z tagami, po których system wybiera wpisy pasujące do
 * zgłoszenia (typ hałasu, noc / dzień, w budynku / na zewnątrz, zaplanowane wydarzenie), i ze źródłem, na które
 * powołuje się plan pokazany użytkownikowi. LLM NIE wymyśla porad — dostaje tylko wybrane wpisy i układa z nich plan.
 *
 * Plik jest wersjonowany w git; przy starcie backend kopiuje go do tabeli kb_entries (ProtectionService), gdzie działa
 * wyszukiwanie pełnotekstowe PostgreSQL i ranking z ocen użytkowników (👍/👎).
 */
import type { NoiseType, Setting } from '../chatbot/analysis';

/** Kiedy stosować poradę: teraz / tej nocy / gdy hałas się powtarza. */
export type Horizon = 'now' | 'tonight' | 'recurring';
/** Środek, który kalkulator na froncie umie przeliczyć na decybele. */
export type Measure = 'window' | 'room' | 'earplugs' | 'whiteNoise';

export interface KbEntry {
  id: string;
  horizon: Horizon;
  /** Typy hałasu, których dotyczy wpis; pusta lista = każdy hałas. */
  noiseTypes: NoiseType[];
  /** true = tylko w nocy (22–6), false = tylko w dzień, null = zawsze. */
  night: boolean | null;
  /** Hałas z zewnątrz / z budynku; null = obojętne. */
  setting: Setting | null;
  /** true = tylko dla zaplanowanego wydarzenia, false = tylko gdy to NIE wydarzenie, null = obojętne. */
  forEvent: boolean | null;
  measure: Measure | null;
  source: string;
  title: { pl: string; en: string; uk: string };
  text: { pl: string; en: string; uk: string };
}

const WHO_1999 = 'WHO, Guidelines for Community Noise (1999)';
const WHO_2009 = 'WHO, Night Noise Guidelines for Europe (2009)';
const KW_51 = 'Kodeks wykroczeń, art. 51 § 1 (zakłócanie spoczynku nocnego)';
const SM_WRO = 'Straż Miejska Wrocławia, tel. 986';
const ACOUSTICS = 'Akustyka budowlana: izolacyjność okien i przegród';
const EN_352 = 'Norma EN 352-2 (wkładki przeciwhałasowe, parametr SNR)';
const SLEEP = 'Zalecenia higieny snu';
const HOUSE_RULES = 'Regulamin porządku domowego wspólnoty / spółdzielni';
const NEIGHBOURS = 'Dobre praktyki rozwiązywania sporów sąsiedzkich';
const ECHOMESH = 'EchoMesh: mapa hałasu i ciche trasy';

export const KNOWLEDGE_BASE: KbEntry[] = [
  // ---------- teraz ----------
  {
    id: 'close-window', horizon: 'now', noiseTypes: [], night: null, setting: 'outdoor', forEvent: null, measure: 'window', source: ACOUSTICS,
    title: { pl: 'Zamknij okna od strony hałasu', en: 'Close the windows facing the noise', uk: 'Зачиніть вікна з боку шуму' },
    text: {
      pl: 'Zamknięte okno tłumi hałas z zewnątrz o ok. 25 dB, a uchylone tylko o ok. 10 dB. Zamknij przede wszystkim okna od strony źródła.',
      en: 'A closed window reduces outside noise by about 25 dB, an open one by only about 10 dB. Close the windows facing the source first.',
      uk: 'Зачинене вікно послаблює зовнішній шум приблизно на 25 dB, а прочинене — лише приблизно на 10 dB. Насамперед зачиніть вікна з боку джерела.',
    },
  },
  {
    id: 'earplugs', horizon: 'now', noiseTypes: [], night: null, setting: null, forEvent: null, measure: 'earplugs', source: EN_352,
    title: { pl: 'Załóż zatyczki do uszu', en: 'Put in earplugs', uk: 'Вставте беруші' },
    text: {
      pl: 'Piankowe zatyczki obniżają hałas realnie o ok. 20 dB (producenci podają SNR ok. 30 dB). Zwiń je ciasno, włóż głęboko i przytrzymaj, aż się rozprężą.',
      en: 'Foam earplugs reduce noise by about 20 dB in practice (manufacturers state an SNR of about 30 dB). Roll them tightly, insert deeply and hold until they expand.',
      uk: 'Пінні беруші на практиці знижують шум приблизно на 20 dB (виробники вказують SNR близько 30 dB). Щільно скрутіть їх, вставте глибоко й притримайте, доки вони розправляться.',
    },
  },
  {
    id: 'white-noise', horizon: 'now', noiseTypes: ['music', 'voices', 'traffic', 'animals', 'construction', 'other'], night: null, setting: null, forEvent: null, measure: 'whiteNoise', source: SLEEP,
    title: { pl: 'Włącz jednostajny szum', en: 'Turn on steady background noise', uk: 'Увімкніть рівномірний шум' },
    text: {
      pl: 'Jednostajny szum (wentylator, aplikacja z szumem różowym) maskuje nagłe dźwięki, które najbardziej wybudzają. Ustaw go cicho — mniej więcej na poziomie spokojnej rozmowy szeptem.',
      en: 'Steady background noise (a fan, a pink-noise app) masks sudden sounds, which wake you up the most. Keep it quiet — roughly at the level of a whisper.',
      uk: 'Рівномірний шум (вентилятор, застосунок з рожевим шумом) маскує раптові звуки, які найбільше будять. Тримайте його тихим — приблизно на рівні шепоту.',
    },
  },
  {
    id: 'quiet-room', horizon: 'now', noiseTypes: [], night: null, setting: 'outdoor', forEvent: null, measure: 'room', source: ACOUSTICS,
    title: { pl: 'Przenieś się do pokoju od podwórza', en: 'Move to a room facing the courtyard', uk: 'Перейдіть у кімнату з боку двору' },
    text: {
      pl: 'Pomieszczenie po drugiej stronie budynku jest osłonięte przez sam budynek — hałas z ulicy jest tam zwykle o 5–10 dB niższy.',
      en: 'A room on the other side of the building is shielded by the building itself — street noise there is usually 5–10 dB lower.',
      uk: 'Кімнату з іншого боку будинку захищає сам будинок — вуличний шум там зазвичай на 5–10 dB нижчий.',
    },
  },
  {
    id: 'night-986', horizon: 'now', noiseTypes: ['music', 'voices', 'fireworks', 'other'], night: true, setting: null, forEvent: false, measure: null, source: KW_51,
    title: { pl: 'Cisza nocna jest chroniona prawem', en: 'Night-time quiet is protected by law', uk: 'Нічна тиша захищена законом' },
    text: {
      pl: 'Głośna muzyka czy krzyki w nocy mogą być wykroczeniem zakłócania spoczynku nocnego (art. 51 § 1 Kodeksu wykroczeń). Możesz zgłosić to Straży Miejskiej we Wrocławiu: tel. 986.',
      en: 'Loud music or shouting at night may be the offence of disturbing night-time rest (Art. 51 § 1 of the Polish Code of Petty Offences). You can report it to the Wrocław Municipal Police: tel. 986.',
      uk: 'Гучна музика чи крики вночі можуть бути правопорушенням — порушенням нічного спокою (ст. 51 § 1 Кодексу про правопорушення Польщі). Можете повідомити міську варту Вроцлава: тел. 986.',
    },
  },
  {
    id: 'danger-112', horizon: 'now', noiseTypes: ['voices'], night: null, setting: null, forEvent: null, measure: null, source: 'Numer alarmowy 112',
    title: { pl: 'Gdy ktoś może być w niebezpieczeństwie', en: 'If someone may be in danger', uk: 'Якщо комусь може загрожувати небезпека' },
    text: {
      pl: 'Jeśli słyszysz awanturę i ktoś może być zagrożony, nie czekaj — zadzwoń pod numer alarmowy 112.',
      en: 'If you hear a fight and someone may be at risk, do not wait — call the emergency number 112.',
      uk: 'Якщо чуєте сварку і комусь може загрожувати небезпека, не чекайте — телефонуйте на номер екстреної допомоги 112.',
    },
  },
  {
    id: 'alarm-986', horizon: 'now', noiseTypes: ['alarm'], night: null, setting: null, forEvent: null, measure: null, source: SM_WRO,
    title: { pl: 'Długo wyjący alarm', en: 'An alarm that keeps going', uk: 'Сигналізація, що довго не вимикається' },
    text: {
      pl: 'Alarm samochodowy lub w budynku, który wyje długo i nikt nie reaguje, zgłoś Straży Miejskiej (tel. 986) — strażnicy mogą ustalić właściciela.',
      en: 'Report a car or building alarm that keeps going with no one reacting to the Municipal Police (tel. 986) — they can trace the owner.',
      uk: 'Про автомобільну чи будинкову сигналізацію, яка довго лунає і ніхто не реагує, повідомте міську варту (тел. 986) — вона може знайти власника.',
    },
  },
  {
    id: 'event-ends', horizon: 'now', noiseTypes: [], night: null, setting: null, forEvent: true, measure: null, source: ECHOMESH,
    title: { pl: 'Ten hałas ma swój koniec', en: 'This noise has an end time', uk: 'Цей шум має час завершення' },
    text: {
      pl: 'To zaplanowane wydarzenie — hałas skończy się o znanej godzinie. Zaplanuj sen na później albo przeczekaj w cichszym miejscu; cichą trasę wyznaczysz w zakładce Trasa.',
      en: 'This is a planned event — the noise will stop at a known time. Plan your sleep for later or wait somewhere quieter; you can find a quiet route in the Route tab.',
      uk: 'Це запланована подія — шум припиниться у відомий час. Сплануйте сон на пізніше або перечекайте в тихішому місці; тихий маршрут знайдете на вкладці «Маршрут».',
    },
  },
  {
    id: 'construction-day', horizon: 'now', noiseTypes: ['construction'], night: false, setting: null, forEvent: null, measure: null, source: ECHOMESH,
    title: { pl: 'Prace w dzień: zmień otoczenie', en: 'Daytime works: change your surroundings', uk: 'Роботи вдень: змініть оточення' },
    text: {
      pl: 'Prace budowlane w dzień są zwykle dozwolone. Jeśli przeszkadzają, przenieś pracę lub odpoczynek w cichsze miejsce — na mapie hałasu zielone obszary są najcichsze.',
      en: 'Construction work is usually allowed during the day. If it bothers you, move your work or rest somewhere quieter — green areas on the noise map are the quietest.',
      uk: 'Будівельні роботи вдень зазвичай дозволені. Якщо вони заважають, перенесіть роботу чи відпочинок у тихіше місце — зелені ділянки на мапі шуму найтихіші.',
    },
  },
  {
    id: 'traffic-route', horizon: 'now', noiseTypes: ['traffic'], night: null, setting: 'outdoor', forEvent: null, measure: null, source: ECHOMESH,
    title: { pl: 'Wybierz cichą trasę', en: 'Choose a quiet route', uk: 'Оберіть тихий маршрут' },
    text: {
      pl: 'Idąc lub jadąc rowerem, wyznacz cichą trasę w zakładce Trasa — boczne ulice bywają o kilka do kilkunastu dB cichsze od głównych.',
      en: 'When walking or cycling, plan a quiet route in the Route tab — side streets can be several to over ten dB quieter than main roads.',
      uk: 'Ідучи пішки чи їдучи велосипедом, прокладіть тихий маршрут на вкладці «Маршрут» — бічні вулиці бувають на кілька чи понад десять dB тихіші за головні.',
    },
  },
  {
    id: 'fireworks', horizon: 'now', noiseTypes: ['fireworks'], night: null, setting: null, forEvent: null, measure: 'earplugs', source: EN_352,
    title: { pl: 'Huki i petardy', en: 'Bangs and firecrackers', uk: 'Вибухи й петарди' },
    text: {
      pl: 'Huki są krótkie, ale bardzo głośne i nagłe. Najlepiej chronią zatyczki razem ze słuchawkami nausznymi; zasunięte rolety ograniczają też błyski.',
      en: 'Bangs are short but very loud and sudden. Earplugs combined with over-ear headphones protect best; closed blinds also reduce the flashes.',
      uk: 'Вибухи короткі, але дуже гучні й раптові. Найкраще захищають беруші разом з накладними навушниками; закриті ролети зменшують і спалахи.',
    },
  },
  {
    id: 'sensory', horizon: 'now', noiseTypes: [], night: null, setting: null, forEvent: null, measure: null, source: 'Wskazówki dla osób z nadwrażliwością słuchową',
    title: { pl: 'Gdy hałas przebodźcowuje', en: 'When noise is overwhelming', uk: 'Коли шум перевантажує' },
    text: {
      pl: 'Ogranicz też inne bodźce: przygaś światło, zamknij oczy, oddychaj wolno — wydech dłuższy niż wdech. Słuchawki wyciszające szybko obniżają poziom dźwięku.',
      en: 'Reduce other stimuli too: dim the lights, close your eyes, breathe slowly — breathing out longer than in. Noise-cancelling headphones lower the sound level quickly.',
      uk: 'Зменште й інші подразники: приглушіть світло, заплющте очі, дихайте повільно — видих довший за вдих. Навушники з шумозаглушенням швидко знижують рівень звуку.',
    },
  },

  // ---------- tej nocy ----------
  {
    id: 'who-bedroom', horizon: 'tonight', noiseTypes: [], night: null, setting: null, forEvent: null, measure: null, source: WHO_1999,
    title: { pl: 'Ile hałasu w sypialni pozwala spać', en: 'How much noise in the bedroom still allows sleep', uk: 'Скільки шуму в спальні не заважає спати' },
    text: {
      pl: 'Dla niezakłóconego snu WHO zaleca w sypialni średnio nie więcej niż 30 dB, a pojedyncze dźwięki do 45 dB. Kalkulator powyżej pokazuje, które środki pozwolą zejść do tego poziomu.',
      en: 'For undisturbed sleep the WHO recommends no more than 30 dB on average in the bedroom and single sounds up to 45 dB. The calculator above shows which measures get you there.',
      uk: 'Для спокійного сну ВООЗ рекомендує в спальні в середньому не більше 30 dB, а окремі звуки — до 45 dB. Калькулятор вище показує, які заходи дозволять досягти цього рівня.',
    },
  },
  {
    id: 'woken-up', horizon: 'tonight', noiseTypes: [], night: null, setting: null, forEvent: null, measure: null, source: SLEEP,
    title: { pl: 'Jeśli hałas Cię wybudził', en: 'If the noise woke you up', uk: 'Якщо шум вас розбудив' },
    text: {
      pl: 'Nie sięgaj po telefon. Jeśli nie zasypiasz po ok. 20 minutach, wstań na chwilę do cichszego pokoju i wróć do łóżka, gdy poczujesz senność.',
      en: 'Do not reach for your phone. If you cannot fall asleep after about 20 minutes, get up for a while in a quieter room and go back to bed when you feel sleepy.',
      uk: 'Не беріть до рук телефон. Якщо не можете заснути приблизно 20 хвилин, ненадовго вийдіть у тихішу кімнату й поверніться в ліжко, коли відчуєте сонливість.',
    },
  },
  {
    id: 'combine-measures', horizon: 'tonight', noiseTypes: [], night: null, setting: null, forEvent: null, measure: 'earplugs', source: ACOUSTICS,
    title: { pl: 'Łącz środki ochrony', en: 'Combine protective measures', uk: 'Поєднуйте засоби захисту' },
    text: {
      pl: 'Pojedynczy środek rzadko wystarcza przy głośnym hałasie. Zamknięte okno, pokój od podwórza i zatyczki razem dają zwykle 40–50 dB mniej niż przy otwartym oknie.',
      en: 'A single measure is rarely enough for loud noise. A closed window, a room facing the courtyard and earplugs together usually give 40–50 dB less than an open window.',
      uk: 'Одного засобу рідко вистачає при гучному шумі. Зачинене вікно, кімната з боку двору та беруші разом зазвичай дають на 40–50 dB менше, ніж відчинене вікно.',
    },
  },
  {
    id: 'event-sleep-plan', horizon: 'tonight', noiseTypes: [], night: null, setting: null, forEvent: true, measure: null, source: ECHOMESH,
    title: { pl: 'Sen po zakończeniu wydarzenia', en: 'Sleep after the event ends', uk: 'Сон після завершення події' },
    text: {
      pl: 'Do końca wydarzenia odpocznij z zatyczkami lub szumem w tle, a na sen nastaw się po jego zakończeniu — wtedy w okolicy zwykle szybko robi się ciszej.',
      en: 'Until the event ends, rest with earplugs or background noise, and plan to sleep after it finishes — the area usually gets quiet quickly afterwards.',
      uk: 'До кінця події відпочивайте з берушами або фоновим шумом, а спати плануйте після її завершення — тоді навколо зазвичай швидко стає тихіше.',
    },
  },

  // ---------- gdy się powtarza ----------
  {
    id: 'talk-neighbour', horizon: 'recurring', noiseTypes: ['music', 'voices', 'animals', 'construction', 'other'], night: null, setting: 'indoor', forEvent: false, measure: null, source: NEIGHBOURS,
    title: { pl: 'Porozmawiaj z sąsiadem', en: 'Talk to your neighbour', uk: 'Поговоріть із сусідом' },
    text: {
      pl: 'Porozmawiaj w spokojnym momencie, nie w trakcie hałasu — sąsiad często nie wie, jak go słychać. Zaproponuj konkretne godziny ciszy.',
      en: 'Talk at a calm moment, not during the noise — neighbours often do not know how audible they are. Suggest specific quiet hours.',
      uk: 'Поговоріть у спокійну хвилину, а не під час шуму — сусід часто не знає, як його чути. Запропонуйте конкретні години тиші.',
    },
  },
  {
    id: 'house-rules', horizon: 'recurring', noiseTypes: ['music', 'voices', 'animals', 'construction', 'other'], night: null, setting: 'indoor', forEvent: false, measure: null, source: HOUSE_RULES,
    title: { pl: 'Regulamin budynku i zarządca', en: 'Building rules and the manager', uk: 'Правила будинку й управитель' },
    text: {
      pl: 'Regulamin wspólnoty lub spółdzielni zwykle określa ciszę nocną (najczęściej 22:00–6:00). Powtarzający się problem zgłoś zarządcy budynku na piśmie.',
      en: 'Housing association rules usually define quiet hours (most often 10 pm–6 am). Report a recurring problem to the building manager in writing.',
      uk: 'Правила житлового об\'єднання зазвичай визначають нічну тишу (найчастіше 22:00–6:00). Про повторювану проблему повідомте управителя будинку письмово.',
    },
  },
  {
    id: 'construction-board', horizon: 'recurring', noiseTypes: ['construction'], night: null, setting: null, forEvent: null, measure: null, source: 'Prawo budowlane: tablica informacyjna budowy',
    title: { pl: 'Kto odpowiada za budowę', en: 'Who is responsible for the construction site', uk: 'Хто відповідає за будову' },
    text: {
      pl: 'Na tablicy informacyjnej budowy są dane kierownika budowy i numer telefonu. Hałas poza zwykłymi godzinami pracy zgłoś najpierw tam, a gdy nie pomaga — Straży Miejskiej (986).',
      en: 'The construction site information board lists the site manager and a phone number. Report noise outside normal working hours there first, and if that does not help — to the Municipal Police (986).',
      uk: 'На інформаційній табличці будови є дані керівника будівництва й номер телефону. Про шум поза звичайними робочими годинами спершу повідомте туди, а якщо не допоможе — міську варту (986).',
    },
  },
  {
    id: 'traffic-windows', horizon: 'recurring', noiseTypes: ['traffic'], night: null, setting: 'outdoor', forEvent: null, measure: 'window', source: ACOUSTICS,
    title: { pl: 'Stały hałas uliczny', en: 'Constant street noise', uk: 'Постійний вуличний шум' },
    text: {
      pl: 'Przy stałym hałasie z ulicy największą różnicę dają okna o wyższej izolacyjności akustycznej (parametr Rw w dB) i sypialnia od strony podwórza.',
      en: 'With constant street noise, windows with better sound insulation (the Rw value in dB) and a bedroom facing the courtyard make the biggest difference.',
      uk: 'При постійному вуличному шумі найбільше допомагають вікна з кращою звукоізоляцією (параметр Rw у dB) і спальня з боку двору.',
    },
  },
  {
    id: 'animals', horizon: 'recurring', noiseTypes: ['animals'], night: null, setting: null, forEvent: null, measure: null, source: SM_WRO,
    title: { pl: 'Uporczywe szczekanie', en: 'Persistent barking', uk: 'Постійний гавкіт' },
    text: {
      pl: 'Najpierw porozmawiaj z właścicielem psa lub zarządcą budynku; gdy to nie pomaga, Straż Miejska (986) może interweniować przy zakłócaniu spokoju.',
      en: 'First talk to the dog owner or the building manager; if that does not help, the Municipal Police (986) can intervene in cases of disturbing the peace.',
      uk: 'Спершу поговоріть із власником собаки або управителем будинку; якщо не допоможе, міська варта (986) може втрутитися через порушення спокою.',
    },
  },
  {
    id: 'who-night', horizon: 'recurring', noiseTypes: [], night: null, setting: null, forEvent: false, measure: null, source: WHO_2009,
    title: { pl: 'Hałas nocny a zdrowie', en: 'Night noise and health', uk: 'Нічний шум і здоров\'я' },
    text: {
      pl: 'WHO wiąże długotrwały hałas nocny powyżej 40 dB na zewnątrz z gorszym snem i zdrowiem. Jeśli problem wraca, zgłaszaj go — zatwierdzone zgłoszenia widzą na mapie inni mieszkańcy i analitycy.',
      en: 'The WHO links long-term night noise above 40 dB outdoors to poorer sleep and health. If the problem returns, keep reporting it — approved reports are visible on the map to other residents and analysts.',
      uk: 'ВООЗ пов\'язує тривалий нічний шум понад 40 dB надворі з гіршим сном і здоров\'ям. Якщо проблема повертається, повідомляйте про неї — затверджені звернення бачать на мапі інші мешканці й аналітики.',
    },
  },
  {
    id: 'noise-diary', horizon: 'recurring', noiseTypes: [], night: null, setting: null, forEvent: false, measure: null, source: NEIGHBOURS,
    title: { pl: 'Prowadź dziennik hałasu', en: 'Keep a noise diary', uk: 'Ведіть щоденник шуму' },
    text: {
      pl: 'Zapisuj datę, godzinę, czas trwania i rodzaj hałasu. Takie notatki ułatwiają rozmowę z zarządcą, interwencję Straży Miejskiej i ocenę analityka EchoMesh.',
      en: 'Write down the date, time, duration and type of noise. Such notes make it easier to talk to the building manager, get the Municipal Police to act and help the EchoMesh analyst.',
      uk: 'Записуйте дату, час, тривалість і вид шуму. Такі нотатки полегшують розмову з управителем, втручання міської варти й оцінку аналітика EchoMesh.',
    },
  },
];
