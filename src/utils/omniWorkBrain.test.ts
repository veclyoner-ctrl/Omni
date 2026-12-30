import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { OMNI_WORK_FEATURES, buildOmniWorkPrompt, detectOmniWorkFeature } from './omniWorkBrain.ts';

describe('omniWorkBrain', () => {
  it('has exactly 8 international work features', () => {
    assert.equal(OMNI_WORK_FEATURES.length, 8);
    assert.deepEqual(
      OMNI_WORK_FEATURES.map((f) => f.id),
      ['documents', 'business-email', 'calendar-meeting', 'website', 'research', 'voice', 'team', 'analyze'],
    );
  });

  it('detects every kind of work', () => {
    assert.equal(detectOmniWorkFeature('Summarize this document')?.id, 'documents');
    assert.equal(detectOmniWorkFeature('Write a business email to my client')?.id, 'business-email');
    assert.equal(detectOmniWorkFeature('Schedule a meeting on my calendar')?.id, 'calendar-meeting');
    assert.equal(detectOmniWorkFeature('Improve my website homepage')?.id, 'website');
    assert.equal(detectOmniWorkFeature('Research the market for me')?.id, 'research');
    assert.equal(detectOmniWorkFeature('Make a voice note script')?.id, 'voice');
    assert.equal(detectOmniWorkFeature('Plan tasks for my team')?.id, 'team');
    assert.equal(detectOmniWorkFeature('Analyze this data')?.id, 'analyze');
  });

  it('understands Roman Urdu requests', () => {
    assert.equal(detectOmniWorkFeature('meri dastaveez check karo')?.id, 'documents');
    assert.equal(detectOmniWorkFeature('kal mulaqat ka agenda banao')?.id, 'calendar-meeting');
    assert.equal(detectOmniWorkFeature('is data ka tajziya karo')?.id, 'analyze');
  });

  it('builds a ready prompt and returns null for unknown work', () => {
    const feature = OMNI_WORK_FEATURES[1];
    assert.match(buildOmniWorkPrompt(feature, 'a price quote'), /price quote$/);
    assert.equal(detectOmniWorkFeature('hello there'), null);
  });
});
