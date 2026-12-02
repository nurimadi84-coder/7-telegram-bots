/** Server-side price catalog — keep in sync with web/src/data/catalog.ts */

export interface PackageItem {
  id: string;
  title: string;
  shortTitle: string;
  price: number;
}

export interface OptionItem {
  id: string;
  title: string;
  shortTitle: string;
  price: number;
}

export interface ToneItem {
  id: string;
  label: string;
}

export const PACKAGES: PackageItem[] = [
  {
    id: "mvp_single",
    title: "1 идея → 3 площадки (MVP)",
    shortTitle: "1 идея → 3 площадки",
    price: 990,
  },
  {
    id: "pack_week",
    title: "Неделя контента (5 роликов)",
    shortTitle: "Неделя контента",
    price: 3900,
  },
  {
    id: "pack_launch",
    title: "Запуск прогрева (10 роликов)",
    shortTitle: "Запуск прогрева",
    price: 6900,
  },
];

export const OPTIONS: OptionItem[] = [
  {
    id: "opt_ab_hooks",
    title: "+5 альтернативных хуков (A/B-тест первых 3 сек)",
    shortTitle: "+5 альтернативных хуков",
    price: 300,
  },
  {
    id: "opt_broll",
    title: "Раскадровка визуала и промпты для B-roll",
    shortTitle: "Раскадровка визуала и промпты для B-roll",
    price: 450,
  },
  {
    id: "opt_subtitles",
    title: "Таймкоды и акценты для динамичных субтитров",
    shortTitle: "Таймкоды и акценты для динамичных субтитров",
    price: 250,
  },
  {
    id: "opt_whisper",
    title: "Расшифровка голосовой заметки (Whisper) + адаптация под Shorts",
    shortTitle: "Расшифровка голосовой заметки (Whisper)",
    price: 350,
  },
];

export const TONES: ToneItem[] = [
  { id: "provocation", label: "Провокация / Триггер" },
  { id: "expert", label: "Экспертная польза" },
  { id: "story", label: "Личный сторителлинг" },
];

export type ResolvedOrder = {
  orderId: string;
  packageTitle: string;
  packagePrice: number;
  options: { title: string; price: number }[];
  tone: string;
  topic: string;
  totalPrice: number;
};

export function resolveOrderFromCatalog(input: {
  orderId: string;
  packageId: string;
  optionIds: string[];
  toneId: string;
  topic: string;
}): ResolvedOrder | null {
  const pkg = PACKAGES.find((p) => p.id === input.packageId);
  const tone = TONES.find((t) => t.id === input.toneId);
  if (!pkg || !tone) {
    return null;
  }

  const uniqueOptionIds = [...new Set(input.optionIds)];
  const options: { title: string; price: number }[] = [];
  for (const id of uniqueOptionIds) {
    const opt = OPTIONS.find((o) => o.id === id);
    if (!opt) {
      return null;
    }
    options.push({ title: opt.shortTitle, price: opt.price });
  }

  const totalPrice =
    pkg.price + options.reduce((sum, o) => sum + o.price, 0);

  return {
    orderId: input.orderId,
    packageTitle: pkg.title,
    packagePrice: pkg.price,
    options,
    tone: tone.label,
    topic: input.topic,
    totalPrice,
  };
}
