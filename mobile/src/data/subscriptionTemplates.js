export const SUBSCRIPTION_TEMPLATES = [
  // Streaming
  {
    id: 'netflix-standard',
    name: 'Netflix Standard',
    category: 'streaming',
    price: 3990,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.netflix.com/account',
    domain: 'netflix.com',
    keywords: ['netflix', 'film', 'sorozat', 'streaming'],
    popular: true,
  },
  {
    id: 'netflix-premium',
    name: 'Netflix Prémium',
    category: 'streaming',
    price: 5490,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.netflix.com/account',
    domain: 'netflix.com',
    keywords: ['netflix', 'premium', '4k', 'csaladi', 'film', 'sorozat'],
    popular: false,
  },
  {
    id: 'spotify-individual',
    name: 'Spotify Egyéni',
    category: 'streaming',
    price: 2190,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.spotify.com/account/overview/',
    domain: 'spotify.com',
    keywords: ['spotify', 'zene', 'podcast', 'egyeni', 'individual'],
    popular: true,
  },
  {
    id: 'spotify-duo',
    name: 'Spotify Duo',
    category: 'streaming',
    price: 2990,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.spotify.com/account/overview/',
    domain: 'spotify.com',
    keywords: ['spotify', 'duo', 'zene', 'ketto', 'megosztott'],
    popular: false,
  },
  {
    id: 'spotify-family',
    name: 'Spotify Családi',
    category: 'streaming',
    price: 3590,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.spotify.com/account/overview/',
    domain: 'spotify.com',
    keywords: ['spotify', 'csaladi', 'family', 'zene', 'megosztott'],
    popular: true,
  },
  {
    id: 'youtube-premium-individual',
    name: 'YouTube Premium Egyéni',
    category: 'streaming',
    price: 2390,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.youtube.com/paid_memberships',
    domain: 'youtube.com',
    keywords: ['youtube', 'yt', 'video', 'zene', 'reklam mentes'],
    popular: true,
  },
  {
    id: 'youtube-premium-family',
    name: 'YouTube Premium Családi',
    category: 'streaming',
    price: 4790,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.youtube.com/paid_memberships',
    domain: 'youtube.com',
    keywords: ['youtube', 'yt', 'csaladi', 'family', 'megosztott'],
    popular: false,
  },
  {
    id: 'disney-plus',
    name: 'Disney+',
    category: 'streaming',
    price: 3490,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.disneyplus.com/account',
    domain: 'disneyplus.com',
    keywords: ['disney', 'disney+', 'marvel', 'star wars', 'film'],
    popular: true,
  },
  {
    id: 'max-hbo',
    name: 'Max (HBO)',
    category: 'streaming',
    price: 2790,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://auth.max.com/subscription',
    domain: 'max.com',
    keywords: ['max', 'hbo', 'hbo max', 'film', 'sorozat'],
    popular: true,
  },
  {
    id: 'skyshowtime',
    name: 'SkyShowtime',
    category: 'streaming',
    price: 2799,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.skyshowtime.com/account/plans-and-payments',
    domain: 'skyshowtime.com',
    keywords: ['skyshowtime', 'sky', 'film', 'sorozat'],
    popular: false,
  },
  {
    id: 'apple-tv-plus',
    name: 'Apple TV+',
    category: 'streaming',
    price: 2790,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://apps.apple.com/account/subscriptions',
    domain: 'tv.apple.com',
    keywords: ['apple tv', 'apple tv+', 'streaming', 'sorozat'],
    popular: false,
  },

  // AI & Munka
  {
    id: 'chatgpt-plus',
    name: 'ChatGPT Plus',
    category: 'ai-tool',
    price: 20,
    currency: 'USD',
    billing_cycle: 'monthly',
    cancel_url: 'https://chatgpt.com/#settings/Subscription',
    domain: 'openai.com',
    keywords: ['chatgpt', 'openai', 'gpt', 'ai', 'mesterseges intelligencia'],
    popular: true,
  },
  {
    id: 'claude-pro',
    name: 'Claude Pro',
    category: 'ai-tool',
    price: 20,
    currency: 'USD',
    billing_cycle: 'monthly',
    cancel_url: 'https://claude.ai/settings/billing',
    domain: 'claude.ai',
    keywords: ['claude', 'anthropic', 'ai', 'mesterseges intelligencia'],
    popular: true,
  },
  {
    id: 'microsoft-365',
    name: 'Microsoft 365',
    category: 'work',
    price: 3999,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://account.microsoft.com/services',
    domain: 'microsoft.com',
    keywords: ['microsoft', 'office', 'word', 'excel', 'onedrive', 'munka'],
    popular: false,
  },
  {
    id: 'github-copilot',
    name: 'GitHub Copilot',
    category: 'ai-tool',
    price: 10,
    currency: 'USD',
    billing_cycle: 'monthly',
    cancel_url: 'https://github.com/settings/billing/summary',
    domain: 'github.com',
    keywords: ['github', 'copilot', 'fejlesztes', 'kodolas', 'ai'],
    popular: false,
  },
  {
    id: 'adobe-creative-cloud',
    name: 'Adobe Creative Cloud',
    category: 'work',
    price: 65,
    currency: 'EUR',
    billing_cycle: 'monthly',
    cancel_url: 'https://account.adobe.com/plans',
    domain: 'adobe.com',
    keywords: ['adobe', 'photoshop', 'premiere', 'illustrator', 'lightroom', 'design'],
    popular: false,
  },

  // Tárhely
  {
    id: 'icloud-200gb',
    name: 'iCloud+ 200 GB',
    category: 'hosting',
    price: 1290,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://apps.apple.com/account/subscriptions',
    domain: 'icloud.com',
    keywords: ['icloud', 'apple', 'tarhely', 'felho', 'backup'],
    popular: true,
  },
  {
    id: 'google-one-200gb',
    name: 'Google One 200 GB',
    category: 'hosting',
    price: 1090,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://one.google.com/settings',
    domain: 'one.google.com',
    keywords: ['google', 'google one', 'drive', 'tarhely', 'felho'],
    popular: false,
  },

  // Játék
  {
    id: 'xbox-game-pass',
    name: 'Xbox Game Pass',
    category: 'gaming',
    price: 4990,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://account.microsoft.com/services',
    domain: 'xbox.com',
    keywords: ['xbox', 'game pass', 'microsoft', 'jatek', 'gaming'],
    popular: false,
  },
  {
    id: 'playstation-plus',
    name: 'PlayStation Plus',
    category: 'gaming',
    price: 3490,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.playstation.com/acct/management',
    domain: 'playstation.com',
    keywords: ['playstation', 'ps plus', 'psn', 'sony', 'jatek', 'gaming'],
    popular: false,
  },

  // Hazai mindennapi
  {
    id: 'telekom-mobil',
    name: 'Telekom mobilcsomag',
    category: 'mobile',
    price: 9990,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.telekom.hu/lakossagi/ugyintezes',
    domain: 'telekom.hu',
    keywords: ['telekom', 'mobil', 'telefon', 'net', 'dijcsomag'],
    popular: false,
  },
  {
    id: 'yettel-mobil',
    name: 'Yettel mobilcsomag',
    category: 'mobile',
    price: 9490,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.yettel.hu/fiokom',
    domain: 'yettel.hu',
    keywords: ['yettel', 'telenor', 'mobil', 'telefon', 'dijcsomag'],
    popular: false,
  },
  {
    id: 'one-mobil',
    name: 'One mobilcsomag',
    category: 'mobile',
    price: 8990,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://www.one.hu/ugyintezes',
    domain: 'one.hu',
    keywords: ['one', 'vodafone', 'digi', 'mobil', 'telefon', 'dijcsomag'],
    popular: false,
  },
  {
    id: 'kondiberlet',
    name: 'Kondibérlet',
    category: 'other',
    price: 18900,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: null,
    domain: 'life1.hu',
    keywords: ['kondi', 'edzoterem', 'gym', 'fitness', 'sport', 'berlet'],
    popular: false,
  },
  {
    id: 'orszagberlet-bkk',
    name: 'Országbérlet / BKK bérlet',
    category: 'other',
    price: 18900,
    currency: 'HUF',
    billing_cycle: 'monthly',
    cancel_url: 'https://bkk.hu/jegyek-es-berletek/budapestgo/',
    domain: 'bkk.hu',
    keywords: ['orszagberlet', 'varmegyeberlet', 'bkk', 'budapestgo', 'mav', 'kozlekedes', 'berlet'],
    popular: true,
  },
];

const BRAND_CANCEL_URL_RULES = [
  { terms: ['netflix'], url: 'https://www.netflix.com/account' },
  { terms: ['spotify'], url: 'https://www.spotify.com/account/overview/' },
  { terms: ['youtube', 'yt premium', 'yt music'], url: 'https://www.youtube.com/paid_memberships' },
  { terms: ['disney'], url: 'https://www.disneyplus.com/account' },
  { terms: ['hbo', 'max'], url: 'https://auth.max.com/subscription', exactWord: true },
  { terms: ['skyshowtime'], url: 'https://www.skyshowtime.com/account/plans-and-payments' },
  { terms: ['apple tv', 'icloud', 'apple one', 'apple music'], url: 'https://apps.apple.com/account/subscriptions' },
  { terms: ['chatgpt', 'openai'], url: 'https://chatgpt.com/#settings/Subscription' },
  { terms: ['claude', 'anthropic'], url: 'https://claude.ai/settings/billing' },
  { terms: ['microsoft 365', 'office 365', 'xbox', 'game pass'], url: 'https://account.microsoft.com/services' },
  { terms: ['github', 'copilot'], url: 'https://github.com/settings/billing/summary' },
  { terms: ['adobe', 'photoshop', 'creative cloud'], url: 'https://account.adobe.com/plans' },
  { terms: ['google one', 'google drive'], url: 'https://one.google.com/settings' },
  { terms: ['playstation', 'ps plus', 'psn'], url: 'https://www.playstation.com/acct/management' },
  { terms: ['telekom'], url: 'https://www.telekom.hu/lakossagi/ugyintezes' },
  { terms: ['yettel', 'telenor'], url: 'https://www.yettel.hu/fiokom' },
  { terms: ['vodafone', 'one mobil'], url: 'https://www.one.hu/ugyintezes' },
  { terms: ['bkk', 'budapestgo', 'orszagberlet', 'varmegyeberlet'], url: 'https://bkk.hu/jegyek-es-berletek/budapestgo/' },
  { terms: ['prime video', 'amazon prime'], url: 'https://www.amazon.com/mc/pipelines/cancellation' },
  { terms: ['nordvpn'], url: 'https://my.nordaccount.com/dashboard/nordvpn/' },
  { terms: ['canva'], url: 'https://www.canva.com/settings/billing-and-teams' },
  { terms: ['notion'], url: 'https://www.notion.so/my-account' },
  { terms: ['figma'], url: 'https://www.figma.com/settings' },
];

export function normalizeTemplateText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function getTemplateLogoUrl(template) {
  if (!template?.domain) {
    return null;
  }

  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(template.domain)}&sz=128`;
}

export function findDefaultCancelUrl(name) {
  const normalized = normalizeTemplateText(name);

  if (!normalized) {
    return null;
  }

  const words = normalized.split(/[^a-z0-9]+/).filter(Boolean);

  for (const rule of BRAND_CANCEL_URL_RULES) {
    const matched = rule.terms.some((term) => {
      if (rule.exactWord && !term.includes(' ')) {
        return words.includes(term);
      }

      return normalized.includes(term);
    });

    if (matched) {
      return rule.url;
    }
  }

  const exactTemplate = SUBSCRIPTION_TEMPLATES.find((template) => {
    const templateName = normalizeTemplateText(template.name);
    return templateName.length >= 3 && normalized.includes(templateName);
  });

  return exactTemplate?.cancel_url || null;
}
