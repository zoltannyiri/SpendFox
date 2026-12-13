import {
  SUBSCRIPTION_TEMPLATES,
  findDefaultCancelUrl,
  getTemplateLogoUrl,
} from '../src/data/subscriptionTemplates';
import { CATEGORY_META } from '../src/utils/subscriptionHelpers';

describe('subscriptionTemplates', () => {
  test('contains at least 18 well-formed Hungarian and international templates', () => {
    expect(SUBSCRIPTION_TEMPLATES.length).toBeGreaterThanOrEqual(18);

    const validCategories = Object.keys(CATEGORY_META);
    const validCycles = ['monthly', 'yearly', 'weekly'];
    const ids = new Set();

    for (const template of SUBSCRIPTION_TEMPLATES) {
      expect(template.id).toBeTruthy();
      expect(ids.has(template.id)).toBe(false);
      ids.add(template.id);

      expect(template.name).toBeTruthy();
      expect(validCategories).toContain(template.category);
      expect(typeof template.price).toBe('number');
      expect(template.price).toBeGreaterThan(0);
      expect(['HUF', 'EUR', 'USD']).toContain(template.currency);
      expect(validCycles).toContain(template.billing_cycle);
      if (template.cancel_url !== null) {
        expect(template.cancel_url).toMatch(/^https:\/\/.+/);
      }
      expect(template.domain).toBeTruthy();
      expect(getTemplateLogoUrl(template)).toContain(encodeURIComponent(template.domain));
    }

    const gymTemplate = SUBSCRIPTION_TEMPLATES.find((t) => t.id === 'kondiberlet');
    expect(gymTemplate).toBeDefined();
    expect(gymTemplate.cancel_url).toBeNull();
  });

  test('findDefaultCancelUrl resolves popular providers by name and rejects short or generic strings', () => {
    expect(findDefaultCancelUrl('Netflix Premium')).toBe('https://www.netflix.com/account');
    expect(findDefaultCancelUrl('Spotify Family')).toBe('https://www.spotify.com/account/overview/');
    expect(findDefaultCancelUrl('YouTube Premium Családi')).toBe(
      'https://www.youtube.com/paid_memberships'
    );
    expect(findDefaultCancelUrl('ChatGPT Plus')).toBe('https://chatgpt.com/#settings/Subscription');
    expect(findDefaultCancelUrl('a')).toBeNull();
    expect(findDefaultCancelUrl('t')).toBeNull();
    expect(findDefaultCancelUrl('Net')).toBeNull();
    expect(findDefaultCancelUrl('TV')).toBeNull();
    expect(findDefaultCancelUrl('Bérlet')).toBeNull();
    expect(findDefaultCancelUrl('Ismeretlen Helyi Szolgáltató 123')).toBeNull();
    expect(findDefaultCancelUrl('')).toBeNull();
  });
});
