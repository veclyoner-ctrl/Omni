import { describe, expect, it } from 'vitest';
import { extractPosterTextPlan } from './posterTextOverlay.ts';

describe('extractPosterTextPlan', () => {
  it('keeps every exact letter of long FAIR 2027 poster text', () => {
    const plan = extractPosterTextPlan(
      'Create a poster. Title: "FAIR 2027"; Details: "Annual Science, Arts and Innovation Fair"; Date: "Saturday, 14 March 2027, 9:00 AM to 5:00 PM"; Venue: "City School Main Campus, Lahore"',
    );
    expect(plan?.lines).toEqual([
      'FAIR 2027',
      'Annual Science, Arts and Innovation Fair',
      'Saturday, 14 March 2027, 9:00 AM to 5:00 PM',
      'City School Main Campus, Lahore',
    ]);
    expect(plan?.backgroundPrompt).toContain('POSTER_BACKGROUND_ONLY_NO_TEXT');
    expect(plan?.backgroundPrompt).not.toContain('FAIR 2027');
  });

  it('does not take over short text or non-poster images', () => {
    expect(extractPosterTextPlan('poster with "SALE"')).toBeNull();
    expect(extractPosterTextPlan('a photo of a fairground at sunset')).toBeNull();
  });
});
